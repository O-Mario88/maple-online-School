"""The brief's second journey (section 10): two study squads test a school event budget, one in writing and one with a
call that fails. Run after first.py, on the same database."""
from base import *
from datetime import datetime, timedelta, timezone
T, MUM, KEY = 'pilot_teacher', 'notebooks_parent', 'class-92'
P = {'amina': 'notebooks_amina', 'joel': 'notebooks_joel', 'ruth': 'notebooks_ruth', 'sam': 'notebooks_sam', 'ivan': 'pilot_learner', 'mercy': 'pilot_learner_mercy', 'paul': 'pilot_learner_paul'}
ID = {'amina': 272, 'joel': 273, 'ruth': 274, 'sam': 275, 'ivan': 112, 'mercy': 113, 'paul': 114}
for w in ('ivan', 'mercy', 'paul'): sql(f"insert into classes_classenrollment (enrolled_class_id, student_id, status, enrolled_at) select 92, {ID[w]}, 'active', now() - interval '30 days' where not exists (select 1 from classes_classenrollment where enrolled_class_id=92 and student_id={ID[w]})")
OUT = {r[0]: int(r[1]) for r in sql("select code, id from curriculum_topiccompetency where code like 's1-math-13-%'")}
PROFIT, PERCENT = OUT['s1-math-13-a'], OUT['s1-math-13-b']; TOPIC = int(sql(f"select topic_id from curriculum_topiccompetency where id={PROFIT}")[0][0])
now = datetime.now(timezone.utc); iso = lambda d: d.strftime('%Y-%m-%dT%H:%M:%SZ'); day = lambda n: (now + timedelta(days=n)).strftime('%Y-%m-%d')
def squads(who): return do(P[who], 'GET', 'learner/squads/')['squads']
def squad(who, name): return next((s for s in squads(who) if s['name'] == name), None)
def project(who, method='GET', rest='', body=None, want=(200, 201)): return do(P[who], method, f'learner/subjects/{KEY}/projects/{PRO}/{rest}', body, want)
def notes(who): return len(sql(f"select 1 from inbox_notifications where user_id = {ID[who]}"))

# 1: a suggestion the teacher reads alone; then two squads.
sug = do(T, 'POST', 'class-squads/groups/suggest/', {'class_id': 92, 'method': 'recommended', 'topic_id': TOPIC, 'max_members': 4})
ok('1', f"Maple proposes groups by a stated rule ({sug['by']}) and offers another way to study", sug['groups'] and sug['alternative'], sug)
ok('1', 'proposing enrols nobody and tells nobody', all(not any(s['name'].startswith('Print') for s in squads(w)) for w in ('amina', 'joel')))
def make(name, who): return do(T, 'POST', 'class-squads/', {'class_id': 92, 'topic_id': TOPIC, 'outcome_ids': [PROFIT, PERCENT], 'learner_ids': [ID[w] for w in who], 'name': name, 'description': 'We compare what two printers charge.', 'objective': 'Each learner can say when a fixed fee is worth paying, on their own.', 'max_members': 4, 'starts_on': day(0), 'ends_on': day(40), 'rules': 'Be kind. Give a reason.', 'allow_files': True, 'allow_video': True, 'allow_group_work': True})['id']
W, C = make('Printing on paper', ('amina', 'joel', 'ruth', 'sam')), make('Printing by call', ('ivan', 'paul'))
closed = squad('amina', 'Printing on paper')
st, out = tried(P['amina'], 'POST', f"learner/squads/{closed['id']}/messages/", {'body': 'Hello'})
ok('1', 'a new squad cannot be written in until its teacher opens the chat', st in (403, 409), (st, out))
for q in (W, C):
    do(T, 'POST', f'class-squads/{q}/moderate/'); do(T, 'POST', f'class-squads/{q}/chat/', {'chat': 'open'})
do(T, 'POST', f'class-squads/{C}/invitations/', {'learner_ids': [ID['mercy']], 'purpose': 'To practise comparing two costs out loud.', 'alternative': 'Do the same comparison on paper and hand it to me.', 'respond_by': day(5)})
inv = do(P['mercy'], 'GET', 'learner/squads/invitations/')['invitations'][0]
ok('1', 'an invitation says what it is for and what to do instead', inv['purpose'] and inv['alternative'], inv)
tasks = lambda w: text(do(P[w], 'GET', 'learner/progress/')['to_do'])
was = (tasks('mercy'), notes('mercy'))
do(P['mercy'], 'POST', f"learner/squads/invitations/{inv['id']}/", {'answer': 'decline'})
ok('1', 'saying no enrols nobody and costs nothing', squad('mercy', 'Printing by call') is None and (tasks('mercy'), notes('mercy')) == was)

