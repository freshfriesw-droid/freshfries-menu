-- D137/D139: staged only. Apply after menu candidate acceptance and destination authorization.
-- Existing public RPC grant remains unchanged; invalid schedules fail closed.
DO $pre$ BEGIN
 IF md5(pg_get_functiondef('public.ff_public_menu_live()'::regprocedure)) <> '1229bb6b4400fd904c5d575993129891' OR to_regprocedure('kh.ff360_offer_active_windows(jsonb,timestamp with time zone)') IS NOT NULL THEN RAISE EXCEPTION 'Menu RPC baseline changed'; END IF;
END $pre$;
CREATE FUNCTION kh.ff360_offer_active_windows(p jsonb,p_now timestamptz) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path TO 'pg_catalog' AS $function$
DECLARE starts timestamptz; ends timestamptz; branch text; w jsonb; windows jsonb; active jsonb:='{}'; active_branches jsonb:='[]'; first_close timestamptz; ws timestamptz; we timestamptz; prior_end timestamptz; n int;
BEGIN
 IF p IS NULL OR p_now IS NULL OR jsonb_typeof(p->'branches') IS DISTINCT FROM 'array' OR jsonb_array_length(p->'branches') NOT BETWEEN 1 AND 3 OR pg_input_is_valid(p->>'startsAt','timestamp with time zone') IS DISTINCT FROM true OR pg_input_is_valid(p->>'endsAt','timestamp with time zone') IS DISTINCT FROM true THEN RETURN NULL;END IF;
 starts:=(p->>'startsAt')::timestamptz; ends:=(p->>'endsAt')::timestamptz;
 IF NOT isfinite(starts) OR NOT isfinite(ends) OR starts>=ends OR p_now<starts OR p_now>=ends THEN RETURN NULL; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(p->'branches') v WHERE jsonb_typeof(v)<>'string' OR v#>>'{}' NOT IN ('شارع القاهرة','سام مول','شارع الخمسين')) OR (SELECT count(DISTINCT v) FROM jsonb_array_elements(p->'branches') v)<>jsonb_array_length(p->'branches') THEN RETURN NULL;END IF;
 IF NOT (p ? 'branchWindows') THEN
  -- A scheduled operational-days record may never silently fall back to global availability.
  IF p ? 'branchEndsAt' OR p ? 'businessDays' THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('branches',p->'branches','endsAt',p->>'endsAt');
 END IF;
 windows:=p->'branchWindows';
 IF jsonb_typeof(windows) IS DISTINCT FROM 'object' THEN RETURN NULL; END IF;
 SELECT count(*) INTO n FROM jsonb_object_keys(windows);
 IF n<>jsonb_array_length(p->'branches') THEN RETURN NULL;END IF;
 FOR branch IN SELECT jsonb_array_elements_text(p->'branches') LOOP
  IF jsonb_typeof(windows->branch) IS DISTINCT FROM 'array' THEN RETURN NULL; END IF;
  IF jsonb_array_length(windows->branch) NOT BETWEEN 1 AND 366 THEN RETURN NULL;END IF;
  prior_end:=NULL;
  FOR w IN SELECT value FROM jsonb_array_elements(windows->branch) LOOP
   IF jsonb_typeof(w) IS DISTINCT FROM 'object' OR NOT (w ? 'startsAt' AND w ? 'endsAt') OR pg_input_is_valid(w->>'startsAt','timestamp with time zone') IS DISTINCT FROM true OR pg_input_is_valid(w->>'endsAt','timestamp with time zone') IS DISTINCT FROM true THEN RETURN NULL; END IF;
   ws:=(w->>'startsAt')::timestamptz;we:=(w->>'endsAt')::timestamptz;
   IF NOT isfinite(ws) OR NOT isfinite(we) OR ws<starts OR we>ends OR ws>=we OR (prior_end IS NOT NULL AND ws<prior_end) THEN RETURN NULL;END IF;
   prior_end:=we;
   IF ws<=p_now AND p_now<we THEN
    active:=active||jsonb_build_object(branch,jsonb_build_object('startsAt',ws,'endsAt',we));
    active_branches:=active_branches||jsonb_build_array(branch);
    first_close:=CASE WHEN first_close IS NULL THEN we ELSE least(first_close,we) END;
   END IF;
  END LOOP;
  IF p ? 'branchEndsAt' THEN
   IF jsonb_typeof(p->'branchEndsAt') IS DISTINCT FROM 'object' OR pg_input_is_valid(p->'branchEndsAt'->>branch,'timestamp with time zone') IS DISTINCT FROM true OR prior_end IS DISTINCT FROM (p->'branchEndsAt'->>branch)::timestamptz THEN RETURN NULL; END IF;
  END IF;
 END LOOP;
 IF jsonb_array_length(active_branches)=0 THEN RETURN NULL; END IF;
 RETURN jsonb_build_object('branches',active_branches,'branchWindows',active,'endsAt',first_close,'offerEndsAt',ends);
EXCEPTION WHEN data_exception THEN RETURN NULL;
END $function$;
REVOKE ALL ON FUNCTION kh.ff360_offer_active_windows(jsonb,timestamptz) FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.ff_public_menu_live()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'pg_catalog' AS $function$
WITH approved AS MATERIALIZED (
 SELECT b."المحتوى" j FROM kh."البنود_والمعلومات" b
 WHERE b."رمز_البند" LIKE 'MENU-OFR-%'
 AND b."المحتوى"->>'approval'='approved' AND b."المحتوى"->'enabled'='true'::jsonb
 AND b."المحتوى"->>'imagePolicy'='FF-MKT-POL-IMG-001'
 AND b."المحتوى"->'imageRequired'='true'::jsonb AND b."المحتوى"->'imageApproved'='true'::jsonb
 AND b."المحتوى"->'publicationBlocked'='false'::jsonb
 AND b."المحتوى"->>'imagePath' ~* '^offers/[a-z0-9_-]+\.(jpg|jpeg|png|webp)$'
), active AS MATERIALIZED (
 SELECT j,kh.ff360_offer_active_windows(j,statement_timestamp()) AS availability FROM approved
)
SELECT public.ff_public_menu_v14()||jsonb_build_object('serverNow',statement_timestamp(),'offers',
 coalesce((SELECT jsonb_agg(jsonb_build_object('id',j->>'id','sku',j->>'sku','name',j->>'name','desc',j->>'desc','price',(j->>'price')::integer,'startsAt',j->>'startsAt','items',j->'items','imagePath',j->>'imagePath')||availability ORDER BY j->>'sku') FROM active WHERE availability IS NOT NULL),'[]'::jsonb))
$function$;
DO $qa$ BEGIN
 IF (SELECT proacl::text FROM pg_proc WHERE oid='public.ff_public_menu_live()'::regprocedure)<>'{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}' OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role') AND has_function_privilege(rolname,'kh.ff360_offer_active_windows(jsonb,timestamptz)','EXECUTE')) THEN RAISE EXCEPTION 'Unexpected public RPC privilege delta';END IF;
END $qa$;
