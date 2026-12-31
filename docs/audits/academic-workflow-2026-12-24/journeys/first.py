"""The brief's first journey (section 10): Business Arithmetic, from the notebooks question to a later check."""
from base import *
P = {k: 'notebooks_' + k for k in ('amina', 'joel', 'ruth', 'sam')}; T, MUM = 'pilot_teacher', 'notebooks_parent'
ID = {r[1].split()[0].lower(): int(r[0]) for r in sql("select id, full_name from accounts_user where id in (select student_id from classes_classenrollment where enrolled_class_id = 92)")}
OUT = {r[0]: int(r[1]) for r in sql("select code, id from curriculum_topiccompetency where code like 's1-math-13-%'")}
PROFIT, PERCENT = OUT['s1-math-13-a'], OUT['s1-math-13-b']
FRESH = 171; KEY = 'class-92'
def level(who, outcome):
    """The outcome's level as the learner's own progress page has it."""
    page = do(P[who], 'GET', f'learner/progress/subjects/{KEY}/')
    return next(o for t in page['topics'] for o in t['learning_outcomes'] if o['id'] == outcome)
def due(who): return do(P[who], 'GET', f'learner/progress/subjects/{KEY}/')['outcomes']['due']
def mine(who): return do(P[who], 'GET', 'learner/study-recommendations/')
def submission(who, work): return int(sql(f"select id from assessments_submission where assessment_id = {work} and student_id = {ID[who]}")[0][0])
def skills(o): return [r['skill'] for r in ([o['next_action']] if o['next_action'] else []) + o['week']]

# 3 and 4: the key stays out until release; one mark, two different needs.
sam = text(do(P['sam'], 'GET', 'learner/assignments/170/work/'))
ok('3', "Sam, who has not handed in, is sent none of the answers", not any(k in sam for k in ('25,000', '30,000', '20%', '16.67')), sam)
got = {w: sql(f"select g.score::int, g.teacher_feedback from grading_graderecord g join assessments_submission s on s.id=g.submission_id where s.assessment_id=170 and s.student_id={ID[w]}")[0] for w in ('amina', 'joel')}
ok('4', 'Amina and Joel have the same mark and different feedback', got['amina'][0] == got['joel'][0] == '12' and got['amina'][1] != got['joel'][1], got)
ok('4', 'their levels differ by outcome: her costs, his percentage', (level('amina', PROFIT)['level'], level('amina', PERCENT)['level'], level('joel', PROFIT)['level'], level('joel', PERCENT)['level']) == ('developing', 'demonstrating', 'demonstrating', 'further_practice'))
ok('4', 'each is recommended study for their own gap', skills(mine('amina'))[0] == 'Counting every cost' and skills(mine('joel'))[0].startswith('Profit as a percentage'), (skills(mine('amina')), skills(mine('joel'))))
ok('4', "the teacher's report on Amina is about the topic she missed", do(T, 'GET', f"teacher/learners/{ID['amina']}/intelligence/")['topic_name'] == 'Business Arithmetic')

# 5: finishing study changes no formal level. Joel does his exercise perfectly.
rec = {w: int(sql(f"select recommendation_id from study_recommendation_recipients where learner_id={ID[w]} order by 1 desc limit 1")[0][0]) for w in ('amina', 'joel')}
ex = int(sql("select id from exercises where title = 'Profit out of what you spent'")[0][0])
page = do(P['joel'], 'GET', f'learner/subjects/{KEY}/exercises/{ex}/')
qs = page['exercise']['questions']
ok('5', 'the exercise is sent without its answers', not any(q.get('explanation') or 'answer' in q or 'number' in q for q in qs), qs)
answers = {str(q['id']): a for q, a in zip(qs, [{'choice': 1}, {'number': 25}, {'number': 12.5}])}
st, out = tried(P['joel'], 'POST', f'learner/subjects/{KEY}/exercises/{ex}/attempts/', {'answers': answers}, Idempotency_Key=key())
ok('5', 'Joel does his exercise', st in (200, 201), (st, out))
for w in ('amina', 'joel'): do(P[w], 'POST', f"learner/study-recommendations/{rec[w]}/events/", {'event_id': key(), 'kind': 'finished'})
ok('5', "finishing the study leaves both levels where the teacher put them", (level('amina', PROFIT)['level'], level('joel', PERCENT)['level']) == ('developing', 'further_practice'))
o = do(T, 'GET', f"teacher/study-recommendations/{rec['joel']}/outcomes/")
ok('5', 'the teacher sees it finished and still to be checked', o['learners'][0]['state'] not in ('assessed', 'reassessed', 'retained', 'improved') and not o['learners'][0]['result'], o['learners'][0])
bar = do(T, 'GET', f"teacher/study-recommendations/{rec['amina']}/outcomes/")
ok('5', "Amina's lack of data reached her teacher, who answered on paper", any('no data' in text(b).lower() for b in bar['barriers']) and 'on paper' in mine('amina')['next_action']['fallback'].lower() if mine('amina')['next_action'] else False, bar['barriers'])

