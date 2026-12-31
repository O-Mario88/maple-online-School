"""Checks F01 and F02 on real accounts: siblings, two guardians, roles, a guardian removed while signed in, and one
child's week, month, term, report card and corrected report card. Run after second.py, on the same database."""
import urllib.error
import urllib.request
from base import *
TWO, FIRST, SECOND, ENDED = 'practice_parent_two_children', 'practice_parent', 'practice_parent_second', 'practice_parent_ended'
T, MUM, HEAD, DOS = 'pilot_teacher', 'notebooks_parent', 'pilot_head', 'pilot_dos'
JOEL, BRIAN, RONALD, AMINA, CLASS = 215, 219, 76, 272, 92
PARTS = ('intelligence', 'study-support', 'monthly-report', 'term-progress')
TERM = int(sql("select id from scheduling_academicterm where institution_id = 12 and current_date between start_date and end_date order by id desc limit 1")[0][0])


def child(who, learner):
    """Every page a parent opens about one child, as one text, and the statuses."""
    answers = [tried(who, 'GET', f'parent/children/{learner}/{p}/') for p in PARTS]
    answers += [tried(who, 'GET', f'family/academics/?child=student-{learner}'), tried(who, 'GET', f'family/portal/attendance/?child={learner}')]
    return answers


def own(answer):
    """What a page says about the chosen child, without the list a parent chooses from."""
    return {k: v for k, v in answer.items() if k not in ('children', 'available_children')} if isinstance(answer, dict) else answer


def not_kept(who, path):
    """Whether the answer tells the browser to keep no copy."""
    r = urllib.request.Request(API + path)
    r.add_header('authorization', 'Bearer ' + token_for(who))
    try:
        with urllib.request.urlopen(r, timeout=30) as answer:
            return 'no-store' in (answer.headers.get('cache-control') or '')
    except urllib.error.HTTPError as e:
        return 'no-store' in (e.headers.get('cache-control') or '')


# F01: siblings, and two guardians of one child.
for learner, name, other in ((JOEL, 'Joel', 'Brian'), (BRIAN, 'Brian', 'Joel')):
    pages = child(TWO, learner)
    ok('F01', f"each page the parent of two opens for {name} is {name}'s alone", all(s == 200 for s, _ in pages) and not any(other in text(own(a)) for _, a in pages), pages)
marked = lambda who: [text(a) for s, a in child(who, RONALD)[:4]]
ok('F01', "one child's two guardians read the same record", marked(FIRST) == marked(SECOND))
for who, learner, why in ((TWO, RONALD, "another family's child"), (FIRST, JOEL, "another family's child"), (ENDED, 218, 'a child whose link has ended')):
    pages, theirs = child(who, learner), sql(f'select full_name from accounts_user where id = {learner}')[0][0]
    ok('F01', f'{why} is refused, or never named where the page falls back to their own', all(s in (403, 404) for s, _ in pages[:4]) and not any(theirs in text(a) for _, a in pages), pages)

# F01: a teacher who is also a parent. One account has one role, so she has a parent account beside her teacher's.
name = sql(f'select full_name from accounts_user where id = {BRIAN}')[0][0]
sql(f"insert into accounts_parentprofile (user_id) select 111 where not exists (select 1 from accounts_parentprofile where user_id = 111)")
sql(f"insert into parent_portal_parentstudentlink (relationship_type, consent_status, linked_at, parent_profile_id, student_profile_id) select 'mother', 'approved', now(), p.id, s.id from accounts_parentprofile p, accounts_studentprofile s where p.user_id = 111 and s.user_id = {BRIAN}")
st, out = tried(T, 'GET', f'teacher/learners/{BRIAN}/intelligence/')
ok('F01', "being a child's parent opens no teacher's page about them", st in (403, 404), (st, out))
seen = [tried(T, 'GET', p) for p in ('teacher/grading/', 'family/frame/')]
ok('F01', "her teaching pages never name her own child", name not in text(seen[0][1]), seen[0])
ok('F01', 'her family page names her own child and none she teaches', not any(n in text(seen[1][1]) for n in ('Amina', 'Joel Okot', 'Ruth', 'Sam')), seen[1])
st, out = tried(MUM, 'GET', f'teacher/learners/{AMINA}/intelligence/')
ok('F01', "a parent account opens no teacher's page, even about her own child", st in (403, 404), (st, out))

