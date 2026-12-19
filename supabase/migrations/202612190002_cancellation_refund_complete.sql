-- Complete Order Cancellation & Refund Management System Migration
-- Non-destructive extension of orders, delivery_settings, order_cancellations, refund_transactions, and RLS policies.

-- 1. Extend orders table with additional cancellation tracking columns
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS cancelled_by_role text,
  ADD COLUMN IF NOT EXISTS cancellation_deadline timestamptz,
  ADD COLUMN IF NOT EXISTS previous_order_status text;

-- 2. Extend delivery_settings with full Order Management cancellation settings
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'delivery_settings'
  ) THEN
    ALTER TABLE public.delivery_settings
      ADD COLUMN IF NOT EXISTS customer_cancellation_enabled boolean NOT NULL DEFAULT true,
      ADD COLUMN IF NOT EXISTS cancellation_cutoff_enabled boolean NOT NULL DEFAULT true,
      ADD COLUMN IF NOT EXISTS cancellation_cutoff_time text NOT NULL DEFAULT '23:00',
      ADD COLUMN IF NOT EXISTS cancellation_prep_buffer_minutes integer NOT NULL DEFAULT 120,
      ADD COLUMN IF NOT EXISTS allowed_cancellation_statuses text[] NOT NULL DEFAULT ARRAY['pending_payment', 'confirmed'],
      ADD COLUMN IF NOT EXISTS cancellation_support_message text NOT NULL DEFAULT 'Your order is already being prepared or is no longer eligible for cancellation. Please contact customer support for assistance.',
      ADD COLUMN IF NOT EXISTS cancellation_policy_text text NOT NULL DEFAULT 'Orders can be cancelled before the cutoff time on the evening prior to scheduled delivery, provided preparation has not started.';
  END IF;
END $$;

-- 3. Create order_cancellations table (one record per cancelled order)
CREATE TABLE IF NOT EXISTS public.order_cancellations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  customer_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  cancelled_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  cancelled_by_role text NOT NULL DEFAULT 'customer',
  previous_status text NOT NULL,
  cancellation_reason text NOT NULL,
  customer_note text,
  internal_admin_note text,
  refund_amount_paise integer NOT NULL DEFAULT 0,
  idempotency_key text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT order_cancellations_order_id_unique UNIQUE (order_id)
);

CREATE INDEX IF NOT EXISTS idx_order_cancellations_customer_id ON public.order_cancellations(customer_id);
CREATE INDEX IF NOT EXISTS idx_order_cancellations_created_at ON public.order_cancellations(created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_order_cancellations_idempotency_key
  ON public.order_cancellations(idempotency_key)
  WHERE idempotency_key IS NOT NULL;

-- 4. Create refund_transactions table
CREATE TABLE IF NOT EXISTS public.refund_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  order_reference text NOT NULL,
  payment_id uuid,
  provider_payment_id text,
  payment_gateway text NOT NULL DEFAULT 'razorpay',
  refund_amount_paise integer NOT NULL DEFAULT 0,
  currency text NOT NULL DEFAULT 'INR',
  refund_status text NOT NULL DEFAULT 'pending' CHECK (refund_status IN ('none', 'pending', 'processing', 'completed', 'failed')),
  provider_refund_id text,
  idempotency_key text,
  failure_reason text,
  processed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_refund_transactions_order_id ON public.refund_transactions(order_id);
CREATE INDEX IF NOT EXISTS idx_refund_transactions_status ON public.refund_transactions(refund_status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_refund_transactions_idempotency_key
  ON public.refund_transactions(idempotency_key)
  WHERE idempotency_key IS NOT NULL;

-- 5. Enable RLS on new tables
ALTER TABLE public.order_cancellations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.refund_transactions ENABLE ROW LEVEL SECURITY;

-- Customers can view their own cancellation records (internal_admin_note should be filtered in API)
DROP POLICY IF EXISTS "Customers can view own order cancellations" ON public.order_cancellations;
CREATE POLICY "Customers can view own order cancellations"
  ON public.order_cancellations
  FOR SELECT
  USING (auth.uid() = customer_id);

-- Customers can view their own refund transactions
DROP POLICY IF EXISTS "Customers can view own refund transactions" ON public.refund_transactions;
CREATE POLICY "Customers can view own refund transactions"
  ON public.refund_transactions
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = refund_transactions.order_id AND o.customer_id = auth.uid()
    )
  );