# 6: the fresh check.
do(P['amina'], 'POST', f'learner/assignments/{FRESH}/submit/', {'solution': 'Spent 12 × 1,000 + 3,000 = 15,000. Received 12 × 1,500 = 18,000. Profit 3,000. 3,000 ÷ 15,000 × 100 = 20%.', 'final_answer': 'UGX 3,000 profit, 20%. I divided by what the shop spent, delivery included.'})
do(P['joel'], 'POST', f'learner/assignments/{FRESH}/submit/', {'solution': 'Spent 15,000. Received 18,000. Profit 3,000. 3,000 ÷ 18,000 × 100 = 16.67%.', 'final_answer': 'UGX 3,000 profit, 16.67%. I divided by the money that came in.'})
sj, sa = submission('joel', FRESH), submission('amina', FRESH)
RUB = lambda a, b, c: {'c1': a, 'c2': b, 'c3': c}
def mark(sub, score, points, levels, feedback, **more): return do(T, 'PUT', f'teacher/grading/submissions/{sub}/', {'score': score, 'feedback': feedback, 'rubric_scores': points, 'levels': levels, **more})
mark(sj, 11, RUB(8, 1, 2), {'c1': 'demonstrating', 'c2': 'further_practice'}, 'Every cost is counted. The percentage still compares the profit with what came in. We will work with counters next lesson instead of another exercise.')
mark(sa, 20, RUB(8, 8, 4), {'c1': 'demonstrating', 'c2': 'demonstrating'}, 'You counted the delivery this time and said why you divided by the cost.')
ok('6', 'Amina now shows the outcome she had missed; Joel does not yet', (level('amina', PROFIT)['level'], level('joel', PERCENT)['level']) == ('demonstrating', 'further_practice'))
a, j = (do(T, 'GET', f"teacher/study-recommendations/{rec[w]}/outcomes/")['learners'][0] for w in ('amina', 'joel'))
print('      teacher sees', a['state'], '/', a['result'], '|', j['state'], '/', j['result'])
ok('6', "the teacher sees that her study was followed by the outcome and his was not", a['result'] != j['result'] and a['result'], (a, j))
ok('9', "Amina's settled study is no longer her next step", 'Counting every cost' not in skills(mine('amina')), skills(mine('amina')))
ok('6', "Joel still has a next step on the outcome he misses", any(PERCENT == n.get('outcome_id') or 'percentage' in text(n).lower() for n in [mine('joel')['next_action'] or {}] + mine('joel')['week']), mine('joel'))
month = do(MUM, 'GET', f"parent/children/{ID['amina']}/monthly-report/")
ok('9', "her mother reads both outcomes as mastered and nothing left to help with", len(month['mastered']) == 2 and not month['support'], month)
ok('9', 'her mother is not told of any suggestion or other child', not any(w in text(month) for w in ('Joel', 'suggest', 'Ruth')), month)

# 8: a real-life choice, prompted; 7: a later transfer, unprompted.
crit = lambda name, outcome, m: {'name': name, 'competency_id': outcome, 'evidence': 'Their working', 'descriptors': {'further_practice': 'With help', 'developing': 'Mostly', 'demonstrating': 'Alone, with reasons'}, 'max_marks': m}
base = dict(class_level_id=int(sql("select class_level_id from classes_class where id=92")[0][0]), subject_id=2, topic_ids=[int(sql("select topic_id from curriculum_topiccompetency where id=%d" % PROFIT)[0][0])], competency_ids=[PROFIT, PERCENT], element_ids=[], materials='Paper', minutes=60, evidence_kinds=['data_calculations', 'recommended_solution'], publish=True, expected_output='A costed choice')
FOR_CLASS = {'purpose': 'regular', 'difficulty': '', 'participation': 'individual', 'opens_at': None, 'audience': {'to': 'class', 'class_id': 92, 'squad_ids': [], 'learner_ids': []}}
def write(title, scenario, tasks, notes, **more):
    b = dict(base, title=title, framing='Choose with every cost in view.', scenario=scenario, tasks=tasks, teacher_notes=notes, rubric={'objective': 'Compares costs and defends a choice', 'criteria': [crit('Counts every cost', PROFIT, 10), crit('Profit as a percentage of cost', PERCENT, 10)]}, **more)
    st, out = tried(T, 'POST', 'activities/', b)
    if st != 201: raise SystemExit(f'write {title} = {st} {out}')
    return out['id'], [c['id'] for c in out['rubric']['criteria']]
