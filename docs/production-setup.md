# Setting up the production server

Steps that are done on the production server itself, not on a developer's computer. Nothing here has been done yet:
Maple is not deployed.

## Settings the servers are started with

- **`REQUIRE_EMAIL_VERIFICATION=true`** on the Go API. With `APP_ENV=production` the API doesn't start without it: an
  account must be confirmed from its email before it can sign in. It needs the mail server's settings (`SMTP_HOST`,
  `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `MAIL_FROM`), or nobody can confirm.
- **`EXPO_PUBLIC_API_URL`**, the API's public address, twice: when the web app is built (`npx expo export -p web`), and
  again in the environment of the web server that serves the build. The server draws some pages itself. Without the
  address it asks `localhost:8080` for their pictures, and they show broken (the consent page's heading picture did).

## Marking suggestions for teachers (Claude)

Edwin chose Claude for marking suggestions on 25 December 2026, and on 31 December asked to be able to try it on his own
computer first. With `AI_MARKING` empty teachers mark as they do now. Development can also use the stand-in
(`AI_MARKING=stand-in`), which understands nothing it reads and is refused when `APP_ENV=production`.

What is already built (`api/internal/markassist`): the teacher asks for a suggestion, learners' names are taken out of
the work before it is sent, the answer is checked against the rubric, and the teacher accepts, changes or ignores each
line. No mark is recorded until the teacher records it. Only teachers can ask, and the server checks that. Claude itself is
connected with Anthropic's official Go library (`claude.go`), and the server refuses to start with `AI_MARKING=claude`
when it has nothing to sign in with. It has been tested against a pretend service only, never yet against Claude.

To try it on your own computer, with made-up work only:

1. Sign in with Anthropic's `ant` tool (`ant auth login`), or set `ANTHROPIC_API_KEY`, in the terminal the API starts
   from. It needs a Claude Console account with some credit, which is separate from claude.ai.
2. Start the API with `AI_MARKING=claude`, open a piece of made-up work as its teacher and ask for a suggestion.

Still to do before production, in this order:

1. **Create the key** in the Claude Console and put it in the server's own secret store as `ANTHROPIC_API_KEY`. Never put
   it in the repository, a message or a log.
2. **Try it with made-up work first.** Compare its suggestions with marks a teacher gave: how often the level agrees, how
   far the marks are apart, and how often it passes work that should not pass. Agree the limits before looking. Leave a
   kind of suggestion off when it does not meet them; marking by hand always works.
3. **Set `AI_MARKING=claude`** and restart the server. To turn it off again, leave `AI_MARKING` empty.

What to know before step 3:

- Each suggestion is billed to the account that owns the key.
- Anthropic keeps what is sent for 30 days with the model chosen (Claude Opus 5.6).
- If Claude's own safety check turns a request away, Anthropic tries it on another of its models within the same call. The
  record beside a suggestion still names the model that was asked; the server's log says when another one answered.
- Learners' photographs are not sent. A teacher is told when a photo was not read.
- Learners never use AI: nothing on their pages asks for a suggestion or shows one.
