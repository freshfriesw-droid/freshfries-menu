-- D165/F10: preserve approved scalar component identities for the existing mapping review.
-- Existing date-only visibility, approval/image guards, campaign data and public privileges are unchanged.
DO $pre$ BEGIN
 IF md5(pg_get_functiondef('public.ff_public_menu_live()'::regprocedure)) <> '996d2c76a515328f722e20f40850bac6' THEN RAISE EXCEPTION 'Menu RPC baseline changed'; END IF;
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
 SELECT j,kh.ff360_offer_active_windows(j - ARRAY['branchWindows','branchEndsAt','businessDays'],statement_timestamp()) AS availability FROM approved
), projected AS MATERIALIZED (
 SELECT a.j,a.availability,
 CASE WHEN jsonb_typeof(a.j->'price')='number' AND a.j->>'price' ~ '^[1-9][0-9]{0,9}$'
 THEN CASE WHEN (a.j->>'price')::numeric<=2147483647 THEN (a.j->>'price')::integer END END AS public_price,
 p.items AS public_items
 FROM active a
 CROSS JOIN LATERAL (
   SELECT jsonb_agg((jsonb_build_object('name',i->>'name','qty',i->'qty')
      || CASE WHEN jsonb_typeof(i->'sku')='null' THEN jsonb_build_object('sku',NULL)
              WHEN jsonb_typeof(i->'sku')='string' AND length(i->>'sku')<=40 AND i->>'sku' ~ '^FF-(MN|BG|SM|DR|ADD)-[0-9]{3,} AS items,
          count(*) AS n,
          count(*) FILTER (WHERE jsonb_typeof(i)='object'
             AND jsonb_typeof(i->'name')='string' AND length(btrim(i->>'name'))>0
             AND jsonb_typeof(i->'qty')='number' AND i->>'qty' ~ '^[1-9][0-9]{0,2}$') AS valid
   FROM jsonb_array_elements(CASE WHEN jsonb_typeof(a.j->'items')='array' THEN a.j->'items' ELSE '[]'::jsonb END) WITH ORDINALITY AS x(i,ord)
 ) p
 WHERE a.availability IS NOT NULL AND p.n BETWEEN 1 AND 50 AND p.n=p.valid
)
SELECT (public.ff_public_menu_v14()-'marketingOffers')||jsonb_build_object('serverNow',statement_timestamp(),'offers',
 coalesce((SELECT jsonb_agg(jsonb_build_object('id',j->>'id','sku',j->>'sku','name',j->>'name','desc',j->>'desc','price',public_price,'startsAt',j->>'startsAt','items',public_items,'imagePath',j->>'imagePath')||availability ORDER BY j->>'sku') FROM projected WHERE public_price IS NOT NULL),'[]'::jsonb))
$function$;
DO $qa$ BEGIN
 IF (SELECT proacl::text FROM pg_proc WHERE oid='public.ff_public_menu_live()'::regprocedure)<>'{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}' OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role') AND has_function_privilege(rolname,'kh.ff360_offer_active_windows(jsonb,timestamptz)','EXECUTE')) THEN RAISE EXCEPTION 'Unexpected public RPC privilege delta';END IF;
END $qa$;

              THEN jsonb_build_object('sku',i->>'sku') ELSE '{}'::jsonb END
      || CASE WHEN coalesce(i->>'sku','')='' AND jsonb_typeof(i->'partner')='string'
              AND length(btrim(i->>'partner')) BETWEEN 1 AND 200 AND i->>'partner' !~ '[[:cntrl:]]'
              THEN jsonb_build_object('partner',i->>'partner') ELSE '{}'::jsonb END) ORDER BY ord) AS items,
          count(*) AS n,
          count(*) FILTER (WHERE jsonb_typeof(i)='object'
             AND jsonb_typeof(i->'name')='string' AND length(btrim(i->>'name'))>0
             AND jsonb_typeof(i->'qty')='number' AND i->>'qty' ~ '^[1-9][0-9]{0,2}$') AS valid
   FROM jsonb_array_elements(CASE WHEN jsonb_typeof(a.j->'items')='array' THEN a.j->'items' ELSE '[]'::jsonb END) WITH ORDINALITY AS x(i,ord)
 ) p
 WHERE a.availability IS NOT NULL AND p.n BETWEEN 1 AND 50 AND p.n=p.valid
)
SELECT (public.ff_public_menu_v14()-'marketingOffers')||jsonb_build_object('serverNow',statement_timestamp(),'offers',
 coalesce((SELECT jsonb_agg(jsonb_build_object('id',j->>'id','sku',j->>'sku','name',j->>'name','desc',j->>'desc','price',public_price,'startsAt',j->>'startsAt','items',public_items,'imagePath',j->>'imagePath')||availability ORDER BY j->>'sku') FROM projected WHERE public_price IS NOT NULL),'[]'::jsonb))
$function$;
DO $qa$ BEGIN
 IF (SELECT proacl::text FROM pg_proc WHERE oid='public.ff_public_menu_live()'::regprocedure)<>'{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}' OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role') AND has_function_privilege(rolname,'kh.ff360_offer_active_windows(jsonb,timestamptz)','EXECUTE')) THEN RAISE EXCEPTION 'Unexpected public RPC privilege delta';END IF;
END $qa$;