quotes, qc = write('Two quotations for speech day', 'The school is choosing who prints 60 programmes. One shop charges UGX 15,000 to set up and UGX 300 a copy. Another charges UGX 600 a copy and UGX 5,000 to deliver.',
    ['List every cost in each quotation', 'Choose one and defend it', 'The school now needs 30 copies. Revise your choice'], 'At 60 the first costs 33,000 and the second 41,000. At 30 they cost 24,000 and 23,000.', settings=FOR_CLASS, guidance={'mode': 'guided', 'prompts': {'plan': 'What does each shop charge for besides the copies?'}})
cards, cc = write('Cards for the wildlife club', 'A printer charges UGX 20,000 to set up and UGX 500 a card. The club orders 100 cards and sells them at UGX 900 each.',
    ['Work out the cost, the money received, the profit and the profit as a percentage of the cost', 'Only 75 cards sell and the rest are worth nothing. What happens?', 'Why does the money spent stay the same?'], 'Cost 70,000, received 90,000, profit 20,000, about 28.57%. With 75 sold: 67,500 received, a loss of 2,500.', follow_up_only=True)
def hands_in(who, activity, answer):
    path = f'learner/subjects/{KEY}/activities/{activity}/'
    seen = do(P[who], 'GET', path)
    rev = seen['attempt']['revision'] if seen.get('attempt') else 0
    do(P[who], 'PUT', path + 'attempt/', {'understanding': 'Which costs least, all in.', 'plan': 'List each cost, then compare.', 'response': answer, 'evidence': {'data_calculations': {'text': answer}, 'recommended_solution': {'text': answer}}}, If_Match=f'"{rev}"')
    k = key(); first = do(P[who], 'POST', path + 'attempt/submit/', None, Idempotency_Key=k); again = do(P[who], 'POST', path + 'attempt/submit/', None, Idempotency_Key=k)
    return seen, first['attempt']['id'], first['attempt'] == again['attempt']
seen, at, same = hands_in('amina', quotes, 'At 60: 15,000 + 18,000 = 33,000 against 36,000 + 5,000 = 41,000, so the first. At 30: 24,000 against 23,000, so the second. The set-up cost is spread over fewer copies.')
ok('8', "the task is sent without the teacher's key", not any(k in text(seen) for k in ('33,000', '41,000', '24,000')), seen)
ok('8', 'handing in twice with one key is one hand-in', same)
def assess(attempt, ids, levels, marks, feedback): return do(T, 'POST', f'activities/attempts/{attempt}/assessment/', {'outcome': 'assessed', 'feedback': feedback, 'criteria': [{'criterion_id': c, 'level': l, 'marks': m} for c, l, m in zip(ids, levels, marks)]})
assess(at, qc, ('demonstrating', 'demonstrating'), (10, 9), 'You changed your mind for a reason you can show.')
before = due('amina')
fu = do(T, 'POST', f'activities/attempts/{at}/follow-ups/', {'activity_id': cards, 'purpose': 'transfer'})
ok('7', 'the later check is set and she cannot see or open it yet', not do(P['amina'], 'GET', f'learner/subjects/{KEY}/follow-ups/')['results'] and tried(P['amina'], 'GET', f'learner/subjects/{KEY}/activities/{cards}/')[0] == 404)
fid = fu['follow_ups'][-1]['id']
sql(f"update activity_follow_ups set opens_at = now() - interval '1 hour', due_at = now() + interval '6 days' where id = {fid}")
opened = do(P['amina'], 'GET', f'learner/subjects/{KEY}/follow-ups/')['results']
ok('7', 'once its day comes she can open it, and it carries no prompts and no key', len(opened) == 1 and not any(k in text(do(P['amina'], 'GET', f'learner/subjects/{KEY}/activities/{cards}/')) for k in ('70,000', '28.57', '2,500', 'What does each shop')), opened)
_, at2, _ = hands_in('amina', cards, 'Cost 20,000 + 50,000 = 70,000. Received 90,000. Profit 20,000, 20,000 ÷ 70,000 = 28.57%. With 75 sold they get 67,500 and lose 2,500. All 100 were printed and paid for, so the spending stays.')
assess(at2, cc, ('demonstrating', 'demonstrating'), (10, 10), 'You explained why the spending stays the same.')
after = until(lambda: due('amina'), lambda d: d['transfer_verified'] > before['transfer_verified'], 20)
ok('7', f"both outcomes now count as shown in a new setting ({before['transfer_verified']} to {after['transfer_verified']}), out of every outcome due", after['transfer_verified'] == before['transfer_verified'] + 2 and after['of'] == before['of'], (before, after))

