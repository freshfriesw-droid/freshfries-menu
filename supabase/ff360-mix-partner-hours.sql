-- Approved exception for FF-OFR-001 only: partner order windows and independent marketing visibility.
-- Other campaigns retain D165; existing public projection and privileges remain unchanged.
DO $pre$ BEGIN
 IF md5(pg_get_functiondef('public.ff_public_menu_live()'::regprocedure)) <> '91035f99c74865af0eb33fa3a05dee55' THEN RAISE EXCEPTION 'Menu RPC baseline changed'; END IF;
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
 SELECT j,
  (j->>'sku'='FF-OFR-001' AND j->>'partnerOrderPolicy'='daily_partner_hours') IS TRUE AS partner_limited,
  kh.ff360_offer_active_windows(j - ARRAY['branchWindows','branchEndsAt','businessDays'],statement_timestamp()) AS availability
 FROM approved
), orderable AS MATERIALIZED (
 SELECT *, CASE WHEN partner_limited THEN
   CASE WHEN j ? 'branchWindows' AND j->'branches'='["شارع القاهرة"]'::jsonb
        THEN kh.ff360_offer_active_windows(j,statement_timestamp()) END
   ELSE availability END AS order_availability
 FROM active
), projected AS MATERIALIZED (
 SELECT a.j,a.availability,a.order_availability,a.partner_limited,
 CASE WHEN jsonb_typeof(a.j->'price')='number' AND a.j->>'price' ~ '^[1-9][0-9]{0,9}$'
 THEN CASE WHEN (a.j->>'price')::numeric<=2147483647 THEN (a.j->>'price')::integer END END AS public_price,
 p.items AS public_items
 FROM orderable a
 CROSS JOIN LATERAL (
   SELECT jsonb_agg((jsonb_build_object('name',i->>'name','qty',i->'qty')
      || CASE WHEN jsonb_typeof(i->'sku')='null' THEN jsonb_build_object('sku',NULL)
              WHEN jsonb_typeof(i->'sku')='string' AND length(i->>'sku')<=40 AND i->>'sku' ~ '^FF-(MN|BG|SM|DR|ADD)-[0-9]{3,}$'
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
), payload AS MATERIALIZED (
 SELECT j,availability,order_availability,partner_limited,
 jsonb_build_object('id',j->>'id','sku',j->>'sku','name',j->>'name',
 'desc', CASE WHEN partner_limited THEN coalesce(j->>'desc','')||' • الطلب مرتبط بدوام محل لقيمات وصوص من 9 صباحاً إلى 10 مساءً' ELSE j->>'desc' END,
 'price',public_price,'startsAt',j->>'startsAt','items',public_items,'imagePath',j->>'imagePath') AS card
 FROM projected WHERE public_price IS NOT NULL
)
SELECT (public.ff_public_menu_v14()-'marketingOffers')||jsonb_build_object('serverNow',statement_timestamp(),'offers',
 coalesce((SELECT jsonb_agg(card||order_availability ORDER BY j->>'sku') FROM payload WHERE order_availability IS NOT NULL),'[]'::jsonb))
 || CASE WHEN EXISTS(SELECT 1 FROM payload WHERE partner_limited) THEN jsonb_build_object('marketingOffers',
 coalesce((SELECT jsonb_agg(card||availability||
 CASE WHEN partner_limited THEN jsonb_build_object('orderUnavailableReason','محل لقيمات وصوص مغلق حالياً، والعرض مرتبط بدوامهم.',
 'desc',card->>'desc'||CASE WHEN order_availability IS NULL THEN ' • محل لقيمات وصوص مغلق حالياً، والعرض مرتبط بدوامهم.' ELSE '' END)
 ELSE '{}'::jsonb END ORDER BY j->>'sku') FROM payload),'[]'::jsonb))
 ELSE '{}'::jsonb END
$function$;
DO $qa$ BEGIN
 IF (SELECT proacl::text FROM pg_proc WHERE oid='public.ff_public_menu_live()'::regprocedure)<>'{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}' OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN ('anon','authenticated','service_role') AND has_function_privilege(rolname,'kh.ff360_offer_active_windows(jsonb,timestamptz)','EXECUTE')) THEN RAISE EXCEPTION 'Unexpected public RPC privilege delta';END IF;
END $qa$;
