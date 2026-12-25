"""S16 / transfer: a team member leaves the class after the work is handed in. The enrolment is changed on the audit database and put back in this script."""
from call import call
import json, subprocess
J = json.load(open('journey2.json')); A = J['activity']; K = J['key']
D = 'postgres://localhost/maple_5cl7fv_awa_design'
def q(sql): return subprocess.run(['psql', '-Atq', D, '-c', sql], capture_output=True, text=True).stdout.strip()
V = 'vivian.zawedde.practice@design.maple.test'
row = q("select id, status from classes_classenrollment where enrolled_class_id=49 and student_id=79"); print('enrolment before', row)
eid = row.split('|')[0]
try:
    q("update classes_classenrollment set status='withdrawn' where id=%s" % eid)
    st, p = call(V, 'GET', 'learner/subjects/%s/projects/%d/' % (K, A)); print('withdrawn learner opens the project', st, (json.dumps(p)[:120] if st >= 400 else 'team %s, final report shown %s' % (p['team']['name'], 'We recommend A' in json.dumps(p))))
    st, b = call(V, 'POST', 'learner/subjects/%s/projects/%d/journal/' % (K, A), {'text': 'Audit: after leaving'}); print('withdrawn learner writes in the journal', st, json.dumps(b)[:120] if st >= 400 else 'stored')
    st, g = call('teacher_math', 'GET', 'activities/%d/groups/' % A); print('teacher group list names her', any(m['learner_id'] == 79 for gr in g['groups'] for m in gr['members']), '| in learners list', any(l['id'] == 79 for l in g['learners']))
    st, t = call('teacher_math', 'GET', 'activities/attempts/%d/' % J['attempts']['79']); print('teacher opens her attempt', st)
    st, pr = call('teacher_math', 'GET', 'teacher/study-recommendations/preview/'); 
finally:
    q("update classes_classenrollment set status='%s' where id=%s" % (row.split('|')[1], eid))
print('enrolment after', q("select id, status from classes_classenrollment where id=%s" % eid))
# the inbox after assessment and correction
for who in ('learner_s1', V):
    st, n = call(who, 'GET', 'inbox/')
    items = n if isinstance(n, list) else n.get('results') or n.get('notifications') or n.get('items') or []
    print(who[:10], 'inbox', st, len(items), [(i.get('kind'), (i.get('title') or '')[:60]) for i in items[:4]])