# 4: a suggestion that gives marks for the wrong denominator is set aside, and is never posted by itself. Sam makes
# Joel's mistake here, so that Joel's own story goes on unchanged.
juice, jc = write('Juice at the sports day', 'The club spends UGX 20,000 on juice and UGX 5,000 on ice, and sells it all for UGX 30,000.',
    ['Work out the profit', 'Give the profit as a percentage of what was spent'], 'Spent 25,000, received 30,000, profit 5,000, which is 20% of what was spent.', settings=FOR_CLASS)
_, wrong, _ = hands_in('sam', juice, 'Spent 25,000. Received 30,000. Profit 5,000. 5,000 / 30,000 = 16.67%.')
do(T, 'POST', f'activities/attempts/{wrong}/suggestion/', None, (200, 201, 202))
read = lambda: sql(f"select id, status, decision, suggestion from marking_assists where attempt_id = {wrong}")[0]
found = until(read, lambda row: row[1] != 'pending')
percent = next((c for c in json.loads(found[3])['criteria'] if c['key'] == 'c2'), {}) if found[1] == 'ready' else {}
ok('4', f"the suggestion gives the wrong percentage {percent.get('marks')} of 10", (percent.get('marks') or 0) >= 5, found)
ok('4', 'no mark follows from it, and Sam is not told of it', not sql(f'select 1 from activity_assessments where attempt_id = {wrong}') and 'suggest' not in text(do(P['sam'], 'GET', f'learner/subjects/{KEY}/activities/{juice}/')).lower())
do(T, 'POST', f'activities/attempts/{wrong}/assessment/', {'outcome': 'assessed', 'feedback': 'Divide by what was spent, not by what came in.', 'suggestion': {'id': int(found[0]), 'rejected': True, 'reason': 'It gave marks for dividing by sales.'},
    'criteria': [{'criterion_id': jc[0], 'level': 'demonstrating', 'marks': 10}, {'criterion_id': jc[1], 'level': 'further_practice', 'marks': 1}]})
given = sql(f"select c.marks from activity_assessments a join activity_assessment_criteria c on c.assessment_id = a.id where a.attempt_id = {wrong} and c.criterion_id = {jc[1]}")
ok('4', "the teacher's own mark stands and the rejection is on record", given == [['1']] and read()[2] == 'rejected', (given, read()))

# 9: a corrected mark, and what must follow it.
told = len(sql(f"select 1 from inbox_notifications where user_id = {ID['joel']}"))
st, out = tried(T, 'PUT', f'teacher/grading/submissions/{sj}/', {'score': 18, 'feedback': 'I misread your last line: you crossed out 18,000 and divided by 15,000.', 'rubric_scores': RUB(8, 8, 2), 'levels': {'c1': 'demonstrating', 'c2': 'demonstrating'}, 'reason': 'Misread the crossed-out working.'})
ok('9', 'the teacher corrects a mark with a reason', st == 200, (st, out))
hist = sql(f"select count(*) from competency_evidence where learner_id={ID['joel']} and competency_id={PERCENT} and superseded_at is not null")
ok('9', "the earlier judgement is kept, set aside, and the new one counts", int(hist[0][0]) >= 1 and level('joel', PERCENT)['level'] == 'demonstrating', hist)
ok('9', "advice that rested on the old mark is gone", not any(PERCENT == n.get('outcome_id') or 'percentage of what was spent' in text(n).lower() for n in [mine('joel')['next_action'] or {}] + mine('joel')['week']), mine('joel'))
ok('9', 'Joel is told of the change', len(sql(f"select 1 from inbox_notifications where user_id = {ID['joel']}")) == told + 1)
r = do(T, 'GET', f"teacher/learners/{ID['joel']}/intelligence/")
ok('9', "the teacher's report no longer points at an outcome he has shown", 'marked and not yet demonstrated' not in text(r), r)
finish()
