# Learner video and sound: what plays, where, and what was proved

1 January 2027, local test database with made-up people. The brief has two parts. **Part one, stopping playback on
exit, is built and tested.** Part two, one Video Lessons page with three tabs, is drawn and waits for the owner's yes;
nothing in the menus has changed.

## Everything that plays or records

| What | Where a person meets it | Real file? | Stops on exit |
|---|---|---|---|
| A class lesson's recording | `/learn/lesson?id=`, from Videos and from the course | yes | yes |
| A lesson in a teacher's own course | `/learn/lesson`, from the course | yes | yes |
| The teacher's recorded feedback | an assignment's feedback page | yes | yes |
| The teacher's voice feedback | the same page; the parent's Academics | yes | yes |
| A learner's recorded answer (Viva) | the learner's assignment page | yes | yes, and a recording being made pauses |
| The same answer, heard by the teacher | the phone apps, and a browser as narrow as a phone: Maple's own file page, one play button, stopped when the file or the page is left. A wider browser: the file itself in its own tab | yes | on a wide browser, not Maple's player |
| Voice notes in Q&A | Q&A with learners | yes | yes, and a recording being made pauses |
| A lesson without a recording | the lesson page | no: it opens the teacher's link outside Maple | not Maple's player |
| Shorts | `/learn/shorts` | **no: Maple stores no playable file for a short** | nothing plays |
| Exam walkthrough, squad voice note, sample video | the sample pages | no: a timer moves the bar | the timer stops |

Every real player uses `mobile/src/lib/media`: `playback.ts` and `use-sound.ts` (one thing plays at a time, and only on
the page in front), `leaving.ts` (the page is being left or hidden), `places.ts` (where the learner stopped).

## Where the pages are today, and where the drawing puts them

| Today | Drawn, waiting for approval |
|---|---|
| `/learn/lessons` Video Lessons | the same page, first tab |
| `/learn/shorts`, its own item under More | second tab; the old link still opens it |
| Live Classes › Recordings | third tab, Recorded Live Lessons, every week, newest first |
| Watch Recording on a class that has ended | stays, straight to the recording |
| `/shorts` (public) and `/teach/shorts` | untouched |

## Playback traces

Files in `traces/`, made in Chrome against the real server. `now` and `later` are every video on the page just after
leaving and a few seconds later.

| Left by | Result | File |
|---|---|---|
| Back to Course; the browser's Back | paused before the page changed; reopened at the same second, paused | `web-1` |
| The menu; coming back | paused at 11.3 s and still paused later; 0:11 shown on return | `web-3` |
| A link opened from outside, then Back to Course | paused; the course opened on the lesson's own row | `web-3` |
| The tab hidden and shown again | paused; stayed paused | `web-3` |
| The save fails | the place was kept and sent again with how long it had waited | `web-3` |
| Left while the file was still loading | never started afterwards | `web-4` |
| Left right after moving to 0:40 | paused at 40.1 s | `web-4` |
| Moved back on purpose | the earlier place was kept | `web-5` |

`web-1` stopped after its second exit because the script looked for a menu item by the wrong name; the menu exit was
done again in `web-3`. That error line is the only thing left out of the files.

**Two devices, one learner.** A phone opened the lesson where the laptop had stopped. A place written down without a
connection and sent later did not replace a newer one. On the way this showed a fault: the last seconds were lost when
a tab was reloaded or closed (20 kept of 24). The save is now asked to outlive the page: reload kept 24 of 24, leaving
for another address 24 of 24, and closing the tab at 34.3 s kept 34.

**iPhone (simulator) and Android (emulator), each tried itself.** A lesson was left in every way the phone has. It
stopped at once and came back to the same place, paused. Results in
`../academic-acceptance-2026-12-25/phones.md`.

## Tests

Written first, and seen to fail, in `mobile/src`: `lib/media/places`, `playback`, `use-sound` and `voice-format`,
`features/learner/lesson/leaving-a-lesson` and `place-outlives-page`, `features/network/qa/voice-note`. On the server:
`videolessons/watching_integration_test.go` and `teachercourses/learner_integration_test.go`.

## Found, not fixed

- **The captions button does nothing on a real recording.** It lights and dims, but Maple stores no captions. Where a
  lesson has a transcript it has its own tab. The button should go, or wait for captions, when the three tabs are built.
- **A file that cannot be played** shows a message on the web; on Android the video's box stayed empty.
- A finished lesson has no button on the course page; only the current lesson has one.
- Live Classes says "Recordings this week" over recordings from several weeks.

## Not proved, or not possible yet

- **A phone in the hand, and a signed app.** Both phones were simulated.
- **Full screen and picture-in-picture:** no Maple page offers them.
- **Shorts to flashcards to the full subject:** a short cannot play, because nothing stores its file.
- **Not run on any platform:** an ended class to its recording to continuing from Videos; a library video and back;
  access taken away while a video plays.
- **A voice recorded in a browser that can only record WebM** (Firefox) is silent on an iPhone, which now says so.
