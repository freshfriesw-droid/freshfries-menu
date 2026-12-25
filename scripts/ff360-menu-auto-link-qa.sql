-- Disposable PostgreSQL only. psql -v old=<previous function file> -v new=<candidate file>; the clock is qa.at().
\set ON_ERROR_STOP on
DO $$ BEGIN IF current_database()<>'ff360_kh_qa' THEN RAISE EXCEPTION 'disposable QA database required'; END IF; END $$;
CREATE SCHEMA qa;CREATE SCHEMA kh;
CREATE FUNCTION qa.at() RETURNS timestamptz LANGUAGE sql STABLE AS $f$SELECT current_setting('qa.at')::timestamptz$f$;
CREATE TABLE kh."البنود_والمعلومات"("رمز_البند" text,"المحتوى" jsonb);
CREATE FUNCTION public.ff_public_menu_v14() RETURNS jsonb LANGUAGE sql AS $f$SELECT '{"version":"V14","options":{"m1":{}},"offers":[]}'::jsonb$f$;
INSERT INTO kh."البنود_والمعلومات" VALUES('MENU-ACTIVE-V14','{"status":"approved","categories":[["offers",[]],["main",["m1","m2"]],["desserts",["k1"],"الحلويات"],["bad"],"x"]}');
CREATE FUNCTION qa.offer(n text,x jsonb) RETURNS void LANGUAGE sql AS $f$INSERT INTO kh."البنود_والمعلومات" VALUES('MENU-OFR-'||n,jsonb_build_object('id','ofr_FF-OFR-'||n,'sku','FF-OFR-'||n,'name','عرض '||n,'price',2000,'approval','approved','enabled',true,'imagePolicy','FF-MKT-POL-IMG-001','imageRequired',true,'imageApproved',true,'publicationBlocked',false,'imagePath','offers/x.jpg','startsAt','2026-12-26T00:00:00+03:00','endsAt','2026-12-29T01:00:00+03:00','branches','["شارع القاهرة"]'::jsonb,'items','[{"qty":1,"sku":"FF-MN-001","name":"فرايز"}]'::jsonb)||x)$f$;
SELECT qa.offer('002','{"orderPolicy":"branch_hours","branchWindows":{"شارع القاهرة":[{"startsAt":"2026-12-26T09:00:00+03:00","endsAt":"2026-12-27T01:00:00+03:00"},{"startsAt":"2026-12-27T09:00:00+03:00","endsAt":"2026-12-28T01:00:00+03:00"}]}}');
SELECT qa.offer('001','{"partnerOrderPolicy":"daily_partner_hours","branchWindows":{"شارع القاهرة":[{"startsAt":"2026-12-26T09:00:00+03:00","endsAt":"2026-12-26T22:00:00+03:00"}]},"items":[{"qty":1,"sku":null,"name":"بان كيك","partner":"شريك"}]}');
SELECT qa.offer('003','{"branchWindows":{"شارع القاهرة":[]}}'),qa.offer('004','{"orderPolicy":"branch_hours"}'),qa.offer('005','{"enabled":false}'),qa.offer('006','{"approval":"draft"}'),qa.offer('007','{"startsAt":"2027-01-05T00:00:00+03:00","endsAt":"2027-01-06T00:00:00+03:00"}');
