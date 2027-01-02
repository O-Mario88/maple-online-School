# Live classes on Microsoft Teams

Edwin's choice (15 Dec 2026): keep the approved Host design (option A) and run live classes on Microsoft Teams. This
plan says what Teams can do for Maple, what Maple builds, and what Maple needs from Edwin's Microsoft account.

## What Teams gives a live class

Inside a Teams meeting the class already has video, screen sharing, chat, raised hands, reactions, polls (Forms),
breakout rooms, the Whiteboard, recording and transcripts. Maple doesn't rebuild those. It does three things around
them, through Microsoft Graph with an app registered in Maple's Microsoft 365 tenant:

1. **Make the meeting.** Each live session gets its own Teams meeting, made by Maple when the teacher schedules it.
   `POST /users/{organizer}/onlineMeetings` with the session's subject, start and end. The join link and the meeting id
   are stored on the session (`meeting_link`, `provider = microsoft_teams`, `provider_event_id`). The teacher is a
   presenter; learners join from Maple's Join button.
2. **Bring the register back.** When the meeting ends, Teams keeps an attendance report
   (`GET /users/{organizer}/onlineMeetings/{id}/attendanceReports`). Maple matches its people to the class's learners
   by email and fills the lesson's register (`lessons_lessonattendance`), with minutes attended.
3. **Keep the replay.** Recordings and transcripts (`.../recordings`, `.../transcripts`) become the session's replay
   for learners who missed it (the missed-session recovery page already uses `replay_url`). These APIs are metered.

Later, if Edwin wants the video inside Maple's own Host console and learner classroom rather than in the Teams app,
Azure Communication Services can join a Teams meeting from a custom web or phone client (Teams interoperability). That
costs per participant minute and needs an Azure resource, so it is a separate decision (TM5).

## What Maple needs from Edwin

These are steps only the account owner can take. Maple never stores a password; the secrets go in the API's
environment, never in the repository.

- A Microsoft 365 tenant for Maple. Schools and non-profits can apply for Microsoft 365 Education A1 at no cost.
- An app registration in Microsoft Entra with the application permissions `OnlineMeetings.ReadWrite.All`,
  `OnlineMeetingArtifact.Read.All` (attendance) and `OnlineMeetingRecording.Read.All` (recordings), and admin
  consent. Its tenant id, client id and a client secret go in
  `MS_TENANT_ID`, `MS_CLIENT_ID`, `MS_CLIENT_SECRET`.
- An organizer account that owns the meetings (for example a `live@` address on Maple's domain), in
  `MS_TEAMS_ORGANIZER`, and a Teams application access policy that lets the app make meetings for it
  (`New-CsApplicationAccessPolicy` and `Grant-CsApplicationAccessPolicy` in Teams PowerShell).
- A meeting policy that lets guests join and lets learners skip the lobby, or a choice to keep the lobby so the teacher
  admits them.

Until these exist, everything below that talks to Microsoft stays off and the app says so; pasted Teams links work now.

## Build order

- **TM1, pasted Teams links (no account needed).** A teacher can paste a Teams meeting link
  (`https://teams.microsoft.com/...` or `https://teams.live.com/...`) when scheduling, as with Meet and Zoom. Provider
  `microsoft_teams`.
- **TM2, Maple makes the meeting.** Built 15 Dec 2026: `internal/msteams` signs in with client credentials and makes
  the meeting; `POST /api/v1/live-sessions/live-session/{id}/teams-meeting/` (the class's teacher or the school's
  leaders) makes it for a session and stores its link, `microsoft_teams` and the meeting id. Off (503, "paste a Teams
  link") until all four `MS_` settings are set; the server refuses to start with only some of them. Tested against a
  stand-in Microsoft server. Still to do: a button for it. The approved designs have none, so where it goes needs
  Edwin's approval.
- **TM3, the register from Teams.** Built 15 Dec 2026: every five minutes the API reads the attendance reports of
  Teams classes that ended at least ten minutes ago (`attendance_synced_at` marks each class done). The class's active
  learners whose Maple email is in the report are marked present with their minutes. A mark the teacher already made
  stays, and learners Teams didn't see are left for the teacher. A class without a report is asked again for a day.
  The Host console's tiles show who attended. Off until Teams is connected; tested against a stand-in Microsoft
  server. Learners must join with the email they use on Maple for the match to work.
- **TM4, recordings in the video library.** Built 15 Dec 2026, Edwin's choice: every live class is recorded and kept
  under Recorded Lessons. Meetings Maple makes record automatically (`recordAutomatically`). Every five minutes, for
  Teams classes that ended at least fifteen minutes before, the API downloads each finished recording from Graph into
  `MEDIA_DIR/live-recordings` (8 GB cap each), saves it as the lesson's recording (`lessons_lessonrecording`, so it
  appears under Recorded Lessons and plays on the lesson page), and marks the session's `recording_synced_at` and
  `artifact_sync_status`. It keeps looking for two days. The video streams from
  `/api/v1/live-sessions/recordings/{random}.mp4` with seeking. Its unguessable name is its key, the same way a Teams
  or Zoom recording link works. Needs the app permission `OnlineMeetingRecording.Read.All`. Tested against a stand-in
  Microsoft server.
- **A teacher chooses a saved recording, or uploads one.** Built 2 Jan 2027, in place of typing a web address (Edwin).
  The attendance page's box lists the films kept on Maple from the teacher's own classes in that school. A teacher can
  also send a video from their device: MP4 or MOV in H.264, at most 4 GB, in one go (one that breaks off is sent
  again). It is kept in `MEDIA_DIR/live-recordings` with the ones from Teams, and its length is read from the film
  (`internal/recordingfile`). A film sent for a class counts towards completing its lesson. Another class's film chosen
  from the list plays there, but doesn't say that class was held. Recordings added earlier by their address still play.
- **The recording completes the lesson.** Built 21 Dec 2026, Edwin's rule: once a lesson's recordings run 30 minutes
  or more it is completed, by itself; under 30 minutes, or with none, it isn't. Nobody marks a lesson completed, and
  once its time has come its teacher can't move, shorten or cancel it (a school leader who doesn't teach the class
  can). End Class only closes the room. Only lengths Maple measured count, which today means Teams recordings; a Google
  Meet or Zoom lesson has no recording Maple can fetch, so it stays held. `internal/lessoncompletion` holds the rule.
- **Where Maple offers it.** Built 15 Dec 2026, Edwin's placement: a class's teacher gets **Make Teams meeting** on
  the teacher home's next class and on each upcoming session of the Live classes page (shown until the session is on
  Teams; until Maple is connected, the toast says to paste a Teams link). The learner home shows **Live Lessons for
  You**: up to three of Maple's open live classes in the coming week the learner hasn't registered for, each with
  Register (adds it to their calendar and reminders). Attendance totals by day, week and month
  (`live-session/attendance-summary/`, with the range split by class, level, subject and teacher) show as **Live Class
  Attendance**: a teacher's own classes on the Live classes page, and the school's, by class, level, subject or
  teacher, at the bottom of the school admin's Attendance & QR Access page.
- **TM5, video inside Maple (decision).** Azure Communication Services in the Host console and the learner classroom.

## Host console with Teams

The design's camera area opens the Teams meeting. Chat, comprehension and breakout rooms keep their "available once
live classes are connected" note until TM5, because they run inside Teams. The pulse quiz no longer depends on Teams: it
asks the class through Maple (`docs/learning-framework.md`, "Questions in a live class"), and its card keeps the same
note in real builds until Edwin approves the new controls. Once TM3 runs, the learner tiles mark who is in the meeting
from the register.
