from pathlib import Path
from datetime import datetime, timezone
import re,json,subprocess,time
ROOT=Path(__file__).resolve().parents[1];PG="ff360-offer-window-qa"
def run(*args,input=None):
 try:return subprocess.run(args,input=input,text=True,check=True,stdout=subprocess.PIPE,stderr=subprocess.PIPE).stdout.strip()
 except subprocess.CalledProcessError as e:
  print(e.stderr,flush=True);raise
def sql(q):return run("docker","exec","-i",PG,"psql","-U","postgres","-d","postgres","-Atq","-v","ON_ERROR_STOP=1",input=q)
src=(ROOT/"supabase/ff360-offer-branch-windows.sql").read_text()
definition=re.search(r"CREATE FUNCTION kh\.ff360_offer_active_windows\([\s\S]*?\$function\$\s*;",src).group()
p=json.loads((ROOT/"qa/ff360-d137-window-fixture.json").read_text())
try:
 run("docker","run","-d","--name",PG,"-e","POSTGRES_PASSWORD=local-offer-qa","postgres:17")
 for i in range(60):
  try:run("docker","exec",PG,"pg_isready","-h","127.0.0.1","-U","postgres");break
  except subprocess.CalledProcessError:time.sleep(1)
 else:raise RuntimeError("database unavailable")
 sql("CREATE SCHEMA kh;"+definition)
 def active(at,obj=p,*,zone=None):
  j=json.dumps(obj,ensure_ascii=False).replace("'","''")
  prefix={None:"","UTC":"SET TIME ZONE 'UTC';","Asia/Aden":"SET TIME ZONE 'Asia/Aden';"}[zone]
  return json.loads(sql(prefix+f"SELECT coalesce(kh.ff360_offer_active_windows('{j}'::jsonb,'{at}'::timestamptz),'null'::jsonb)"))
 cairo='شارع القاهرة';sam='سام مول';kh='شارع الخمسين'
 for d in (7,8,9):
  date=f"2026-12-0{d}"
  assert active(date+"T08:59:59+03:00") is None
  assert active(date+"T09:00:00+03:00")["branches"]==[cairo]
  assert active(date+"T10:00:00+03:00")["branches"]==[cairo,sam,kh]
  assert active(date+"T22:00:00+03:00")["branches"]==[cairo]
  assert active(f"2026-12-{d+1:02}T01:00:00+03:00") is None
 # PostgreSQL renders timestamptz in the session zone. Compare the exact instant.
 cutoff=datetime(2026,12,9,19,tzinfo=timezone.utc)
 for zone in (None,"UTC","Asia/Aden"):
  x=active("2026-12-09T21:59:59+03:00",zone=zone)
  assert datetime.fromisoformat(x["endsAt"])==cutoff and len(x["branchWindows"])==3,x
  assert active("2026-12-09T22:00:00+03:00",zone=zone)["branches"]==[cairo]
 print("PASS exact offer cutoff in default, UTC and Asia/Aden sessions")
 for k in ("branchWindows","branches"):
  o=json.loads(json.dumps(p));o[k]=None;assert active("2026-12-09T12:00:00+03:00",o) is None
 o=json.loads(json.dumps(p));del o["branchWindows"];assert active("2026-12-09T12:00:00+03:00",o) is None
 o=json.loads(json.dumps(p));o["branchWindows"][sam][0]["endsAt"]="invalid";assert active("2026-12-09T12:00:00+03:00",o) is None
 o=json.loads(json.dumps(p));o["branchWindows"][sam][1]["startsAt"]=o["branchWindows"][sam][0]["startsAt"];assert active("2026-12-09T12:00:00+03:00",o) is None
 legacy={k:p[k] for k in ("startsAt","endsAt","branches")};assert active("2026-12-09T12:00:00+03:00",legacy)["branches"]==p["branches"]
 # Verify the exact marketing filter in the additive RPC, without modifying production schedules.
 marketing_src=(ROOT/"supabase/ff360-offer-marketing-visibility.sql").read_text()
 predicate=re.search(r"FROM approved WHERE (kh\.ff360_offer_active_windows\(j - ARRAY\['branchWindows','branchEndsAt','businessDays'\],statement_timestamp\(\)\) IS NOT NULL)",marketing_src).group(1)
 def visible(at,obj=p):
  j=json.dumps(obj,ensure_ascii=False).replace("'","''")
  expr=predicate.replace("statement_timestamp()",f"'{at}'::timestamptz")
  return sql(f"SELECT ({expr}) FROM (SELECT '{j}'::jsonb j) s")=="t"
 assert not visible("2026-12-07T08:59:59+03:00")
 assert visible("2026-12-08T08:05:00+03:00") and active("2026-12-08T08:05:00+03:00") is None
 assert visible("2026-12-08T09:00:00+03:00")
 assert visible("2026-12-10T00:59:59+03:00") and not visible("2026-12-10T01:00:00+03:00")
 print("PASS marketing period independently of sales windows")
 date_src=(ROOT/"supabase/ff360-offer-date-only.sql").read_text()
 assert "SELECT j,kh.ff360_offer_active_windows(j - ARRAY['branchWindows','branchEndsAt','businessDays'],statement_timestamp()) AS availability FROM approved" in date_src
 assert "FROM active WHERE availability IS NOT NULL" in date_src
 assert visible("2026-12-08T03:00:00+03:00") and visible("2026-12-09T23:00:00+03:00")
 assert not visible("2026-12-10T01:00:00+03:00")
 print("PASS date-only public sales projection and exact final expiration")

 # Execute the exact D165 public RPC body as anon in disposable PostgreSQL.
 # No production migration or campaign mutation: fixture times relative to isolated DB.
 exact_rpc=re.search(r"CREATE OR REPLACE FUNCTION public\.ff_public_menu_live\(\)[\s\S]*?\$function\$;",date_src).group()
 sql("""CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
 CREATE TABLE kh."البنود_والمعلومات" ("رمز_البند" text PRIMARY KEY,"المحتوى" jsonb NOT NULL);
 CREATE FUNCTION public.ff_public_menu_v14() RETURNS jsonb LANGUAGE sql AS $fixture$
 SELECT '{"base_fixture":true,"marketingOffers":[{"private_fixture":"must disappear"}]}'::jsonb $fixture$;
 REVOKE ALL ON FUNCTION kh.ff360_offer_active_windows(jsonb,timestamptz) FROM PUBLIC,anon,authenticated,service_role;
 """+exact_rpc+"""
 REVOKE ALL ON FUNCTION public.ff_public_menu_live() FROM PUBLIC;
 GRANT EXECUTE ON FUNCTION public.ff_public_menu_live() TO anon,authenticated,service_role;
 """)
 fixture={**p,"id":"ofr_QA-D165","sku":"QA-D165","name":"QA approved","desc":"QA description","price":2000,"items":[{"name":"QA item","qty":1}],"imagePath":"offers/qa.png","approval":"approved","enabled":True,"imagePolicy":"FF-MKT-POL-IMG-001","imageRequired":True,"imageApproved":True,"publicationBlocked":False,"private_fixture":"must not appear"}
 j=json.dumps(fixture,ensure_ascii=False).replace("'","''")
 sql(f"""INSERT INTO kh."البنود_والمعلومات" VALUES ('MENU-OFR-QA','{j}'::jsonb||jsonb_build_object('startsAt',statement_timestamp()-interval '1 day','endsAt',statement_timestamp()+interval '1 day'));""")
 # All offer metadata except the approved public contract must be absent.
 def public_reply():
  return json.loads(sql("SET ROLE anon; SELECT public.ff_public_menu_live();"))
 reply=public_reply()
 assert reply["base_fixture"] is True and "marketingOffers" not in reply and len(reply["offers"])==1
 offer=reply["offers"][0]
 assert set(offer)=={"id","sku","name","desc","price","startsAt","endsAt","branches","items","imagePath"}
 assert offer["branches"]==p["branches"] and offer["price"]==2000 and offer["items"]==fixture["items"]
 assert "private_fixture" not in json.dumps(reply) and "branchWindows" not in offer
 assert sql("SELECT NOT has_schema_privilege('anon','kh','USAGE') AND NOT has_function_privilege('anon','kh.ff360_offer_active_windows(jsonb,timestamptz)','EXECUTE')")=="t"
 # Individual approval/image guards, nonmatching record code, malformed and future/expired dates.
 sql('CREATE TABLE public.qa_approved AS SELECT * FROM kh."البنود_والمعلومات"')
 for key,value in [("approval","pending"),("enabled",False),("imagePolicy","wrong"),("imageRequired",False),("imageApproved",False),("publicationBlocked",True),("imagePath","https://invalid.example/qa.png"),("branches",["not-approved"]),("startsAt","invalid")]:
  v=json.dumps(value,ensure_ascii=False).replace("'","''")
  sql(f"""UPDATE kh."البنود_والمعلومات" SET "المحتوى"=(SELECT "المحتوى" FROM public.qa_approved)||jsonb_build_object('{key}','{v}'::jsonb)""")
  assert public_reply()["offers"]==[],key
 sql("""UPDATE kh."البنود_والمعلومات" SET "المحتوى"=(SELECT "المحتوى" FROM public.qa_approved)||jsonb_build_object('startsAt',statement_timestamp()+interval '1 hour','endsAt',statement_timestamp()+interval '2 hours')""")
 assert public_reply()["offers"]==[]
 sql("""UPDATE kh."البنود_والمعلومات" SET "المحتوى"=(SELECT "المحتوى" FROM public.qa_approved)||jsonb_build_object('startsAt',statement_timestamp()-interval '2 hours','endsAt',statement_timestamp()-interval '1 hour')""")
 assert public_reply()["offers"]==[]
 sql("""UPDATE kh."البنود_والمعلومات" SET "المحتوى"=(SELECT "المحتوى" FROM public.qa_approved),"رمز_البند"='OTHER-QA'""")
 assert public_reply()["offers"]==[]
 print("PASS exact D165 public RPC: authorized dates independent of legacy hours, approval/image guards, public redaction, anon scope, future/expired denial")

 # Execute the guarded additive projection migration on the exact prior D165 function.
 # Restore only disposable fixture and keep the existing checks and ACL.
 sql("""UPDATE kh."البنود_والمعلومات" SET "المحتوى"=(SELECT "المحتوى" FROM public.qa_approved),"رمز_البند"='MENU-OFR-QA'""")
 baseline=public_reply()
 assert len(baseline["offers"])==1
 projection=(ROOT/"supabase/ff360-offer-public-item-projection.sql").read_text()
 sql(projection)
 after=public_reply()
 assert after["offers"]==baseline["offers"],"unchanged approved public items and campaign"
 # Extra internal keys at the nested item level must never be emitted.
 sql("""UPDATE kh."البنود_والمعلومات" SET "المحتوى"=jsonb_set("المحتوى",'{items}', '[{"name":"QA item","qty":1,"private_fixture":{"cost":123,"ingredients":["restricted"],"supplier":"fixture"}},{"name":"QA second","qty":2,"sku":"internal-reference","partner":true}]'::jsonb)""")
 safe=public_reply()
 assert safe["offers"][0]["items"]==[{"name":"QA item","qty":1},{"name":"QA second","qty":2}]
 assert all(secret not in json.dumps(safe) for secret in ("private_fixture","ingredients","supplier","internal-reference","partner"))
 # A bad offer is isolated; another valid campaign and the base menu must remain available.
 sql("""INSERT INTO kh."البنود_والمعلومات" SELECT 'MENU-OFR-SECOND',"المحتوى"||'{"id":"ofr_QA-SECOND","sku":"QA-SECOND"}'::jsonb FROM public.qa_approved""")
 for key,value in [("items",None),("items",[]),("items",{"name":"wrong","qty":1}),("items",[{"name":"bad","qty":0}]),("items",[{"name":"bad","qty":1.5}]),("items",[{"name":"bad","qty":"1"}]),("items",[{"name":"bad","qty":1000}]),("items",[{"name":"","qty":1}]),("items",[{"name":"ok","qty":1},None]),("price","bad"),("price",0),("price",2147483648),("price",1.5)]:
  v=json.dumps(value,ensure_ascii=False).replace("'","''")
  sql(f"""UPDATE kh."البنود_والمعلومات" SET "المحتوى"=(SELECT "المحتوى" FROM public.qa_approved)||jsonb_build_object('{key}','{v}'::jsonb) WHERE "رمز_البند"='MENU-OFR-QA'""")
  reply=public_reply()
  assert reply["base_fixture"] is True and [o["sku"] for o in reply["offers"]]==["QA-SECOND"],(key,value)
 assert sql("SELECT NOT has_schema_privilege('anon','kh','USAGE') AND NOT has_function_privilege('anon','kh.ff360_offer_active_windows(jsonb,timestamptz)','EXECUTE')")=="t"
 print("PASS nested public item projection: approved names/quantities only, order preserved, malformed offer isolated, ACL and campaign dates unchanged")

 # Public menu feeds the existing private F10 mapping review: retain its approved scalar
 # component identities without passing arbitrary source objects or new fields.
 sql((ROOT/"supabase/ff360-offer-public-component-identity.sql").read_text())
 sql("""UPDATE kh."البنود_والمعلومات" SET "المحتوى"=(SELECT "المحتوى" FROM public.qa_approved) WHERE "رمز_البند"='MENU-OFR-QA'""")
 sql("""UPDATE kh."البنود_والمعلومات" SET "المحتوى"=jsonb_set("المحتوى",'{items}', '[{"name":"QA item","qty":1,"sku":"FF-MN-001","cost":123,"ingredients":["restricted"]},{"name":"QA partner","qty":2,"sku":null,"partner":"QA partner","private_fixture":"restricted"}]'::jsonb) WHERE "رمز_البند"='MENU-OFR-QA'""")
 reply=public_reply()
 mapped=next(o for o in reply["offers"] if o["sku"]=="QA-D165")
 assert mapped["items"]==[{"name":"QA item","qty":1,"sku":"FF-MN-001"},{"name":"QA partner","qty":2,"sku":None,"partner":"QA partner"}]
 assert all(x not in json.dumps(mapped) for x in ("cost","ingredients","private_fixture","restricted"))
 # Invalid optional identifiers fail closed without breaking the displayed approved item.
 sql("""UPDATE kh."البنود_والمعلومات" SET "المحتوى"=jsonb_set("المحتوى",'{items}', '[{"name":"QA item","qty":1,"sku":{"secret":"fixture"},"partner":{"secret":"fixture"}},{"name":"QA second","qty":2,"sku":"invalid-reference"},{"name":"QA catalog","qty":3,"sku":"FF-MN-001","partner":"conflicting"}]'::jsonb) WHERE "رمز_البند"='MENU-OFR-QA'""")
 mapped=next(o for o in public_reply()["offers"] if o["sku"]=="QA-D165")
 assert mapped["items"]==[{"name":"QA item","qty":1},{"name":"QA second","qty":2},{"name":"QA catalog","qty":3,"sku":"FF-MN-001"}]
 assert sql("SELECT NOT has_schema_privilege('anon','kh','USAGE') AND NOT has_function_privilege('anon','kh.ff360_offer_active_windows(jsonb,timestamptz)','EXECUTE')")=="t"
 print("PASS F10 component identity compatibility: validated scalar SKU and partner retained; nested/invalid metadata denied")




 print("PASS D137 nine source-derived windows, opening/closing boundaries, overnight gaps, legacy clamp, malformed and incomplete schedule rejection")
finally:subprocess.run(["docker","rm","-f",PG],check=False,stdout=subprocess.DEVNULL)
