"""Second journey: the independent check after the group work (S14) and a delayed reassessment (S17). Supplier C: 12,000 + 400 an item; Supplier D: 600 an item."""
from call import call
import json, subprocess, datetime
J = json.load(open('journey2.json')); K = J['key']; att = {int(k): v for k, v in J['attempts'].items()}
D = 'postgres://localhost/maple_5cl7fv_awa_design'
def q(sql): return subprocess.run(['psql', '-Atq', D, '-c', sql], capture_output=True, text=True).stdout.strip()
desc = {"further_practice": "Not shown.", "developing": "Partly shown.", "demonstrating": "Shown clearly."}
body = {"kind": "integration", "school_id": 11, "title": "Two suppliers for the prize-giving", "framing": "Independent check", "class_level_id": 11, "subject_id": 2, "term_id": 3,
  "scenario": "Supplier C charges UGX 12,000 to set up plus UGX 400 an item. Supplier D charges UGX 600 an item. The school may order 50 or 100 items.",
  "tasks": ["Work out each total at 50 and at 100 items.", "Say at what quantity the two cost the same.", "Which supplier would you choose, and what would change your choice?"],
  "expected_output": "Your own working and a reasoned choice.", "teacher_notes": "KEY: 50 items C 32,000 D 30,000; 100 items C 52,000 D 60,000; equal at 60 (36,000).",
  "topic_ids": [13], "competency_ids": [64, 65], "follow_up_only": True, "evidence_kinds": ["data_calculations", "recommended_solution"],
  "rubric": {"title": "Independent check", "objective": "Applies the fixed-fee comparison alone to new figures.", "criteria": [
     {"name": "Counts the fixed fee", "competency_id": 64, "evidence": "Working", "descriptors": desc, "max_marks": None},
     {"name": "Finds where the choice changes", "competency_id": 65, "evidence": "Working", "descriptors": desc, "max_marks": None}]}, "publish": True}
if 'check' not in J:
    st, a = call('teacher_math', 'POST', 'activities/', body); print('create the check', st, a.get('id') if st < 400 else a)
    J['check'] = a['id']; J['check_criteria'] = [c['id'] for c in a['rubric']['criteria']]; open('journey2.json', 'w').write(json.dumps(J))
CH = J['check']
st, t = call('teacher_math', 'GET', 'activities/attempts/%d/follow-ups/tasks/' % att[77]); print('tasks offered for Sharon', st, json.dumps(t)[:300])
now = datetime.datetime.now(datetime.timezone.utc)
# Sharon (Joel): strong team answer, weak own answer -> check now
st, f1 = call('teacher_math', 'POST', 'activities/attempts/%d/follow-ups/' % att[77], {'activity_id': CH, 'purpose': 'transfer', 'opens_at': None, 'due_at': (now + datetime.timedelta(days=3)).isoformat()}); print('schedule for Sharon now', st, json.dumps(f1)[:300])
# Timothy (Ruth): a retention check in two weeks
st, f2 = call('teacher_math', 'POST', 'activities/attempts/%d/follow-ups/' % att[78], {'activity_id': CH, 'purpose': 'transfer', 'opens_at': (now + datetime.timedelta(days=14)).isoformat(), 'due_at': (now + datetime.timedelta(days=21)).isoformat()}); print('schedule for Timothy in 14 days', st, json.dumps(f2)[:300])
for who, name in [('sharon.tumusiime.practice@design.maple.test', 'Sharon'), ('timothy.wasswa.practice@design.maple.test', 'Timothy'), ('learner_s1', 'Ronald')]:
    st, fl = call(who, 'GET', 'learner/subjects/%s/follow-ups/' % K); print(name, 'follow-ups', st, json.dumps(fl)[:420])
    st, o = call(who, 'GET', 'learner/subjects/%s/activities/%d/' % (K, CH)); print('   opens the check', st, (json.dumps(o)[:140] if st >= 400 else 'open; key in payload: %s' % ('KEY:' in json.dumps(o))))
