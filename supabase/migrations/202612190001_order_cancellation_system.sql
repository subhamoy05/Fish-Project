-- Order Cancellation System Migration
-- Adds cancellation & refund tracking columns, atomic cancellation RPC, and cancellation cutoff settings.

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS cancelled_at timestamptz,
  ADD COLUMN IF NOT EXISTS cancelled_by uuid REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS cancellation_reason text,
  ADD COLUMN IF NOT EXISTS cancellation_note text,
  ADD COLUMN IF NOT EXISTS refund_status text CHECK (refund_status IN ('none', 'pending', 'processing', 'completed', 'failed')) DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS refund_amount_paise integer DEFAULT 0,
  ADD COLUMN IF NOT EXISTS refunded_at timestamptz,
  ADD COLUMN IF NOT EXISTS stock_restored_at timestamptz;

-- Add configurable cancellation cutoff settings to delivery_settings if table exists
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'delivery_settings'
  ) THEN
    ALTER TABLE public.delivery_settings
      ADD COLUMN IF NOT EXISTS cancellation_cutoff_enabled boolean NOT NULL DEFAULT true,
      ADD COLUMN IF NOT EXISTS cancellation_cutoff_time text NOT NULL DEFAULT '21:00';
  END IF;
END $$;

-- Atomic order cancellation RPC: locks order row, prevents duplicate cancellations & stock restoration,
-- records status history, releases capacity reservations, and creates customer notification.
CREATE OR REPLACE FUNCTION public.cancel_order_atomic(
  p_order_id uuid,
  p_actor_id uuid,
  p_reason text,
  p_note text DEFAULT NULL,
  p_refund_status text DEFAULT 'none',
  p_refund_amount_paise integer DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_now timestamptz := now();
  v_item record;
BEGIN
  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Order not found.', 'code', 404);
  END IF;

  IF v_order.status = 'cancelled' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Order is already cancelled.', 'code', 409);
  END IF;

  UPDATE public.orders
  SET
    status = 'cancelled',
    cancelled_at = v_now,
    cancelled_by = p_actor_id,
    cancellation_reason = p_reason,
    cancellation_note = p_note,
    refund_status = COALESCE(p_refund_status, 'none'),
    refund_amount_paise = COALESCE(p_refund_amount_paise, 0),
    stock_restored_at = COALESCE(v_order.stock_restored_at, v_now),
    updated_at = v_now
  WHERE id = p_order_id;

  INSERT INTO public.order_status_history (order_id, from_status, to_status, actor_id, note)
  VALUES (
    p_order_id,
    v_order.status,
    'cancelled',
    p_actor_id,
    CASE
      WHEN p_note IS NOT NULL AND length(trim(p_note)) > 0 THEN p_reason || ' — ' || trim(p_note)
      ELSE p_reason
    END
  );

  -- Release delivery capacity reservation if present
  UPDATE public.capacity_reservations
  SET status = 'released', updated_at = v_now
  WHERE order_id = p_order_id AND status <> 'released';

  -- Restore stock once (guarded by stock_restored_at IS NULL)
  IF v_order.stock_restored_at IS NULL THEN
    FOR v_item IN
      SELECT product_id, quantity
      FROM public.order_items
      WHERE order_id = p_order_id
    LOOP
      UPDATE public.products
      SET stock_qty = COALESCE(stock_qty, 0) + COALESCE(v_item.quantity, 0),
          updated_at = v_now
      WHERE id = v_item.product_id;
    END LOOP;
  END IF;

  -- Notify customer
  IF v_order.customer_id IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, title, body, type, metadata)
    VALUES (
      v_order.customer_id,
      'Order Cancelled: ' || v_order.reference,
      'Your order ' || v_order.reference || ' has been cancelled successfully.',
      'order_cancelled',
      jsonb_build_object('order_id', p_order_id, 'reference', v_order.reference, 'reason', p_reason)
    );
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'order_id', p_order_id,
    'reference', v_order.reference,
    'cancelled_at', v_now,
    'refund_status', COALESCE(p_refund_status, 'none'),
    'refund_amount_paise', COALESCE(p_refund_amount_paise, 0)
  );
END;
$$;