# F02: one child, three reports.
get = lambda part: do(MUM, 'GET', f'parent/children/{AMINA}/{part}/')
week, month, term = get('intelligence')['weekly_report']['achievements'], get('monthly-report'), get('term-progress')
ok('F02', 'the week, the month and the term count the same new skills', week['new_skills_mastered'] == len(month['mastered']) == term['skills_mastered'], (week, month['mastered'], term))
ok('F02', "a mark the parent reads for the term is on work the month's feedback is about", term['assignments_marked'] == len({f['work'] for f in month['feedback']}), (term, month['feedback']))

# F02: the official card, published, then corrected.
base = 'schools/12/report-cards/'
page = do(HEAD, 'GET', f'{base}?term={TERM}&class={CLASS}')
subject = page['subject'] if isinstance(page.get('subject'), int) else page['subjects'][0]['id']
do(T, 'PUT', base + 'marks/', {'term': TERM, 'class': CLASS, 'subject': subject, 'marks': [{'student': l['id'], 'mark': 72 if l['id'] == AMINA else 80} for l in page['learners']]})
for who, step in ((DOS, 'moderation'), (T, 'class_teacher'), (HEAD, 'head_teacher')):
    do(who, 'POST', base + 'signoffs/', {'term': TERM, 'class': CLASS, 'step': step})
do(HEAD, 'POST', base + 'publish/', {'term': TERM, 'class': CLASS})
card = lambda: do(HEAD, 'GET', f'{base}cards/{AMINA}/?term={TERM}&class={CLASS}')
theirs = lambda: do(MUM, 'GET', f'family/academics/?child=student-{AMINA}')['report_card']
was, link = card(), theirs()
ok('F02', "the parent's page offers the card once it is published", was['published'] and link['file'].endswith('.pdf'), link)
before = tried(MUM, 'GET', link['file'].split('/api/v1/')[1])
st, out = tried(T, 'POST', base + 'corrections/', {'term': TERM, 'class': CLASS, 'subject': subject, 'student': AMINA, 'mark': 86, 'reason': 'Page two was not added up.'})
ok('F02', 'a teacher cannot change a card that is out', st == 403, (st, out))
do(HEAD, 'POST', base + 'corrections/', {'term': TERM, 'class': CLASS, 'subject': subject, 'student': AMINA, 'mark': 86, 'reason': 'Page two was not added up.'})
new, after = card(), tried(MUM, 'GET', link['file'].split('/api/v1/')[1])
ok('F02', 'the corrected card is a new edition with a new ID', (new['edition'], new['average'], was['average']) == (2, 86, 72) and new['verification'] != was['verification'], (was, new))
ok('F02', 'the parent downloads the corrected card at the same address, and it says so', before[0] == after[0] == 200 and 'edition 2' in str(after[1]) and new['verification'] in str(after[1]) and was['verification'] in str(before[1]), str(after[1])[:300])
old, fresh = (request('GET', f"verify/report-cards/{c['verification']}/")[1] for c in (was, new))
ok('F02', 'checking the old card says it was replaced, and the new one is in force', old['valid'] and old.get('replaced') and old['average'] == 72 and fresh['valid'] and not fresh.get('replaced') and fresh['average'] == 86, (old, fresh))
ok('F02', "her progress pages don't move because a card was corrected", (get('monthly-report'), get('term-progress')) == (month, term))

# F01 again: her mother's link ends while she is signed in, with the card's address in hand.
sql(f"update parent_portal_parentstudentlink l set consent_status = 'revoked' from accounts_studentprofile s where s.id = l.student_profile_id and s.user_id = {AMINA}")
pages = child(MUM, AMINA)
ok('F01', 'once a guardian is removed, the next page they open is refused', all(s in (403, 404) for s, _ in pages[:4]) and not any('Amina' in text(a) for _, a in pages), pages)
st, out = tried(MUM, 'GET', link['file'].split('/api/v1/')[1])
ok('F01', "and so is the card they had the address of", st in (403, 404), st)
ok('F01', 'a browser or a shared phone is told to keep no copy of a page about a child', all(not_kept(MUM, p) for p in (f'parent/children/{AMINA}/term-progress/', 'family/home/', 'family/academics/')))
ok('F02', 'a learner with no guardian left goes on learning', tried('notebooks_amina', 'GET', 'learner/progress/')[0] == 200 and tried('notebooks_amina', 'GET', 'learner/subjects/')[0] == 200)
finish()