# 2: the project, whose first question each answers alone.
LINES = (('Team solution', 'team', 6, None), ('Contribution', 'contribution', 4, None), ('Reasoning', 'reasoning', 6, PROFIT), ('Application', 'application', 4, PERCENT))
b = {'kind': 'project', 'title': 'Who prints the programmes?', 'framing': 'Compare two printers and defend a choice.', 'class_level_id': int(sql('select class_level_id from classes_class where id=92')[0][0]), 'subject_id': 2,
     'scenario': 'Supplier A charges UGX 20,000 to set up and UGX 500 a card. Supplier B charges UGX 750 a card and nothing to set up. The school may need 60 cards or 120.', 'expected_output': 'A comparison, your evidence, assumptions and recommendation', 'materials': 'Paper', 'teacher_notes': 'At 60: A 50,000, B 45,000. At 120: A 80,000, B 90,000. Equal at 80: 60,000.',
     'topic_ids': [TOPIC], 'competency_ids': [PROFIT, PERCENT], 'element_ids': [],
     'project': {'type': 'entrepreneurship', 'grouping': 'group', 'group_size': 4, 'objectives': ['Compare two costs at two quantities'], 'weeks': 2, 'safety': '', 'reflection_prompt': 'What would change your mind?', 'proposal_required': False, 'defence_question': 'Why does a set-up charge matter less for a big order?', 'first_question': 'Does the lower price for one card always save money? Say why.', 'milestones': [{'title': 'Both costs at both quantities', 'evidence_kind': 'data_calculations'}]},
     'rubric': {'objective': 'Chooses a supplier', 'criteria': [{'name': n, 'aspect': a, 'max_marks': m, 'competency_id': o, 'evidence': 'Their work', 'descriptors': {'further_practice': 'Needs help', 'developing': 'Partly', 'demonstrating': 'Fully'}} for n, a, m, o in LINES]}, 'publish': True}
st, made = tried(T, 'POST', 'activities/', b)
if st != 201: raise SystemExit(f'project = {st} {made}')
PRO = made['id']; LINE = {c['name']: c['id'] for c in made['rubric']['criteria']}; MILE = made['project']['milestones'][0]['id']
for q in (W, C): do(T, 'POST', f'class-squads/{q}/tasks/', {'activity_id': PRO})
page = text(project('amina'))
ok('2', "the squad's page never carries the key or the other squad", not any(k in page for k in ('45,000', '80,000', '90,000', 'Ivan', 'Paul')), page)
st, out = tried(P['amina'], 'PUT', f'learner/subjects/{KEY}/projects/{PRO}/milestones/{MILE}/', {'text': 'B is cheaper.'})
ok('2', 'the shared work waits until she has answered on her own', st == 409 and out['code'] == 'answer_first', (st, out))
FIRST = {'amina': 'Yes, a lower price for each card is always cheaper.', 'joel': 'No. The set-up money is shared by all the cards.', 'ruth': 'It depends how many cards.', 'sam': 'I am not sure.', 'ivan': 'Yes.', 'paul': 'No, there may be a fee.'}
for w, a in FIRST.items(): project(w, 'POST', 'first-answer/', {'text': a})
ok('2', "nobody reads another's first answer", not any(FIRST[o][:20] in text(project(w)) for w in ('amina', 'joel') for o in FIRST if o != w))
st, out = tried(P['mercy'], 'GET', f'learner/subjects/{KEY}/projects/{PRO}/')
ok('1', 'a learner in neither squad sees no team, no members and no work', st == 404 or not any(k in text(out) for k in ('Amina', 'Joel', 'Ivan')), out)

