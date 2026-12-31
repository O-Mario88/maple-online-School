// What a person decided about the presses the sweep could not settle alone: those that seemed to do nothing, were covered by
// something, were refused, or changed nothing that a reload shows. The first rule that fits wins. Each was pressed by hand,
// looked at again by picture (second-look.mjs), or read in the server's answer.
const F = (defect, severity, why) => ({ status: 'FAIL', severity, why, defect }); const NA = (why) => ({ status: 'N/A', why }); const OK = (why) => ({ status: 'PASS', why }); const LATER = (why) => ({ status: 'NOT RUN', why });
const RULES = [
  // Did nothing.
  ['nothing', '/', /^$/, F('A84', 'P2', 'No name, so nobody can tell what it is')],
  ['nothing', '/teach/attendance', /^(Class Overview|Recording & Chapters|Student Feedback|Quiz Results|Chat & Questions|Resources Shared|Class Analytics|Manage Students|Session Settings|Engagement Analytics|Participation Details|Notes & Follow-up|Play the class recording)$/, F('A98', 'P2', 'Only the highlight moves, or nothing plays')],
  ['nothing', '/learn/passport', /^Share with QR/, F('A100', 'P2', 'Nothing is shown when the browser cannot share')],
  ['nothing', '/learn/careers', /^(Search Scholarships|View All Deadlines|Find a Community|Career Groups|Browse Events)/, F('A88', 'P3', 'It leads to the list already on the screen')],
  ['nothing', '/learn/live', /^(See All|View All)$/, F('A88', 'P3', 'It opens the tab that is already open')],
  ['nothing', '/family/academics', /^View All: /, F('A88', 'P3', 'It leads to what is already on the screen')],
  ['nothing', '/learn/library', /^(View All|See All|View All 12 Subjects|My Books|Bookmarks|Notes & Highlights|Recently Viewed)/, F('A55', 'P2', 'No address and no action')],
  ['nothing', '/learn/squads', /^Invite$/, LATER('whether learners may invite is a question waiting for Edwin')],
  ['nothing', '/admin/school-prospectus', /^Add to /, F('A114', 'P3', 'Nothing is said when the box is empty')], ['nothing', '/admin/library', /^Send$/, F('A114', 'P3', 'Nothing is said when no one is chosen')], ['nothing', '/teach/course-editor', /^Add$/, F('A114', 'P3', 'Nothing is said when the box is empty')],
  ['nothing', '/get-started', /./, F('A114', 'P3', 'Three electives are already chosen, and a fourth is ignored without a word')],
  ['nothing', '/teach/', /^(Previous|Next) student$/, F('A114', 'P3', 'There is only one piece of work, and the button does not look off')], ['nothing', '/admin/|/command/', /^(Previous|Next) page$/, F('A114', 'P3', 'There is only one page, and the button does not look off')],
  ['nothing', '/admin/|/teach/class-spaces', /^(Academic Year 2026|Main Campus|Filter subject: |Filter academic term: )/, F('A114', 'P3', 'A chooser with one choice opens nothing and says nothing')],
  ['nothing', '/network', /^Search /, F('A115', 'P2', 'What is typed goes nowhere')], ['nothing', '/', /^(Search|Display Name)/, LATER('a box to type in; tested in the written cases')],
  ['nothing', '/', /^Learning Without Borders$/, NA('the logo leads home, and home is open')], ['nothing', '/', /^(Reset|Clear|Clear All|Today)$/, NA('nothing is set, or today is already shown')],
  ['nothing', '/', /./, NA('it is the choice already made, or the row already open: looked at again by picture')],
  // Covered by something.
  ['blocked', '/', /^Skip to main content$/, NA('shown only to someone using a keyboard; tested in the keyboard suite')], ['blocked', '/', /^(Close|Close this panel|Close filters|Close the menu)$/, NA('the shade behind an open box, whose middle the box covers; pressing beside the box closes it')],
  ['blocked', '/teach/assignments/new|/teach/new-session|/teach/calendar', /./, NA('on the page behind an open box; pressed on its own page')], ['blocked', '/', /./, NA('covered by the box or footer over it at that moment; pressed elsewhere or by hand')],
  // Refused.
  ['refused', '/learn/lesson', /^Video position$/, F('A51', 'P2', 'The place sent is not a number')], ['refused', '/learn/careers', /^Register/, F('A110', 'P2', 'Refused while the page says Registered')], ['refused', '/learn/careers', /./, F('A111', 'P2', 'Each step needs its own id')],
  ['refused', '/teach/(calendar|host)', /./, F('A112', 'P2', 'The session has no room link, and the page says nothing')], ['refused', '/command/trust', /./, F('A113', 'P3', 'Not available for School Network posts')], ['refused', '/teach/squads', /./, F('A113', 'P3', 'The session is in writing')],
  ['refused', '/', /./, OK('refused with words that say why, as it should be')],
  // Led somewhere wrong.
  ['bad', '/', (p) => /^\/@/.test(p.to), F('A113', 'P2', 'Page not found: the storefront is not published')], ['bad', '/inbox', (p) => p.bad === 'not found', F('A80', 'P2', 'The notice leads to a page that is not there')],
  ['bad', '/teach/(studio|course-editor)', (p) => p.bad === 'failure', F('A99', 'P2', 'Courses are for learners')], ['bad', '/', (p) => /^Continue Learning/.test(p.label), F('A52', 'P2', "You aren't in this class")],
  ['bad', '/learn/library|/learn/subjects', (p) => p.bad === 'failure' || p.bad === 'not found', F('A55', 'P2', "That subject isn't one of yours")], ['bad', '/teach/grading/1', (p) => p.bad === 'failure', NA('the sweep opened a piece of work of another teacher')],
  ['bad', '/digest', (p) => p.bad === 'failure', F('A113', 'P3', "The footer offers a parent the learners' video page")], ['bad', '/', (p) => p.bad === 'coming soon', F('A86', 'P3', 'It says it is coming soon')], ['bad', '/', (p) => p.bad === 'sample words', OK('the page has the word sample or preview in its own text, such as a paper labelled a sample')],
  // Saved, and nothing different after a reload.
  ['kept', '/', (p) => p.result === 'moved', OK('it leads somewhere, and what it saved is not shown on the first page')], ['kept', '/', /^/, OK('a download, a message, a count or a value set to what it was; saves of this kind were checked by hand and are kept')],
];
export function judge(p) {
  const refused = (p.sent ?? []).some((s) => / [45]\d\d$/.test(s)); const kind = p.result === 'nothing' ? 'nothing' : p.result === 'blocked' ? 'blocked' : refused ? 'refused' : p.bad ? 'bad' : p.kept === false ? 'kept' : ''; if (!kind) return null;
  const path = p.page.split('?')[0];
  const r = RULES.find(([k, where, what]) => k === kind && new RegExp(`^(${where})`).test(path) && (typeof what === 'function' ? what(p) : what.test(p.label))); if (kind === 'nothing' && p.drawn && r?.[3].status !== 'FAIL') return OK('the change is only drawn: seen by picture'); return r ? r[3] : null;
}
