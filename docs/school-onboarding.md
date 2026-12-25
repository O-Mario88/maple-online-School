# School onboarding on the Go API

The approved design is `OnboardingDesk` and `OnboardingPhone` (`mobile/src/features/school/onboarding`), at
`/admin/onboarding`. It replaces the hand-made `LiveSetup`. This plan says what each step saves and what the API
needs. The design stays as it is (CLAUDE.md, "Approved mock pages replace the live pages").

## What exists today

| Step | Design | Backend today |
| --- | --- | --- |
| 1. School Profile & Branding | Name, type, country, city, address, motto, website, logo, primary and secondary colours, banner, live preview | `POST /api/v1/institutions/` creates a school (name, country, level); `institutions_institution` has `logo`, `primary_color` and `secondary_color`; the School Network profile has the address, town and website. No motto or banner. |
| 2. Curriculum Template | UNEB, KCSE, WAEC, IGCSE, IB, Custom | Maple has one curriculum, Uganda's (`curriculum_track = 'uganda'`), P4 to S6. |
| 3. Import Students & Teachers | Students, Teachers, Classes tabs; upload CSV or XLSX; download a template; the checks | The roster import API (`/api/v1/schools/{school}/roster-imports/`) uploads, maps, reviews and imports learners. Teachers are invited by email (`bulk_invite`). |
| 4. Activate Subscription | Choose Launch, Growth or Enterprise (from the pricing page's pick), or claim existing teacher class spaces | The versioned plans and the school subscription (`/subscription/`) exist for a school already on a plan. Nothing starts a plan for a new school. Nothing claims a teacher's class space. |

## Phases

- **O1, the onboarding API.**
  - `GET /api/v1/schools/onboarding/`: the school the person leads (or that they may create one), each step's state,
    the profile, the curricula with which are ready, the plans, and what has been imported.
  - Saving step 1 creates the school when there is none, then saves the profile: a new `motto`, the website, the
    colours, the logo and a new banner (both uploaded through media).
  - Saving step 2 records the template. UNEB sets the Uganda curriculum.
  - Saving step 4 records the chosen plan version as pending: nothing is charged until Maple verifies the school and
    it accepts the contract, as the design says.
  - Each step's completion is stored in `school_onboarding`.
  - Built (`internal/onboarding`, migration 00239). Step 1 is for the school's leaders, or a school account Maple has
    verified when it leads no school; steps 2 and 3 for the leaders; step 4 for the Principal or Deputy Head, behind
    the Settings switch "Change school subscription". A nursery school, a country Maple isn't open in (Tanzania,
    Nigeria, Ghana) and moving an existing school to another country are refused with the reason. A template other
    than UNEB is recorded as a request. Choosing a plan starts no subscription; a school that has one is sent to
    Subscription & Billing.
- **O2, step 3 on the roster import.** Students go through the roster import. Teachers are invited by email from
  their CSV. Classes create the school's classes. Each tab downloads its template.
  - Built: the Classes tab imports a CSV or Excel file of classes (Class Name, Level, Class Teacher Email) through
    `POST /api/v1/schools/{school}/onboarding/classes/`, behind the Settings switch "Import rosters". Maple creates
    every class it can and names the line and the reason for each it left out (a level outside P4 to S6, an email no
    one at the school has, a name the school already uses). Students and teachers use the roster import as it is.
- **O3, the page and the seed.**
  - The live page draws the design on O1 and O2. The sample is seeded as a new school, Green Valley Primary School,
    led by the sample's "Admin User", at step 1 with the sample's profile, logo and banner.
  - `LiveSetup` is retired.
  - Parity at phone, tablet and desktop widths, and end to end against the API.
  - Built (14 Dec 2026). `LiveOnboarding` draws the design's own wizard on `GET /api/v1/schools/onboarding/`.
    - Step 1's Change Logo and Change Banner upload the picture first; Save & Continue keeps it with the rest.
    - On the desk, choosing a curriculum card or a plan card records it at once, because the design gives those
      steps no button. On the phone, each step's Save & Continue records it.
    - Choose File on Students or Teachers starts a roster import and opens the Roster Manager to review it. On
      Classes it imports the classes and names the first rows left out. Download Template saves each template.
    - Step 3 is marked done once a roster or at least one class has gone in.
    - Claim Existing Spaces says it isn't available yet, until Edwin chooses how claiming works (open choice 2).
    - Step 1 also asks for the school's exam centre number (Edwin, 21 Dec 2026), after the website and optional. It
      replaces the exam centre setup and centre verification pages. A school counts as an examination centre once it has
      given its number and Maple has verified the school itself (`is_exam_centre`, migration 00345); the exam pages show
      no other school. It takes outside candidates only when its School Profile says so.
    - `LiveSetup` and its invitations card are retired; invitations are in Settings. Its family-links card has no
      place in the design, so the card is kept but no page shows it (see the registry).
    - The seed adds Green Valley Primary School, led by the sample's Admin User (`DESIGN_ONBOARDING_EMAIL`), at
      step 1 with the sample's details, logo and banner, and gives each school plan the sample's card.

## Open choices for Edwin

1. **Curricula beyond Uganda.** Maple has no KCSE, WAEC, IGCSE or IB content.
   - Recommended: show all six as designed. UNEB is ready; choosing another records it as a request, and the card says
     Maple sets it up with the school.
   - The other way is to hide the five that don't exist, which changes the design.
2. **Claim Existing Spaces.** Nothing lets a school take in a teacher's class space today.
   - Recommended: build it. The school finds a teacher by name or class-space code and sends a request. The teacher
     accepts, and the class space, its learners and its work join the school.
   - The other way is a note that Maple does this for the school for now, which leaves the tab without a working
     control.
