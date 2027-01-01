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
| A recording of a live class | Videos › Recorded Live Lessons, and Watch Recording on the class; both open the lesson's page | yes | yes |
| Shorts | Videos › Shorts | where one has been stored: a Short can now have its video, but no page uploads one yet | yes |
| Exam walkthrough, squad voice note, sample video | the sample pages | no: a timer moves the bar | the timer stops |

Every real player uses `mobile/src/lib/media`: `playback.ts` and `use-sound.ts` (one thing plays at a time, and only on
the page in front), `leaving.ts` (the page is being left or hidden), `places.ts` (where the learner stopped).

## Where the pages were, and where they are now

Approved by Edwin and built on 1 January 2027.

| Before | Now |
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

Closing or leaving the page in the first fifteen seconds still lost them. A browser asks the API's leave before its first
save, and a page being closed can't wait for the answer. The first place is now kept two seconds after a video starts:
left at 45.9 s kept 45, left at 50.9 s kept 50. The test browser answers that question itself when it intercepts
traffic, so this was measured with nothing intercepted.

**iPhone (simulator) and Android (emulator), each tried itself.** A lesson was left in every way the phone has. It
stopped at once and came back to the same place, paused. Results in
`../academic-acceptance-2026-12-25/phones.md`.

**The three tabs, with real files and the real API.** On the web at 1440, 1024, 390 and 320 wide, on the iPhone and on
Android:

| Tried | Result | On |
|---|---|---|
| Each tab, its old link, and a wrong tab in the address | the right tab, one page lit in the menu, nothing wider than the screen | web; the tabs and old links on the iPhone; the tabs on Android |
| Play on a Short; Close | the very Short played; the video was gone once closed | web, iPhone, Android |
| Save to flashcards, open the page again, Full subject, Back | the Short stayed saved; the learner's own subject page opened; Back returned to Shorts | web |
| A link opened while a Short was playing | first try: the box stayed over the next page. Fixed: it closes | iPhone |
| A Short with no video | says so, and nothing plays | web, iPhone |
| Recorded Live Lessons, a recording, Back | the list said Resume at the second reached | web |
| The same learner on a second device | Android offered the place left on the web, 0:14, and the lesson opened there | web to Android |
| Search, another tab, and back | the search was kept; Clear filters emptied it | web |
| The internet goes while a lesson plays, and comes back | the video went on; two saves failed, the next one kept the right second (144) | web |
| A teacher takes the recording down while the learner watches | the part already loaded played on and no place was saved (404); opened again, the lesson has no video, and the list says Not available | web |
| The list fails to load | the three tabs stay, with Try again | web |
| A learner without a plan | no video's address is sent to them, and Play asks for a plan | web |
| A class that has ended, Watch Recording, then Videos | the class's own recording opened and played; Videos offered it once, under Continue Watching | web |
| A parent; a teacher | the parent keeps Live Classes' Recordings; neither is given the learner's list (403) | web |

At phone width the first try had each recording's picture, words and button on top of each other, and no play mark at any
width. Both are fixed.

## Tests

Written first, and seen to fail, in `mobile/src`: `lib/media/places`, `playback`, `use-sound` and `voice-format`,
`features/learner/lesson/leaving-a-lesson`, `place-outlives-page` and
`first-place-kept`, `features/learner/lessons/recorded-lessons` and `shorts-tab`, `features/network/qa/voice-note`. On the server:
`videolessons/watching_integration_test.go`, `videolessons/recordings_integration_test.go` and `teachercourses/learner_integration_test.go`.

## Found, not fixed

- **The captions button does nothing on a real recording.** It lights and dims, but Maple stores no captions. Where a
  lesson has a transcript it has its own tab. A Short's player leaves the button out.
- **A file that cannot be played** shows a message on the web; on Android the video's box stayed empty.
- A finished lesson has no button on the course page; only the current lesson has one.
- Live Classes says "Recordings this week" over recordings from several weeks. Only a parent sees it now.
- **A Short is not linked to a full lesson** anywhere in Maple's records, so Full subject opens the learner's page of its
  subject.
- A class with its own outside replay link still gives that link to any learner in the class, whatever their plan.

## Not proved, or not possible yet

- **A phone in the hand, and a signed app.** Both phones were simulated.
- **Full screen and picture-in-picture:** no Maple page offers them.
- **Uploading a Short's video:** no page does it, so today's Shorts have none until one is drawn and approved.
- **A Library video plays in a tab of its own, outside Maple,** and Back to Library works. Maple can't see that tab, so it
  keeps no place in the video. Playing it inside Maple needs a page Edwin has not seen yet.
- **A voice recorded in a browser that can only record WebM** (Firefox) is silent on an iPhone, which now says so.
