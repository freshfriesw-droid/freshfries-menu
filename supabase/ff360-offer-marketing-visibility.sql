-- GM approval 2026-12-08: advertising visibility is independent of order windows.
-- Additive public read contract; original offers array and grants stay unchanged.
DO $pre$ BEGIN
 IF md5(pg_get_functiondef('public.ff_public_menu_live()'::regprocedure)) <> 'f081e01f0170e994ca869c719b47c2ae' THEN RAISE EXCEPTION 'Menu RPC baseline changed'; END IF;
END $pre$;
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
 coalesce((SELECT jsonb_agg(jsonb_build_object('id',j->>'id','sku',j->>'sku','name',j->>'name','desc',j->>'desc','price',(j->>'price')::integer,'startsAt',j->>'startsAt','items',j->'items','imagePath',j->>'imagePath')||availability ORDER BY j->>'sku') FROM active WHERE availability IS NOT NULL),'[]'::jsonb),
 'marketingOffers',coalesce((SELECT jsonb_agg(jsonb_build_object('id',j->>'id','sku',j->>'sku','name',j->>'name','desc',j->>'desc','price',(j->>'price')::integer,'startsAt',j->>'startsAt','endsAt',j->>'endsAt','branches',j->'branches','items',j->'items','imagePath',j->>'imagePath') ORDER BY j->>'sku') FROM approved WHERE kh.ff360_offer_active_windows(j - ARRAY['branchWindows','branchEndsAt','businessDays'],statement_timestamp()) IS NOT NULL),'[]'::jsonb))
$function$;
DO $qa$ BEGIN
 IF (SELECT proacl::text FROM pg_proc WHERE oid='public.ff_public_menu_live()'::regprocedure)<>'{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}' OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role') AND has_function_privilege(rolname,'kh.ff360_offer_active_windows(jsonb,timestamptz)','EXECUTE')) THEN RAISE EXCEPTION 'Unexpected public RPC privilege delta';END IF;
END $qa$;
