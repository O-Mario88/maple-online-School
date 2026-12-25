"""Second journey: two teams in one class (S04), membership change after submission (S16), capacity (S03)."""
from call import call
import json, subprocess
J = json.load(open('journey2.json')); A = J['activity']; K = J['key']
D = 'postgres://localhost/maple_5cl7fv_awa_design'
def q(sql): return subprocess.run(['psql', '-Atq', D, '-c', sql], capture_output=True, text=True).stdout.strip()
T, R = 'timothy.wasswa.practice@design.maple.test', 'learner_s1'
# S04: project 154 has Team A (76, 77) with a journal and a final report, and Team B (78, 79) with nothing
st, pa = call(R, 'GET', 'learner/subjects/%s/projects/154/' % K); st2, pb = call(T, 'GET', 'learner/subjects/%s/projects/154/' % K)
print('Team A member sees team', pa['team']['name'], [m['name'] for m in pa['team']['members']], '| journal', len(pa['team']['journal']))
print('Team B member sees team', pb['team']['name'], [m['name'] for m in pb['team']['members']], '| journal', len(pb['team']['journal']), '| any Team A text', 'collected the figures' in json.dumps(pb))
st, b = call(T, 'POST', 'learner/subjects/%s/projects/154/journal/' % K, {'text': 'Audit: Team B entry'}); print('Team B journal', st)
st, pa = call(R, 'GET', 'learner/subjects/%s/projects/154/' % K); print('Team A sees Team B entry', 'Team B entry' in json.dumps(pa))
# a teacher of another school opening the team
st, x = call('teacher', 'GET', 'activities/projects/%d/' % J['team']); print('another school teacher opens the team', st)
# S03 capacity: project 154 has group size 2; a third member
st, g = call('teacher_math', 'PUT', 'activities/154/groups/6/', {'name': 'Team B', 'members': [{'learner_id': 78, 'responsibility': ''}, {'learner_id': 79, 'responsibility': ''}, {'learner_id': 76, 'responsibility': ''}]}); print('third member in a group of two', st, g if st >= 400 else 'ok')
# S16: Vivian leaves the Suppliers team after the work is handed in and marked
before = q("select id, learner_id, status from activity_attempts where activity_id=%d order by learner_id" % A)
st, g = call('teacher_math', 'PUT', 'activities/%d/groups/%d/' % (A, J['team']), {'name': 'Suppliers', 'members': [{'learner_id': 76, 'responsibility': 'Checks the unit calculations'}, {'learner_id': 77, 'responsibility': 'Checks the set-up cost'}, {'learner_id': 78, 'responsibility': 'Tests a counterexample'}]})
print('remove a member after marking', st, json.dumps(g)[:220] if st >= 400 else 'ok')
print('attempts before:', before.replace('\n', ' ; '))
print('attempts after: ', q("select id, learner_id, status from activity_attempts where activity_id=%d order by learner_id" % A).replace('\n', ' ; '))
print('members now:', q("select learner_id from project_team_members where team_id=%d order by 1" % J['team']).replace('\n', ','))
print('Vivian evidence:', q("select competency_id, level, superseded_at is not null from competency_evidence where learner_id=79 order by recorded_at desc limit 4").replace('\n', ' ; '))
st, pv = call('vivian.zawedde.practice@design.maple.test', 'GET', 'learner/subjects/%s/projects/%d/' % (K, A))
print('Vivian opens the project now', st, 'team' , (pv.get('team') or {}).get('name') if isinstance(pv, dict) else pv, '| sees final report', 'We recommend A' in json.dumps(pv), '| journal', len(((pv.get('team') or {}).get('journal')) or []) if isinstance(pv, dict) else '')
# put her back, as before
st, g = call('teacher_math', 'PUT', 'activities/%d/groups/%d/' % (A, J['team']), {'name': 'Suppliers', 'members': [{'learner_id': 76, 'responsibility': 'Checks the unit calculations'}, {'learner_id': 77, 'responsibility': 'Checks the set-up cost'}, {'learner_id': 78, 'responsibility': 'Tests a counterexample'}, {'learner_id': 79, 'responsibility': 'Records the decision'}]})
print('put back', st, json.dumps(g)[:200] if st >= 400 else 'ok', '| attempts:', q("select id, learner_id, status from activity_attempts where activity_id=%d order by learner_id" % A).replace('\n', ' ; '))
