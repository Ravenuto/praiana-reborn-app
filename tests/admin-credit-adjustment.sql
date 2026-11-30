BEGIN;
DO $$
DECLARE admin_id uuid; student_id uuid; result integer; original_data jsonb;
BEGIN
  SELECT user_id INTO admin_id FROM public.user_roles WHERE role = 'admin' LIMIT 1;
  SELECT p.id INTO student_id FROM public.profiles p WHERE NOT EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id=p.id AND r.role='admin') LIMIT 1;
  IF admin_id IS NULL OR student_id IS NULL THEN RAISE EXCEPTION 'Missing test accounts'; END IF;
  PERFORM set_config('request.jwt.claim.sub', admin_id::text, true);
  UPDATE public.profiles SET data=(data - '_reset_plan_credits') || '{"credits":4}'::jsonb WHERE id=student_id;
  SELECT data INTO original_data FROM public.profiles WHERE id=student_id;
  result := public.admin_adjust_student_credits(student_id, 2);
  IF result<>6 THEN RAISE EXCEPTION '4 renewed credits plus 2 bonus must equal 6, got %', result; END IF;
  IF (SELECT data - 'credits' FROM public.profiles WHERE id=student_id) IS DISTINCT FROM (original_data - 'credits') THEN RAISE EXCEPTION 'Adjustment changed plan data'; END IF;
  result := public.admin_adjust_student_credits(student_id, -1);
  IF result<>5 THEN RAISE EXCEPTION 'Removal must use latest balance 6, got %', result; END IF;
  result := public.admin_adjust_student_credits(student_id, -10);
  IF result<>0 THEN RAISE EXCEPTION 'Balance must not become negative'; END IF;
  UPDATE public.profiles SET plan_start_date='2000-01-01',plan_end_date='2000-02-01',data=(data - '_reset_plan_credits') || '{"credits":0,"plan_start_date":"2000-01-01","plan_end_date":"2000-02-01"}'::jsonb WHERE id=student_id;
  UPDATE public.profiles SET data=data || '{"credits":6,"_reset_plan_credits":true,"plan_start_date":"2026-11-30","plan_end_date":"2026-12-30"}'::jsonb WHERE id=student_id;
  SELECT credits_remaining INTO result FROM public.profiles WHERE id=student_id;
  IF result<>6 THEN RAISE EXCEPTION 'Selected 6 renewal credits must be persisted, got %', result; END IF;
  PERFORM set_config('request.jwt.claim.sub', student_id::text, true);
  BEGIN
    PERFORM public.admin_adjust_student_credits(student_id, 2);
    RAISE EXCEPTION 'Non-admin adjustment was allowed';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'Somente a administração pode ajustar créditos.' THEN RAISE; END IF;
  END;
  PERFORM set_config('request.jwt.claim.sub', '', true);
  BEGIN
    PERFORM public.admin_adjust_student_credits(student_id, 2);
    RAISE EXCEPTION 'Anonymous adjustment was allowed';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'Somente a administração pode ajustar créditos.' THEN RAISE; END IF;
  END;
END;
$$;
ROLLBACK;