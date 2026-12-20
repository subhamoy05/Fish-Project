-- Update future cancellation notification branding. Existing records remain unchanged.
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
      'Your RojFresh order #' || v_order.reference || ' has been cancelled successfully. You can view cancellation and refund details in My Orders.',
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
