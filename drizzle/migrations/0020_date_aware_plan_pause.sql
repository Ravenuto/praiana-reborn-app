CREATE OR REPLACE FUNCTION public.plan_paused_on(_data jsonb, _date text)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT COALESCE((_data->>'plan_paused')::boolean, false)
    AND (COALESCE(_data->>'plan_paused_at','') = '' OR COALESCE(_date,'9999-12-31') >= left(_data->>'plan_paused_at',10))
    AND (COALESCE(_data->>'plan_pause_until','') = '' OR COALESCE(_date,'0001-01-01') < left(_data->>'plan_pause_until',10))
$$;
GRANT EXECUTE ON FUNCTION public.plan_paused_on(jsonb, text) TO authenticated, service_role;

DO $do$
DECLARE def text;
BEGIN
  def := pg_get_functiondef('public.apply_booking_credits()'::regprocedure);
  def := replace(def, $r$COALESCE((target.data->>'plan_paused')::boolean,false)$r$, $r$public.plan_paused_on(target.data, payload->>'session_date')$r$);
  IF position('plan_paused_on' in def) = 0 THEN RAISE EXCEPTION 'booking replace failed'; END IF;
  EXECUTE def;
  def := pg_get_functiondef('public.apply_waitlist_credits()'::regprocedure);
  def := replace(def, $r$COALESCE((target.data->>'plan_paused')::boolean, false)$r$, $r$public.plan_paused_on(target.data, NEW.data->>'session_date')$r$);
  IF position('plan_paused_on' in def) = 0 THEN RAISE EXCEPTION 'waitlist replace failed'; END IF;
  EXECUTE def;
END $do$;