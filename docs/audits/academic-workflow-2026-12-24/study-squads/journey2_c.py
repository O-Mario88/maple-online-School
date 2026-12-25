"""Second journey: final report, the teacher's review and the 20-mark fixture (6 shared, 4 contribution, 6 own reasoning, 4 independent)."""
from call import call
import json
J = json.load(open('journey2.json')); A = J['activity']; K = J['key']; M = J['milestone']; TEAM = J['team']; C = J['criteria']
R, SH, T, V = 'learner_s1', 'sharon.tumusiime.practice@design.maple.test', 'timothy.wasswa.practice@design.maple.test', 'vivian.zawedde.practice@design.maple.test'
base = 'learner/subjects/%s/projects/%d/' % (K, A)
def show(tag, st, body, n=300): print(tag, st, (json.dumps(body)[:n] if st >= 400 else 'ok'))
st, b = call('teacher_math', 'POST', 'activities/projects/%d/milestones/%d/' % (TEAM, M), {'decision': 'accepted', 'feedback': ''}); show('teacher accepts milestone', st, b)
final = 'Below 80 cards Supplier B is cheaper (60 cards: A 50,000, B 45,000). Above 80 cards Supplier A is cheaper (120 cards: A 80,000, B 90,000). At 80 both cost 60,000. We recommend A if the school expects more than 80 guests.'
st, b = call(T, 'POST', base + 'final/submit/', {'text': final}); show('final submit', st, b)
st, t = call('teacher_math', 'GET', 'activities/projects/%d/' % TEAM)
print('teacher team view keys', sorted(t.keys()) if isinstance(t, dict) else t)
team = t.get('team', t)
att = {}
for m in team['members']:
    a = m.get('attempt') or {}
    att[m['learner_id']] = a.get('id')
    print(' member', m['learner_id'], m['name'], '| status', m['attempt_status'], '| attempt', a.get('id'), '| contribution', repr(m['contribution'][:50]), '| journal entries', sum(1 for j in team['journal'] if j['learner_id'] == m['learner_id']))
J['attempts'] = att; open('journey2.json', 'w').write(json.dumps(J))
def marks(vals, levels):
    return [{'criterion_id': c, 'level': l, 'marks': v, 'comment': ''} for c, v, l in zip(C, vals, levels)]
D, DV, FP = 'demonstrating', 'developing', 'further_practice'
# Sam first: only the shared mark, the other three pending
st, b = call('teacher_math', 'POST', 'activities/attempts/%d/assessment/' % att[79], {'outcome': 'assessed', 'feedback': 'Shared mark only; individual evidence pending.', 'criteria': marks([5], [D])})
show('Vivian (Sam): shared mark only, rest pending', st, b)
st, b = call('teacher_math', 'POST', 'activities/attempts/%d/assessment/' % att[79], {'outcome': 'assessed', 'feedback': 'x', 'criteria': [{'criterion_id': C[0], 'level': D, 'marks': 5, 'comment': ''}] + [{'criterion_id': c, 'level': FP, 'marks': None, 'comment': 'pending'} for c in C[1:]]})
show('Vivian (Sam): shared mark, others with no marks', st, b)
# a misleading suggestion: full marks to everyone, in one request for the team
st, b = call('teacher_math', 'POST', 'activities/projects/%d/assessment/' % TEAM, {'outcome': 'assessed', 'criteria': marks([6, 4, 6, 4], [D, D, D, D])}); show('one mark for the whole team (route)', st, b, 120)
for lid, name, vals, levels in [(76, 'Ronald=Amina', [5, 3, 5, 4], [D, DV, D, D]), (77, 'Sharon=Joel', [5, 4, 2, 1], [D, D, FP, FP]), (78, 'Timothy=Ruth', [5, 3, 6, 4], [D, DV, D, D])]:
    st, b = call('teacher_math', 'POST', 'activities/attempts/%d/assessment/' % att[lid], {'outcome': 'assessed', 'feedback': 'Marked on the 20-mark rubric.', 'criteria': marks(vals, levels)})
    show('assess ' + name, st, b)
    if st < 400:
        a = b.get('assessment') or b
        print('   stored', json.dumps(a)[:500])
