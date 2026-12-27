#!/usr/bin/env python3
"""Native application UI producer; inspect original evidence, never adopt Master."""
import argparse, json, sys
from pathlib import Path
p=argparse.ArgumentParser();p.add_argument('--central',required=True);p.add_argument('--input',required=True);p.add_argument('--output',required=True)
a=p.parse_args();sys.path.insert(0,a.central)
from harness.core import read_json,write_json,sha,fingerprint
from harness.application_ui_release import retained_ui
from harness.common_local_release import read_profile
from harness.local_qa import verified_result
from harness.workflow import inspect
value=read_json(a.input);native=Path(__file__).resolve().parents[2]
binding=value['retained_review_binding'];profile=read_profile(native/value['profile'])
retained=retained_ui(native,binding,binding['common_ui_review'],profile)
qa=Path(value['qa_work']);spec=read_json(qa/'spec.json');step=read_json(qa/'step.json')
verified_result(qa,spec['local_qa'],inspect_retained=True)
review=read_json(qa/'local-qa-review.json');record=read_json(qa/'record.json')
assert record['cycle_state']=='VERIFIED' and review['status']=='PASS' and review['unverified']==[]
assert review['result_sha256']==sha((qa/'local-qa-result.json').read_bytes())
assert review['binding_sha256']==fingerprint({'spec':spec,'step':step})
assert review['reviewer']!=spec['local_qa']['implementer']
def ref(f):return {'path':str(f.resolve()),'sha256':sha(f.read_bytes())}
write_json(a.output,{'work_id':value['work_id'],'product_id':binding['product_id'],
 'qa_ready':'PASS','formal_adopted':'NOT_APPLICABLE','app_integration_ready':'PASS',
 'reason':'Application presentation only; no product Master, Formal, Runtime, facts, price, BOM or orderability change.',
 'retained_ui':retained,'fresh_connection_qa':{'spec':ref(qa/'spec.json'),'result':ref(qa/'local-qa-result.json'),'review':ref(qa/'local-qa-review.json')},
 'actual_human_source':binding['common_ui_review']['approval'],'product_master_operations':0,
 'human_decision_issued':False})
print(json.dumps({'status':'PASS','output':a.output}))
