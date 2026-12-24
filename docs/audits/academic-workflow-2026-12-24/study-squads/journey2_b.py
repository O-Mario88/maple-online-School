"""Second journey: the four members work on the event budget project. Ronald = Amina, Sharon = Joel, Timothy = Ruth, Vivian = Sam (never takes part)."""
from call import call
import json, threading
J = json.load(open('journey2.json')); A = J['activity']; K = J['key']; M = J['milestone']
R, SH, T, V = 'learner_s1', 'sharon.tumusiime.practice@design.maple.test', 'timothy.wasswa.practice@design.maple.test', 'vivian.zawedde.practice@design.maple.test'
base = 'learner/subjects/%s/projects/%d/' % (K, A)
def show(tag, st, body, n=260): print(tag, st, (json.dumps(body)[:n] if st >= 400 else 'ok'))
# 1. what a member is given
st, p = call(R, 'GET', base)
act = p['activity']
print('member payload: teacher_notes' , 'teacher_notes' in json.dumps(act), '| KEY text', 'KEY:' in json.dumps(p), '| members named', [m['name'] for m in p['team']['members']])
print('activity keys', sorted(act.keys()))
# 2. own prediction first? is there any private first answer before the team's shared work
print('attempt before work', json.dumps(p.get('attempt'))[:400])
# 3. journal: the discussion
for who, text in [(R, 'I think B is always cheaper because 750 is close to 500 and there is no set-up fee.'),
                  (SH, 'At 60 cards A = 20,000 + 60 x 500 = 50,000 and B = 60 x 750 = 45,000. So B.'),
                  (T, 'Counterexample: at 120 cards A = 80,000 and B = 90,000. The fixed fee is spread over more cards. They are equal at 80 cards (60,000).'),
                  (R, 'I checked 80: 20,000 + 40,000 = 60,000 and 80 x 750 = 60,000. I was wrong about always.')]:
    st, b = call(who, 'POST', base + 'journal/', {'text': text}); show('journal', st, b)
# 4. two devices at once on the shared milestone
out = {}
def save(who, text): out[who] = call(who, 'PUT', base + 'milestones/%d/' % M, {'text': text})
ths = [threading.Thread(target=save, args=(R, 'RONALD VERSION: at 60 A 50,000 B 45,000; at 120 A 80,000 B 90,000.')),
       threading.Thread(target=save, args=(SH, 'SHARON VERSION: at 60 B is cheaper; at 120 A is cheaper; equal at 80.'))]
[t.start() for t in ths]; [t.join() for t in ths]
print('two saves at once', {k[:8]: v[0] for k, v in out.items()})
st, p = call(T, 'GET', base)
w = p['team']['work']
print('stored milestone work', json.dumps(w)[:400])
# stale save: Timothy saves over it without having seen the other's text; is there a version to send?
st, b = call(T, 'PUT', base + 'milestones/%d/' % M, {'text': 'At 60 cards: A 50,000, B 45,000. At 120 cards: A 80,000, B 90,000. Equal at 80 cards (60,000). Assumes no delivery charge.'})
show('third save over the others', st, b)
st, b = call(T, 'POST', base + 'milestones/%d/submit/' % M, {'text': 'At 60 cards: A 50,000, B 45,000. At 120 cards: A 80,000, B 90,000. Equal at 80 cards (60,000). Assumes no delivery charge.'}); show('milestone submit', st, b)
st, b = call(SH, 'POST', base + 'milestones/%d/submit/' % M, {'text': 'again'}); show('second submit of the same milestone', st, b)
# 5. contributions and self view: three members; Vivian writes nothing
C = J['criteria']
for who, text in [(R, 'I checked the unit calculations and corrected my first idea after the 120 card case.'),
                  (SH, 'I worked out the 60 card totals.'),
                  (T, 'I found the counterexample at 120 cards and the equal point at 80.')]:
    st, b = call(who, 'PUT', base + 'contribution/', {'contribution': text, 'self_assessment': {str(c): 'developing' for c in C}}); show('contribution', st, b)
st, b = call(R, 'PUT', base + 'reflection/', {'text': 'Before the discussion I believed the lower unit price always wins. The 120 card case changed my mind.'}); show('reflection', st, b)
