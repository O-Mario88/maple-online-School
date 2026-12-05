# The library reader (December 2026)

The reader at `/learn/library/[id]` opens a book Maple holds (a PDF uploaded to the library) inside the app. Edwin
asked on 2026-12-05 for it to follow his reference: a panel of contents on the left, a toolbar over the pages and a
rail of reading tools on the right. These choices are fixed:

- Continuous vertical scrolling is the default reading mode, never a two-page spread.
- With the panels put away, the pages take 85–95% of the screen's width.
- Print and Download are gone. Save Offline replaces them, and Share only ever shares a Maple link.

## What a learner gets

| Feature | How it works | Where |
| --- | --- | --- |
| One column of pages that scrolls | pdf.js draws only the pages near the screen; far ones let go of their canvas. A page is 92% of the column wide at 100% zoom. | `PdfScroll.tsx`, `pdf-canvas.ts` |
| Contents, bookmarks, notes | The left panel holds the book, then tabs: Contents (search, and the book's units, each opening to its chapters; the unit being read opens by itself), Bookmarks and Notes. | `ReaderSide.tsx` |
| Related Resources | Other items in the book's subject (video lessons, notes, worksheets) and Past Paper Questions. | `ReaderSide.tsx`, `live-book.ts` |
| Toolbar | Back to the library, the title, previous / page X of N / next, zoom, Appearance, Full-width reading, Mark as Completed. | `LiveReader.tsx` |
| Collapsible panels | Hide contents (toolbar) and Hide tools (rail). | `LiveReader.tsx` |
| Full-width reading | Hides both panels and the app's own bars; Escape or the same button brings them back. | `LiveReader.tsx` |
| Highlights | Selecting words shows a menu: three colours, Note, Define (one word) and Read. A highlight is kept by Maple as boxes measured in fractions of the page, so it draws at any zoom. | `PdfScroll.tsx`, `lib/library/notes.ts` |
| Notes | Note starts a note on that page, quoting the words. | `LiveNotes.tsx` |
| Search in the book | Lists each page with the words, how often, and the words in context; hits are marked on the pages. | `reader-view.ts` (`searchPages`), `ReaderTools.tsx` |
| Text size and appearance | Zoom from 60% to 240%, and Light, Sepia or Night pages. | `ReaderTools.tsx`, `pdf-book.ts` |
| Read aloud | The browser's own speech reads from the page being read, scrolling along. It shows only where the device can speak (not in Android's web view). | `PdfScroll.tsx` |
| Dictionary | An English dictionary from Wiktionary's data, through the free Dictionary API (dictionaryapi.dev). Only the looked-up word is sent. | `ReaderTools.tsx` |
| Your place, on every device | The page is recorded with Maple after the learner stays on it; another device opens there. This device also keeps where on the page they were. | `useLiveReading.tsx`, `reading-spot.ts` |
| Save Offline | Shown while `OFFLINE_LEARNING` is on. It explains the rules (Premium only, seven days, renewed by hand) and that saving happens in the Maple app. | `ReaderTools.tsx`, [offline-learning.md](offline-learning.md) |
| Share | Shares the book's Maple link only. | `ReaderTools.tsx` |

On a phone the same reader has a navy header (back, title, page, search), the pages, and bottom tools: Contents,
Notes, Bookmark, Text and More (the other tools, Full Screen and Mark as Completed).

## Left out, and why

- **AI Explain** from the reference: students never use AI.
- **Translate**: held until a provider is chosen and checked against the no-AI rule.
- **Saving a book on the phone**: the licences exist (offline step 1), but the encrypted copy and its reader come
  with step 2, on a development build. Until then the web reader explains, and the phone apps don't show Save
  Offline.
- **Selecting words on the phones**: the phone apps draw the same pages in a web view, so selection works where the
  web view allows it. Speech is hidden where the web view has none (Android).

## Design builds

The design builds (sample data, with or without the Go API) open their sample shelf's books in this same reader;
the older sample reader is gone. `features/learner/reader/sample-api.ts` answers the reader's library addresses for a
sample book id, in the API's own shapes, before a request leaves the app; every other address, and every real book on
the design database, goes to the API as usual. A deployment build never calls it (`mockData()` is null there).

- **The book** (`sample-book.ts`): the sample's title, subject, level, uploader and about, and for a book to read its
  pages as a PDF made in the app (`lib/pdf/text-pdf.ts`, Helvetica, no pictures): a title page, then each chapter's
  written pages, or its title and summary where the sample has none. The PDF's outline is the book's units and
  chapters without their numbers (the reader numbers them), so Contents lists them. A sample video or audiobook has
  no pages and nothing to open.
- **The learner's place** starts at the chapter holding the sample learner's page, with how much of the book they read.
- **Related Resources** are the other sample books in its subject.
- **Notes, bookmarks, highlights and the place kept** last until the page is reloaded, then the sample starts afresh.

## Checks

- Unit tests: `reader-view.test.ts` (reading line, search, contents tree, selection boxes, dictionary, share link,
  speech), `useLiveReading.render.test.tsx`, `LiveNotes.render.test.tsx`, `live-book.test.ts`; for design builds,
  `sample-book.test.ts`, `sample-api.test.ts` and `lib/pdf/text-pdf.test.ts`.
- On the real build: `e2e/real/reader.spec.ts` uploads a small textbook (`e2e/real/book-pdf.ts`) and checks scrolling,
  contents, search, a saved highlight, the 85–95% width, full-width reading, the place kept on reopening, and the
  phone layout. It deletes the book afterwards.

One thing the real-build check found: the app's click-area layer (`global.css`, `button::after`) sizes itself from
the nearest positioned parent. Plain HTML buttons inside the page view must be `position: relative`, or every
button's layer covers its neighbours and a click lands on the last one.
