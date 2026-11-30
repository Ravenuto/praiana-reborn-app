CREATE OR REPLACE FUNCTION public.admin_adjust_student_credits(_student_id uuid, _delta integer)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO public
AS $$
DECLARE target public.profiles%ROWTYPE; balance integer;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Somente a administração pode ajustar créditos.';
  END IF;
  IF _delta IS NULL THEN RAISE EXCEPTION 'Informe o ajuste de créditos.'; END IF;
  SELECT * INTO target FROM public.profiles WHERE id = _student_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Aluna não encontrada.'; END IF;
  balance := GREATEST(0, COALESCE((target.data->>'credits')::integer, target.credits_remaining, 0) + _delta);
  UPDATE public.profiles SET data = jsonb_set(COALESCE(target.data, '{}') - '_reset_plan_credits', '{credits}', to_jsonb(balance)), credits_remaining = balance WHERE id = target.id;
  RETURN balance;
END;
$$;
REVOKE ALL ON FUNCTION public.admin_adjust_student_credits(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_adjust_student_credits(uuid, integer) TO authenticated;
COMMENT ON FUNCTION public.admin_adjust_student_credits(uuid, integer) IS 'Admin-only additive credit adjustment under a profile row lock; preserves concurrent renewal and booking balances and records the change through the existing ledger trigger.';