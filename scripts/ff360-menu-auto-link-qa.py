"""The candidate changes no existing public field, and its schedule carries exactly the approved offers."""
import json,re,subprocess
from pathlib import Path
R=Path(__file__).resolve().parents[1]
def psql(sql,*a): return subprocess.run(['psql','-X','-At','-v','ON_ERROR_STOP=1','-d','ff360_kh_qa',*a],input=sql,text=True,capture_output=True,check=True).stdout.strip()
psql((R/'scripts/ff360-menu-auto-link-qa.sql').read_text())
src=(R/'supabase/ff360-offer-branch-windows.sql').read_text();m=re.search(r'CREATE (?:OR REPLACE )?FUNCTION kh\.ff360_offer_active_windows.*?\$function\$.*?\$function\$;',src,re.S)
psql(m.group())
def fn(f,name):
    t=(R/'supabase'/f).read_text();t=t[t.index('CREATE OR REPLACE FUNCTION public.ff_public_menu_live()'):]
    psql(t.replace('public.ff_public_menu_live()','qa.'+name+'()',1).replace('statement_timestamp()','qa.at()'))
fn('ff360-offer-branch-hours-policy.sql','old');fn('ff360-menu-auto-link.sql','new')
def at(t): return json.loads(psql(f"SELECT set_config('qa.at','{t}',false);SELECT jsonb_build_array(qa.old(),qa.new());").split('\n')[-1])
want={'2026-12-25 23:40+03':[],'2026-12-25 23:50+03':['001','002','003'],'2026-12-26 10:00+03':['001','002','003'],'2026-12-26 23:00+03':['001','002','003'],'2026-12-29 12:00+03':['001','002','003'],'2026-12-29 13:30+03':[]}
for t,w in want.items():
    old,new=at(t);extra={k:new.pop(k) for k in('categories','offerSchedule')}
    assert old==new,t
    got=[o['sku'][-3:] for o in extra['offerSchedule']];assert got==w,(t,got)
    assert extra['categories']==[{'id':'offers','options':[]},{'id':'main','options':['m1','m2']},{'id':'desserts','options':['k1'],'title':'الحلويات'}]
    for o in extra['offerSchedule']:
        assert (o['branchWindows'] is None)==(o['sku']=='FF-OFR-003') and 'approval' not in o
        assert o['items'][0].get('partner')==('شريك' if o['sku']=='FF-OFR-001' else None) and 'sku' in o['items'][0]
    print('PASS',t,got)
print('PASS existing public fields identical at every time; undated, disabled, draft, unhoured and future offers stay out')
