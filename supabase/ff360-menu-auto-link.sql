-- Additive only: the public menu also tells its readers the central sections and the offer schedule,
-- so new items, sections and offers reach the page and the operations system without a code change.
-- Every existing field is unchanged. NOT APPLIED until approved.
DO $pre$ BEGIN
 IF md5(pg_get_functiondef('public.ff_public_menu_live()'::regprocedure)) <> '9066d9f90563cc5af1392c2d5d36151e' THEN RAISE EXCEPTION 'Menu RPC baseline changed'; END IF;
END $pre$;
CREATE OR REPLACE FUNCTION public.ff_public_menu_live()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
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
  (j->>'orderPolicy'='branch_hours') IS TRUE AS branch_limited,
  kh.ff360_offer_active_windows(j - ARRAY['branchWindows','branchEndsAt','businessDays'],statement_timestamp()) AS availability
 FROM approved
), orderable AS MATERIALIZED (
 SELECT *, CASE WHEN partner_limited THEN
   CASE WHEN j ? 'branchWindows' AND j->'branches'='["شارع القاهرة"]'::jsonb
        THEN kh.ff360_offer_active_windows(j,statement_timestamp()) END
   WHEN branch_limited THEN
   CASE WHEN j ? 'branchWindows' THEN kh.ff360_offer_active_windows(j,statement_timestamp()) END
   ELSE availability END AS order_availability
 FROM active
), projected AS MATERIALIZED (
 SELECT a.j,a.availability,a.order_availability,a.partner_limited,a.branch_limited,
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
 SELECT j,availability,order_availability,partner_limited,branch_limited,
 jsonb_build_object('id',j->>'id','sku',j->>'sku','name',j->>'name',
 'desc', CASE WHEN partner_limited THEN coalesce(j->>'desc','')||' • الطلب مرتبط بدوام محل لقيمات وصوص من 9 صباحاً إلى 10 مساءً' ELSE j->>'desc' END,
 'price',public_price,'startsAt',j->>'startsAt','items',public_items,'imagePath',j->>'imagePath') AS card
 FROM projected WHERE public_price IS NOT NULL
), sections AS (
 SELECT jsonb_agg(jsonb_build_object('id',c->0,'options',c->1)||CASE WHEN jsonb_typeof(c->2)='string' THEN jsonb_build_object('title',c->2) ELSE '{}'::jsonb END ORDER BY n) AS list
 FROM kh."البنود_والمعلومات" b CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(b."المحتوى"->'categories')='array' THEN b."المحتوى"->'categories' ELSE '[]'::jsonb END) WITH ORDINALITY x(c,n)
 WHERE b."رمز_البند"='MENU-ACTIVE-V14' AND b."المحتوى"->>'status'='approved' AND jsonb_typeof(c->0)='string' AND jsonb_typeof(c->1)='array'
), schedule AS (
 -- For the operations system: what is on or about to start, with each branch's own hours. It checks the hour at the
 -- moment of sale. Kept 12 hours after the end so an order sold in time can still be edited. NULL hours = whole period.
 SELECT jsonb_agg(jsonb_build_object('id',j->>'id','sku',j->>'sku','name',j->>'name','price',(j->>'price')::numeric,'startsAt',j->>'startsAt','endsAt',j->>'endsAt','branches',j->'branches',
  'branchWindows',CASE WHEN partner_limited OR branch_limited THEN j->'branchWindows' ELSE 'null'::jsonb END,
  'items',(SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object('name',i->'name','qty',i->'qty','partner',i->'partner'))||jsonb_build_object('sku',i->'sku') ORDER BY ord) FROM jsonb_array_elements(CASE WHEN jsonb_typeof(j->'items')='array' THEN j->'items' ELSE '[]'::jsonb END) WITH ORDINALITY y(i,ord))) ORDER BY j->>'sku') AS list
 FROM active WHERE jsonb_typeof(j->'price')='number' AND jsonb_typeof(j->'branches')='array'
 AND (NOT(partner_limited OR branch_limited) OR jsonb_typeof(j->'branchWindows')='object')
 AND CASE WHEN pg_input_is_valid(j->>'startsAt','timestamp with time zone') AND pg_input_is_valid(j->>'endsAt','timestamp with time zone')
  THEN (j->>'startsAt')::timestamptz<=statement_timestamp()+interval '15 minutes' AND (j->>'endsAt')::timestamptz>statement_timestamp()-interval '12 hours' ELSE false END
)
SELECT (public.ff_public_menu_v14()-'marketingOffers')||jsonb_build_object('serverNow',statement_timestamp(),'offers',
 coalesce((SELECT jsonb_agg(card||order_availability ORDER BY j->>'sku') FROM payload WHERE order_availability IS NOT NULL),'[]'::jsonb))
 || CASE WHEN EXISTS(SELECT 1 FROM payload WHERE partner_limited OR branch_limited) THEN jsonb_build_object('marketingOffers',
 coalesce((SELECT jsonb_agg(card||availability||
 CASE WHEN partner_limited THEN jsonb_build_object('orderUnavailableReason','محل لقيمات وصوص مغلق حالياً، والعرض مرتبط بدوامهم.',
 'desc',card->>'desc'||CASE WHEN order_availability IS NULL THEN ' • محل لقيمات وصوص مغلق حالياً، والعرض مرتبط بدوامهم.' ELSE '' END)
 ELSE '{}'::jsonb END ORDER BY j->>'sku') FROM payload),'[]'::jsonb))
 ELSE '{}'::jsonb END
 || jsonb_build_object('categories',coalesce((SELECT list FROM sections),'[]'::jsonb),'offerSchedule',coalesce((SELECT list FROM schedule),'[]'::jsonb))
$function$;