# 3: roles, a question with a source, a disagreement with a reason, a revision.
for w, r in (('amina', 'Coordinator'), ('joel', 'Analyst')): do(T, 'POST', f'class-squads/{W}/members/{ID[w]}/role/', {'role': r})
slug = squad('amina', 'Printing on paper')['id']
book = sql("select id from resources_contentitem where title = 'Counting Every Cost'")[0][0]
res = do(T, 'GET', f'class-squads/{W}/resources/'); refs = [r.get('ref') for k in res.values() if isinstance(k, list) for r in k if isinstance(r, dict)]
ref = next((r for r in refs if r and book in r), None); do(T, 'POST', f'class-squads/{W}/resources/', {'ref': ref})
say = lambda who, s, body, **m: do(P[who], 'POST', f'learner/squads/{s}/messages/', {'body': body, 'client_key': key(), **m})
teach = lambda q, words, **m: do(T, 'POST', f'class-squads/{q}/messages/', {'text': words, 'client_key': key(), **m})['id']
teach(W, 'At what quantity would the choice change?')
q1 = say('amina', slug, 'Page 1 says list everything paid for. Does the set-up count for 120 cards too?', kind='question', source={'ref': ref, 'at': 1})
a1 = say('joel', slug, 'Yes, but only once, however many cards.', reply_to=q1['id'])
c1 = say('ruth', slug, 'I disagree that A is dearer for every order: at 80 both cost the same, and after that A costs less.', kind='challenge', reply_to=a1['id'])
do(T, 'POST', f"class-squads/{W}/messages/{c1['id']}/verify/", {'verified': True})
do(P['amina'], 'POST', f"learner/squads/{slug}/messages/{q1['id']}/answered/", {'answered': True})
room = {m['id']: m for m in squad('sam', 'Printing on paper')['chat']}
ok('3', 'the squad reads the question with its source, the answer and the challenge the teacher settled', {q1['id'], a1['id'], c1['id']} <= set(room) and 'Counting Every Cost' in text(room[q1['id']]), room)
ok('3', "the other squad's room holds none of it", 'dearer for every order' not in text(squads('ivan')) and tried(P['ivan'], 'POST', f'learner/squads/{slug}/messages/', {'body': 'hi'})[0] in (403, 404))
k = key(); m1 = tried(P['joel'], 'POST', f'learner/squads/{slug}/messages/', {'body': 'My line went dead, sending again.', 'client_key': k}); m2 = tried(P['joel'], 'POST', f'learner/squads/{slug}/messages/', {'body': 'My line went dead, sending again.', 'client_key': k})
ok('3', 'a learner whose connection drops and sends again has written once', m1[1]['id'] == m2[1]['id'], (m1, m2))

# The two ways of meeting: in writing, and a call that cannot be held.
plan = lambda q, **m: do(T, 'POST', f'class-squads/{q}/sessions/', {'title': 'Which printer?', 'question': 'At what quantity would the choice change?', 'agenda': '', 'starts_at': iso(now + timedelta(minutes=5)), 'minutes': 30, 'anyway': True, **m})['sessions'][0]
LINK = 'https://teams.microsoft.com/l/meetup-join/19%3ameeting_journey%40thread.v2/0'
sw = plan(W)
sc = plan(C, meeting_link=LINK, lobby_checked=True)
cslug = squad('ivan', 'Printing by call')['id']
ok('meeting', 'the call has no link in the page, and only a member is given it', 'teams.microsoft' not in text(squads('ivan')) and do(P['ivan'], 'POST', f"learner/squads/{cslug}/sessions/{sc['id']}/join/")['link'] == LINK and tried(P['mercy'], 'POST', f"learner/squads/{cslug}/sessions/{sc['id']}/join/")[0] == 404)
w2 = do(T, 'POST', f"class-squads/{C}/sessions/{sc['id']}/written/", {'reason': 'The call would not connect.'})['sessions'][0]
ok('meeting', 'a call that fails becomes the same session in writing with at least a day to answer', w2['id'] == sc['id'] and w2['way'] != sc['way'] and datetime.fromisoformat(w2['respond_by'].replace('Z', '+00:00')) - now > timedelta(hours=23), w2)
ok('meeting', 'the link is no longer given out', tried(P['ivan'], 'POST', f"learner/squads/{cslug}/sessions/{sc['id']}/join/")[0] in (404, 409))