-- 6. Upgrade cancel_order_atomic RPC to record order_cancellations, previous_order_status, cancelled_by_role,
-- and only restore stock if order was not yet in preparation/packed/out_for_delivery.
CREATE OR REPLACE FUNCTION public.cancel_order_atomic(
  p_order_id uuid,
  p_actor_id uuid,
  p_reason text,
  p_note text DEFAULT NULL,
  p_refund_status text DEFAULT 'none',
  p_refund_amount_paise integer DEFAULT 0,
  p_actor_role text DEFAULT 'customer',
  p_internal_admin_note text DEFAULT NULL,
  p_idempotency_key text DEFAULT NULL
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
  v_should_restore_stock boolean := false;
BEGIN
  -- Idempotency check
  IF p_idempotency_key IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM public.order_cancellations WHERE idempotency_key = p_idempotency_key) THEN
      SELECT * INTO v_order FROM public.orders WHERE id = p_order_id;
      RETURN jsonb_build_object(
        'ok', true,
        'idempotent', true,
        'order_id', p_order_id,
        'reference', v_order.reference,
        'previous_status', v_order.previous_order_status,
        'cancelled_at', v_order.cancelled_at
      );
    END IF;
  END IF;

  SELECT * INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Order not found.', 'code', 404);
  END IF;

  IF v_order.status = 'cancelled' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'This order has already been cancelled.', 'code', 409);
  END IF;

  -- Only restore fresh sellable stock if preparation has NOT started
  v_should_restore_stock := v_order.status IN ('pending_payment', 'confirmed') AND v_order.stock_restored_at IS NULL;

  UPDATE public.orders
  SET
    previous_order_status = v_order.status,
    status = 'cancelled',
    cancelled_at = v_now,
    cancelled_by = p_actor_id,
    cancelled_by_role = COALESCE(p_actor_role, 'customer'),
    cancellation_reason = p_reason,
    cancellation_note = p_note,
    refund_status = COALESCE(p_refund_status, 'none'),
    refund_amount_paise = COALESCE(p_refund_amount_paise, 0),
    stock_restored_at = CASE WHEN v_should_restore_stock THEN v_now ELSE v_order.stock_restored_at END,
    updated_at = v_now
  WHERE id = p_order_id;

  INSERT INTO public.order_cancellations (
    order_id,
    customer_id,
    cancelled_by,
    cancelled_by_role,
    previous_status,
    cancellation_reason,
    customer_note,
    internal_admin_note,
    refund_amount_paise,
    idempotency_key,
    created_at
  ) VALUES (
    p_order_id,
    v_order.customer_id,
    p_actor_id,
    COALESCE(p_actor_role, 'customer'),
    v_order.status,
    p_reason,
    CASE WHEN p_actor_role = 'customer' THEN p_note ELSE NULL END,
    p_internal_admin_note,
    COALESCE(p_refund_amount_paise, 0),
    p_idempotency_key,
    v_now
  )
  ON CONFLICT (order_id) DO NOTHING;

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

  -- Restore stock once if preparation has not started
  IF v_should_restore_stock THEN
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

  -- Create customer notification if notifications table exists
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'notifications'
  ) AND v_order.customer_id IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, title, body, type, reference_id)
    VALUES (
      v_order.customer_id,
      'Order Cancelled',
      'Your TazaMachh order #' || v_order.reference || ' has been cancelled successfully. You can view cancellation and refund details in My Orders.',
      'order_cancelled',
      v_order.reference
    );
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'order_id', p_order_id,
    'reference', v_order.reference,
    'previous_status', v_order.status,
    'stock_restored', v_should_restore_stock,
    'cancelled_at', v_now
  );
END;
$$;
