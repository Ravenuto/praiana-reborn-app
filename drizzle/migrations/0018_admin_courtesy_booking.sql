DO $mig$
DECLARE def text; old_cond text := 'IF balance < 1 AND auth.uid() IS NOT NULL AND public.has_role(auth.uid(), ''admin'') AND COALESCE((payload->>''admin_zero_credit'')::boolean, false) THEN';
BEGIN
  def := pg_get_functiondef('public.apply_booking_credits()'::regprocedure);
  IF position(old_cond IN def) = 0 THEN RAISE EXCEPTION 'apply_booking_credits condition not found'; END IF;
  def := replace(def, old_cond, 'IF auth.uid() IS NOT NULL AND public.has_role(auth.uid(), ''admin'') AND (COALESCE((payload->>''admin_courtesy'')::boolean, false) OR (balance < 1 AND COALESCE((payload->>''admin_zero_credit'')::boolean, false))) THEN');
  EXECUTE def;
END $mig$;