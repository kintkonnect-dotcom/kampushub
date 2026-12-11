BEGIN;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS inventory_deducted_at TIMESTAMPTZ;

UPDATE public.orders
SET inventory_deducted_at = COALESCE(paid_at, updated_at, created_at)
WHERE payment_status = 'paid'
  AND inventory_deducted_at IS NULL;

CREATE OR REPLACE FUNCTION public.deduct_paid_order_inventory(p_order_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
BEGIN
  SELECT *
  INTO v_order
  FROM public.orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order % does not exist', p_order_id;
  END IF;

  IF v_order.payment_status <> 'paid' THEN
    RAISE EXCEPTION 'Order % is not marked paid', p_order_id;
  END IF;

  IF v_order.inventory_deducted_at IS NOT NULL THEN
    RETURN FALSE;
  END IF;

  UPDATE public.products
  SET quantity = quantity - v_order.quantity,
      status = CASE
        WHEN quantity - v_order.quantity = 0 THEN 'sold_out'
        ELSE status
      END
  WHERE id = v_order.product_id
    AND quantity >= v_order.quantity;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Insufficient inventory for order %', p_order_id;
  END IF;

  UPDATE public.orders
  SET inventory_deducted_at = now()
  WHERE id = p_order_id;

  RETURN TRUE;
END;
$$;

REVOKE ALL
  ON FUNCTION public.deduct_paid_order_inventory(UUID)
  FROM PUBLIC, anon, authenticated;

GRANT EXECUTE
  ON FUNCTION public.deduct_paid_order_inventory(UUID)
  TO service_role;

COMMIT;