# 4: the team's work, once; two members writing at once.
one = 'A at 60: 50,000. B at 60: 45,000. A at 120: 80,000. B at 120: 90,000. Both 60,000 at 80.'
project('amina', 'PUT', f'milestones/{MILE}/', {'text': 'A at 60: 50,000.', 'was': ''})
st, out = tried(P['joel'], 'PUT', f'learner/subjects/{KEY}/projects/{PRO}/milestones/{MILE}/', {'text': 'B at 60: 45,000.', 'was': ''})
ok('4', "a teammate's words are not replaced unseen", st == 412, (st, out))
project('joel', 'POST', f'milestones/{MILE}/submit/', {'text': one, 'was': 'A at 60: 50,000.'})
for w, c in (('amina', 'I counted the set-up cost and changed my mind after Ruth showed 80 cards.'), ('joel', 'I checked the unit sums.'), ('ruth', 'I found where both cost the same.')): project(w, 'PUT', 'contribution/', {'contribution': c})
project('ruth', 'POST', 'final/submit/', {'text': 'For 60 cards choose B. For 120 choose A. ' + one + ' We assume nothing is charged for delivery.'})
team = int(sql(f"select team_id from project_team_members where learner_id={ID['amina']} and team_id in (select id from project_teams where activity_id={PRO})")[0][0])
for w, d in (('amina', 'The set-up is shared by more cards.'), ('joel', 'It is big.'), ('ruth', 'Each card carries less of the 20,000.')): project(w, 'POST', 'defence/', {'text': d})

# 6: the marking fixture. No assistant marks a group; the group's mark is shared, the rest is each one's own.
att = {w: int(sql(f"select attempt_id from project_team_members where team_id={team} and learner_id={ID[w]}")[0][0]) for w in ('amina', 'joel', 'ruth', 'sam')}
st, out = tried(T, 'POST', f"activities/attempts/{att['joel']}/suggestion/")
ok('6', 'no assistant suggests marks for group work, so none can give everybody full marks', st == 400, (st, out))
G = lambda n, m, l='developing': {'criterion_id': LINE[n], 'level': l, 'marks': m}
total = lambda w: int(sql(f"select coalesce((select sum(c.marks) from activity_assessments a join activity_assessment_criteria c on c.assessment_id=a.id where a.attempt_id={att[w]} and a.outcome='assessed' and a.superseded_at is null), -1)")[0][0])
do(T, 'POST', f'activities/projects/{team}/marks/', {'criteria': [G('Team solution', 5)]})
FB = {'amina': 'You changed your view for a reason you can show.', 'joel': 'Your sums are right. Say why the set-up charge matters.', 'ruth': 'You found the quantity where it changes.'}
for w, (c, r, a) in {'amina': (3, 5, 4), 'joel': (4, 2, 1), 'ruth': (3, 6, 4)}.items():
    good = w != 'joel'
    do(T, 'POST', f'activities/attempts/{att[w]}/assessment/', {'outcome': 'assessed', 'feedback': FB[w], 'criteria': [G('Contribution', c), G('Reasoning', r, 'demonstrating' if good else 'further_practice'), G('Application', a, 'demonstrating' if good else 'further_practice')]})
ok('6', 'the totals are 17, 12 and 18', (total('amina'), total('joel'), total('ruth')) == (17, 12, 18), [total(w) for w in att])
st, out = tried(T, 'POST', f"activities/attempts/{att['sam']}/assessment/", {'outcome': 'assessed', 'feedback': 'x', 'criteria': [G('Contribution', 0), G('Reasoning', 0), G('Application', 0)]})
ok('6', 'Sam, with nothing of his own yet, is pending and is not marked', st in (400, 409) and total('sam') == -1, (st, out))
do(T, 'POST', f'activities/projects/{team}/marks/', {'criteria': [G('Team solution', 4)], 'reason': 'One assumption was not stated.'})
ok('6', 'corrected to 4, they are 16, 11 and 17, and Sam is still pending', [total(w) for w in ('amina', 'joel', 'ruth', 'sam')] == [16, 11, 17, -1], [total(w) for w in att])
jp = text(project('joel'))
ok('6', "each reads their own feedback and nobody else's", FB['joel'] in jp and FB['amina'] not in jp and FB['ruth'] not in jp, jp)

# 5: a different unseen check each, days later. 7 and 8 follow from it.
crit = lambda name, o: {'name': name, 'competency_id': o, 'evidence': 'Their working', 'descriptors': {'further_practice': 'With help', 'developing': 'Mostly', 'demonstrating': 'Alone'}, 'max_marks': 10}
def check(title, scenario, notes): 
    st, out = tried(T, 'POST', 'activities/', dict(title=title, framing='On your own.', class_level_id=b['class_level_id'], subject_id=2, topic_ids=[TOPIC], competency_ids=[PROFIT, PERCENT], element_ids=[], scenario=scenario, tasks=['Compare both costs', 'Say where the choice changes, and why'], expected_output='Your working', materials='Paper', minutes=30, evidence_kinds=['data_calculations'], teacher_notes=notes, rubric={'objective': 'Compares a fixed and a unit charge', 'criteria': [crit('Compares both costs', PROFIT), crit('Gives the reason', PERCENT)]}, follow_up_only=True, publish=True))
    if st != 201: raise SystemExit(f'{title} = {st} {out}')
    return out['id'], [c['id'] for c in out['rubric']['criteria']]
