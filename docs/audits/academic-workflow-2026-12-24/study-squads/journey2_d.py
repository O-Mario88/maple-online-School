"""Second journey: what the record holds after marking, then the shared mark corrected from 5 to 4."""
from call import call
import json, subprocess
J = json.load(open('journey2.json')); A = J['activity']; K = J['key']; C = J['criteria']; att = {int(k): v for k, v in J['attempts'].items()}
D = 'postgres://localhost/maple_5cl7fv_awa_design'
def q(sql): return subprocess.run(['psql', '-Atq', D, '-c', sql], capture_output=True, text=True).stdout.strip()
print('evidence on outcomes from project', A)
print(q("select learner_id, competency_id, level, superseded_at is not null from competency_evidence where source_kind='project' and source_id in (%s) order by 1,2,recorded_at" % ','.join(str(v) for v in att.values())) or q("select learner_id, competency_id, level, source_id, superseded_at is not null from competency_evidence where learner_id in (76,77,78,79) and recorded_at > now() - interval '10 minutes' order by 1,2"))
def total(lid):
    st, a = call('teacher_math', 'GET', 'activities/attempts/%d/' % att[lid])
    asm = (a.get('attempt') or a).get('assessment') or a.get('assessment')
    ms = [c['marks'] for c in asm['criteria']]
    return ms, (sum(m for m in ms if m is not None) if all(m is not None for m in ms) else 'no total: %s' % ms), sorted(a.keys())
for lid in (76, 77, 78, 79): print(lid, total(lid)[:2])
print('attempt view keys', total(76)[2])
# correction of the shared mark 5 -> 4, member by member (there is no shared mark to correct once)
levels = {76: ['demonstrating', 'developing', 'demonstrating', 'demonstrating'], 77: ['demonstrating', 'demonstrating', 'further_practice', 'further_practice'], 78: ['demonstrating', 'developing', 'demonstrating', 'demonstrating']}
vals = {76: [4, 3, 5, 4], 77: [4, 4, 2, 1], 78: [4, 3, 6, 4]}
for lid in (76, 77, 78):
    st, b = call('teacher_math', 'POST', 'activities/attempts/%d/assessment/correction/' % att[lid], {'reason': 'The team total at 120 cards was copied wrongly: shared mark 5 to 4.', 'feedback': 'Marked on the 20-mark rubric.',
        'criteria': [{'criterion_id': c, 'level': l, 'marks': v, 'comment': ''} for c, v, l in zip(C, vals[lid], levels[lid])]})
    print('correct', lid, st, json.dumps(b)[:160] if st >= 400 else 'ok')
for lid in (76, 77, 78, 79): print(lid, total(lid)[:2])
print('Vivian was not corrected: her shared mark still reads', total(79)[0][0])
# what each learner is told and shown
for who, lid in [('learner_s1', 76), ('vivian.zawedde.practice@design.maple.test', 79)]:
    st, p = call(who, 'GET', 'learner/subjects/%s/projects/%d/' % (K, A))
    asm = (p.get('attempt') or {}).get('assessment')
    print(lid, 'sees own assessment', json.dumps(asm)[:420])
    others = [m for m in p['team']['members'] if m['learner_id'] != lid]
    print('   sees of the others:', json.dumps(others)[:420])
    st, n = call(who, 'GET', 'notifications/')
    items = n if isinstance(n, list) else n.get('results') or n.get('notifications') or []
    print('   notices', st, [(i.get('kind') or i.get('type'), (i.get('title') or '')[:50]) for i in items[:5]])
