# Setting up the production server

Steps that are done on the production server itself, not on a developer's computer. Nothing here has been done yet:
Maple is not deployed.

## Marking suggestions for teachers (Claude)

Edwin chose Claude for marking suggestions on 25 December 2026, and decided the same day that its library and key are
set up on the production server. Until then teachers mark as they do now, and development can use the stand-in
(`AI_MARKING=stand-in`), which understands nothing it reads and is refused when `APP_ENV=production`.

What is already built (`api/internal/markassist`): the teacher asks for a suggestion, learners' names are taken out of
the work before it is sent, the answer is checked against the rubric, and the teacher accepts, changes or ignores each
line. No mark is recorded until the teacher records it. Only teachers can ask, and the server checks that.

Still to do, in this order:

1. **Add Anthropic's official Go library** (`github.com/anthropics/anthropic-sdk-go/v2`) to `api/go.mod`. It is about
   3 MB, plus the small libraries it needs, and comes from Go's public library site.
2. **Write the Claude provider** beside the stand-in, as the `Provider` in `api/internal/markassist`, and let
   `AI_MARKING=claude` choose it in `api/internal/config`. The server must refuse to start when it is chosen and the key
   is missing.
3. **Create the key** in the Claude Console and put it in the server's own secret store as `ANTHROPIC_API_KEY`. Never put
   it in the repository, a message or a log.
4. **Try it with made-up work first.** Compare its suggestions with marks a teacher gave: how often the level agrees, how
   far the marks are apart, and how often it passes work that should not pass. Agree the limits before looking. Leave a
   kind of suggestion off when it does not meet them; marking by hand always works.
5. **Set `AI_MARKING=claude`** and restart the server. To turn it off again, leave `AI_MARKING` empty.

What to know before step 5:

- Each suggestion is billed to the account that owns the key.
- Anthropic keeps what is sent for 30 days with the model chosen (Claude Opus 5.6).
- Learners' photographs are not sent. A teacher is told when a photo was not read.
- Learners never use AI: nothing on their pages asks for a suggestion or shows one.