X, xc = check('Badges for the debating club', 'Supplier C charges UGX 12,000 to set up and UGX 400 a badge. Supplier D charges UGX 600 a badge. Compare 50 and 100.', 'C 32,000 and D 30,000; C 52,000 and D 60,000; equal at 60, 36,000.')
Y, yc = check('Two ways to the science fair', 'A bus costs UGX 90,000 and UGX 1,000 for each learner. A taxi costs UGX 4,000 for each learner. Compare 20 and 40 learners.', 'Bus 110,000 and 130,000; taxi 80,000 and 160,000; equal at 30.')
def follow(w, task, days):
    f = do(T, 'POST', f'activities/attempts/{att[w]}/follow-ups/', {'activity_id': task, 'purpose': 'transfer', 'opens_at': iso(now + timedelta(days=days)), 'due_at': iso(now + timedelta(days=days + 7))})
    return (f['follow_ups'][-1] if 'follow_ups' in f else f)
fa, fj = follow('amina', Y, 14), follow('joel', X, 8)
ok('5', 'each member has a different check on a different day, unseen until then', fa['opens_at'] != fj['opens_at'] and not any('badge' in text(do(P[w], 'GET', f'learner/subjects/{KEY}/follow-ups/')).lower() for w in ('amina', 'joel')), (fa, fj))
sql(f"update activity_follow_ups set opens_at = now() - interval '1 hour', due_at = now() + interval '6 days' where id = {fj['id']}")
path = f'learner/subjects/{KEY}/activities/{X}/'
seen = text(do(P['joel'], 'GET', path)); ok('5', "Joel's check carries no key", not any(k in seen for k in ('32,000', '52,000', '36,000')), seen)
do(P['joel'], 'PUT', path + 'attempt/', {'understanding': 'Which is cheaper at 50 and at 100.', 'plan': 'Work out both.', 'response': 'At 50 C is 32,000 and D 30,000. At 100 C is 52,000 and D 60,000. Equal at 60, because the 12,000 is then shared by enough badges.', 'evidence': {'data_calculations': {'text': '12,000 + 50 × 400; 50 × 600'}}}, If_Match='"0"')
aid = do(P['joel'], 'POST', path + 'attempt/submit/', None, Idempotency_Key=key())['attempt']['id']
do(T, 'POST', f'activities/attempts/{aid}/assessment/', {'outcome': 'assessed', 'feedback': 'On your own, and you gave the reason.', 'criteria': [{'criterion_id': c, 'level': 'demonstrating', 'marks': 9} for c in xc]})
ok('7', "the group's mark still stands as it was after his own check", total('joel') == 11)
ps = ''.join(text(do(MUM, 'GET', f"parent/children/{ID['amina']}/{part}/")) for part in ('intelligence', 'study-support', 'monthly-report', 'term-progress'))
ok('8', "her mother reads no other child's name, mark or message", not any(k in ps for k in ('Joel', 'Ruth', 'dearer', 'dead, sending')), ps)
rec = do(T, 'POST', 'teacher/study-recommendations/', {'learners': [ID['amina']], 'subject': 'Mathematics', 'skill': 'When a fixed fee is worth paying', 'goal': 'Say why a set-up charge matters less for a large order.', 'criterion': 'Shown in the next check.', 'purpose': 'consolidation', 'required': False, 'competency_id': PROFIT, 'resource': {'kind': 'exercise', 'ref': 'exercise:' + sql("select id from exercises where title='Count every cost first'")[0][0], 'title': 'Count every cost first'}, 'effort_minutes': 15, 'parent_prompt': 'Ask your child to explain when a small fixed fee might save money on a large order.'}, Idempotency_Key=key())
home = do(MUM, 'GET', f"parent/children/{ID['amina']}/study-support/")['results']
ok('8', "her mother is given the teacher's question to ask at home", any('small fixed fee' in r['home_action'] for r in home), home)
reach = do(T, 'GET', f'class-squads/{W}/progress/')['reach']
ok('8', 'the teacher sees how far the squad reached, Sam among those not yet heard from', reach['joined'] == 4 and reach['took_part'] == 3, reach)
ok('8', "a squad's report claims no cause", 'caus' not in text(do(T, 'GET', f'class-squads/{W}/progress/')).lower())
finish()
