# Navigation inventory

Generated from the registries in the code (`lib/navigation.ts`, `features/school/navigation/school-navigation.ts`,
`features/command/navigation/command-navigation.ts`), checked against the route files under `mobile/src/app`.

Columns filled by the live walk (destination, API, database, active state, device results) are in
`03-role-walk.md`. Here **Route** is the route file the item's link resolves to; **Registry** is the item's own
status in the registry (`unavailable` items are hidden in real builds).

Totals: 213 menu entries across 11 role menus, 169 app routes.


## Independent learner

| Group | Label | Key | Icon | Link | Route file | Needs | Registry |
|---|---|---|---|---|---|---|---|
| — | Home | `home` | home | `/` | `src/app/(app)/index.tsx` | — | available |
| — | My Plan | `plan` | target | `/learn/plan` | `src/app/(app)/learn/plan.tsx` | — | available |
| — | Subjects | `subjects` | book | `/learn/subjects` | `src/app/(app)/learn/subjects/index.tsx` | — | available |
| — | Video Lessons | `video-lessons` | play | `/learn/lessons` | `src/app/(app)/learn/lessons.tsx` | — | available |
| — | Live Classes | `lessons` | live | `/learn/live` | `src/app/(app)/learn/live.tsx` | — | available |
| — | Assignments | `assignments` | clipboard | `/learn/assignments` | `src/app/(app)/learn/assignments/index.tsx` | — | available |
| — | Progress | `progress` | chart | `/learn/progress` | `src/app/(app)/learn/progress.tsx` | — | available |
| — | Library | `library` | library | `/learn/library` | `src/app/(app)/learn/library/index.tsx` | — | available |
| — | School Network | `schools` | building | `/network` | `src/app/(app)/network/index.tsx` | — | available |
| — | Career Compass | `careers` | map | `/learn/careers` | `src/app/(app)/learn/careers.tsx` | — | available |
|  › Career Compass | Home | `careers-home` | home | `/learn/careers` | `src/app/(app)/learn/careers.tsx` | — | available |
|  › Career Compass | Interests | `careers-interests` | heart | `/learn/careers?tab=interests` | `src/app/(app)/learn/careers.tsx` | — | available |
|  › Career Compass | Career Explorer | `careers-explorer` | search | `/learn/careers?tab=explorer` | `src/app/(app)/learn/careers.tsx` | — | available |
|  › Career Compass | Counselor | `careers-counselor` | headset | `/learn/careers?tab=counselor` | `src/app/(app)/learn/careers.tsx` | — | available |
|  › Career Compass | Universities | `careers-programs` | cap | `/learn/careers?tab=programs` | `src/app/(app)/learn/careers.tsx` | — | available |
|  › Career Compass | Scholarships | `careers-scholarships` | award | `/learn/careers?tab=scholarships` | `src/app/(app)/learn/careers.tsx` | — | available |
|  › Career Compass | Applications | `careers-applications` | clipboard | `/learn/careers?tab=applications` | `src/app/(app)/learn/careers.tsx` | — | available |
|  › Career Compass | Career Events | `careers-events` | calendar | `/learn/careers?tab=events` | `src/app/(app)/learn/careers.tsx` | — | available |
|  › Career Compass | Communities | `careers-communities` | people | `/learn/careers?tab=communities` | `src/app/(app)/learn/careers.tsx` | — | available |
| More | Explore | `explore` | search | `/learn/explore` | `src/app/(app)/learn/explore.tsx` | — | available |
| More | Shorts | `shorts` | sparkle | `/learn/shorts` | `src/app/(app)/learn/shorts.tsx` | — | available |
| More | Exam Practice | `exam` | timer | `/learn/paper` | `src/app/(app)/learn/paper.tsx` | — | available |
| More | Past Papers | `past-papers` | doc | `/learn/past-papers` | `src/app/(app)/learn/past-papers.tsx` | — | available |
| More | Achievements | `passport` | trophy | `/learn/passport` | `src/app/(app)/learn/passport.tsx` | — | available |
| More | Study Squads | `squad` | people | `/learn/squads` | `src/app/(app)/learn/squads/index.tsx` | — | available |
| More | Projects | `projects` | folder | `/learn/projects` | `src/app/(app)/learn/projects.tsx` | — | available |
| More | My Account | `account` | person | `/learn/account` | `src/app/(app)/learn/account.tsx` | — | available |
| More | Billing | `billing` | wallet | `/learn/billing` | `src/app/(app)/learn/billing.tsx` | — | available |
| More | Curriculum | `curriculum` | map | `/curriculum` | `src/app/(app)/curriculum.tsx` | — | available |

## Institutional learner

| Group | Label | Key | Icon | Link | Route file | Needs | Registry |
|---|---|---|---|---|---|---|---|
| — | Home | `home` | home | `/` | `src/app/(app)/index.tsx` | — | available |
| — | My Plan | `plan` | target | `/learn/plan` | `src/app/(app)/learn/plan.tsx` | — | available |
| — | Subjects | `subjects` | book | `/learn/subjects` | `src/app/(app)/learn/subjects/index.tsx` | — | available |
| — | Video Lessons | `video-lessons` | play | `/learn/lessons` | `src/app/(app)/learn/lessons.tsx` | — | available |
| — | Live Classes | `lessons` | live | `/learn/live` | `src/app/(app)/learn/live.tsx` | — | available |
| — | Assignments | `assignments` | clipboard | `/learn/assignments` | `src/app/(app)/learn/assignments/index.tsx` | — | available |
| — | Progress | `progress` | chart | `/learn/progress` | `src/app/(app)/learn/progress.tsx` | — | available |
| — | Library | `library` | library | `/learn/library` | `src/app/(app)/learn/library/index.tsx` | — | available |
| — | School Network | `schools` | building | `/network` | `src/app/(app)/network/index.tsx` | — | available |
| — | Career Compass | `careers` | map | `/learn/careers` | `src/app/(app)/learn/careers.tsx` | — | available |
|  › Career Compass | Home | `careers-home` | home | `/learn/careers` | `src/app/(app)/learn/careers.tsx` | — | available |
|  › Career Compass | Interests | `careers-interests` | heart | `/learn/careers?tab=interests` | `src/app/(app)/learn/careers.tsx` | — | available |
|  › Career Compass | Career Explorer | `careers-explorer` | search | `/learn/careers?tab=explorer` | `src/app/(app)/learn/careers.tsx` | — | available |
|  › Career Compass | Counselor | `careers-counselor` | headset | `/learn/careers?tab=counselor` | `src/app/(app)/learn/careers.tsx` | — | available |
|  › Career Compass | Universities | `careers-programs` | cap | `/learn/careers?tab=programs` | `src/app/(app)/learn/careers.tsx` | — | available |
|  › Career Compass | Scholarships | `careers-scholarships` | award | `/learn/careers?tab=scholarships` | `src/app/(app)/learn/careers.tsx` | — | available |
|  › Career Compass | Applications | `careers-applications` | clipboard | `/learn/careers?tab=applications` | `src/app/(app)/learn/careers.tsx` | — | available |
|  › Career Compass | Career Events | `careers-events` | calendar | `/learn/careers?tab=events` | `src/app/(app)/learn/careers.tsx` | — | available |
|  › Career Compass | Communities | `careers-communities` | people | `/learn/careers?tab=communities` | `src/app/(app)/learn/careers.tsx` | — | available |
| More | Explore | `explore` | search | `/learn/explore` | `src/app/(app)/learn/explore.tsx` | — | available |
| More | Shorts | `shorts` | sparkle | `/learn/shorts` | `src/app/(app)/learn/shorts.tsx` | — | available |
| More | Exam Practice | `exam` | timer | `/learn/paper` | `src/app/(app)/learn/paper.tsx` | — | available |
| More | Past Papers | `past-papers` | doc | `/learn/past-papers` | `src/app/(app)/learn/past-papers.tsx` | — | available |
| More | Achievements | `passport` | trophy | `/learn/passport` | `src/app/(app)/learn/passport.tsx` | — | available |
| More | Study Squads | `squad` | people | `/learn/squads` | `src/app/(app)/learn/squads/index.tsx` | — | available |
| More | Projects | `projects` | folder | `/learn/projects` | `src/app/(app)/learn/projects.tsx` | — | available |
| More | My Account | `account` | person | `/learn/account` | `src/app/(app)/learn/account.tsx` | — | available |
| More | Billing | `billing` | wallet | `/learn/billing` | `src/app/(app)/learn/billing.tsx` | — | available |
| More | Fees | `fees` | wallet | `/fees` | `src/app/(app)/fees.tsx` | — | available |
| More | Curriculum | `curriculum` | map | `/curriculum` | `src/app/(app)/curriculum.tsx` | — | available |

## Independent tutor

| Group | Label | Key | Icon | Link | Route file | Needs | Registry |
|---|---|---|---|---|---|---|---|
| — | Home | `home` | home | `/` | `src/app/(app)/index.tsx` | — | available |
| — | Classes | `lessons` | live | `/teach/class-spaces` | `src/app/(app)/teach/class-spaces.tsx` | classes.read | available |
| — | Assignments | `grading` | clipboard | `/teach/assignments` | `src/app/(app)/teach/assignments/index.tsx` | assignments.grade | available |
| — | Messages | `messages` | chat | `/messages` | `src/app/(app)/messages/index.tsx` | — | available |
| — | Library | `library` | library | `/teach/library` | `src/app/(app)/teach/library.tsx` | — | available |
| — | Schedule | `calendar` | calendar | `/teach/calendar` | `src/app/(app)/teach/calendar.tsx` | — | available |
| — | Students | `learners-heatmap` | people | `/teach/learners` | `src/app/(app)/teach/learners.tsx` | learners.read | available |
| More | Curriculum | `curriculum` | map | `/curriculum` | `src/app/(app)/curriculum.tsx` | — | available |
| More | Storefront | `storefront` | person | `/teach/storefront` | `src/app/(app)/teach/storefront.tsx` | — | available |
| More | Earnings | `earnings` | wallet | `/teach/earnings` | `src/app/(app)/teach/earnings.tsx` | — | available |
| More | Verification | `verification` | check | `/teach/verification` | `src/app/(app)/teach/verification.tsx` | — | available |
| More | Library review | `library-review` | library | `/library-review` | `src/app/(app)/library-review.tsx` | — | available |
| More | Teach live | `teach-live` | live | `/teach-live` | `src/app/(app)/teach-live.tsx` | — | available |
| More | Attendance | `attendance-register` | calendar | `/teach/attendance` | `src/app/(app)/teach/attendance/index.tsx` | attendance.record | available |
| More | Subject builder | `course-editor` | book | `/teach/course-editor` | `src/app/(app)/teach/course-editor.tsx` | resources.author | available |
| More | Live host | `host` | live | `/teach/host` | `src/app/(app)/teach/host.tsx` | live.host | available |
| More | AI studio | `studio` | sparkle | `/teach/studio` | `src/app/(app)/teach/studio.tsx` | resources.author | available |
| More | Shorts creator | `shorts-creator` | play | `/teach/shorts` | `src/app/(app)/teach/shorts.tsx` | resources.author | available |
| More | School Network | `teacher-network` | globe | `/network/teaching` | `src/app/(app)/network/teaching.tsx` | — | available |

## Institution teacher

| Group | Label | Key | Icon | Link | Route file | Needs | Registry |
|---|---|---|---|---|---|---|---|
| — | Home | `home` | home | `/` | `src/app/(app)/index.tsx` | — | available |
| — | Classes | `lessons` | live | `/teach/class-spaces` | `src/app/(app)/teach/class-spaces.tsx` | classes.read | available |
| — | Assignments | `grading` | clipboard | `/teach/assignments` | `src/app/(app)/teach/assignments/index.tsx` | assignments.grade | available |
| — | Messages | `messages` | chat | `/messages` | `src/app/(app)/messages/index.tsx` | — | available |
| — | Library | `library` | library | `/teach/library` | `src/app/(app)/teach/library.tsx` | — | available |
| — | Schedule | `calendar` | calendar | `/teach/calendar` | `src/app/(app)/teach/calendar.tsx` | — | available |
| — | Students | `learners-heatmap` | people | `/teach/learners` | `src/app/(app)/teach/learners.tsx` | learners.read | available |
| More | Curriculum | `curriculum` | map | `/curriculum` | `src/app/(app)/curriculum.tsx` | — | available |
| More | Verification | `verification` | check | `/teach/verification` | `src/app/(app)/teach/verification.tsx` | — | available |
| More | Library review | `library-review` | library | `/library-review` | `src/app/(app)/library-review.tsx` | — | available |
| More | Teach live | `teach-live` | live | `/teach-live` | `src/app/(app)/teach-live.tsx` | — | available |
| More | Attendance | `attendance-register` | calendar | `/teach/attendance` | `src/app/(app)/teach/attendance/index.tsx` | attendance.record | available |
| More | Subject builder | `course-editor` | book | `/teach/course-editor` | `src/app/(app)/teach/course-editor.tsx` | resources.author | available |
| More | Live host | `host` | live | `/teach/host` | `src/app/(app)/teach/host.tsx` | live.host | available |
| More | AI studio | `studio` | sparkle | `/teach/studio` | `src/app/(app)/teach/studio.tsx` | resources.author | available |
| More | Shorts creator | `shorts-creator` | play | `/teach/shorts` | `src/app/(app)/teach/shorts.tsx` | resources.author | available |
| More | School Network | `teacher-network` | globe | `/network/teaching` | `src/app/(app)/network/teaching.tsx` | — | available |

## Parent (school learner)

| Group | Label | Key | Icon | Link | Route file | Needs | Registry |
|---|---|---|---|---|---|---|---|
| — | Home | `home` | home | `/` | `src/app/(app)/index.tsx` | — | available |
| — | Children | `children` | people | `/family/settings?tab=children` | `src/app/(app)/family/settings.tsx` | — | available |
| — | Academics | `family-academics` | book | `/family/academics` | `src/app/(app)/family/academics.tsx` | — | available |
| — | Messages | `messages` | chat | `/messages` | `src/app/(app)/messages/index.tsx` | — | available |
| — | Calendar | `attendance` | calendar | `/family/attendance` | `src/app/(app)/family/attendance.tsx` | — | available |
| — | Approvals | `approvals` | check | `/family/approvals` | `src/app/(app)/family/approvals.tsx` | — | available |
| — | Fees | `fees` | wallet | `/fees` | `src/app/(app)/fees.tsx` | — | available |
| — | Library | `library` | library | `/learn/library` | `src/app/(app)/learn/library/index.tsx` | — | available |
| — | Settings | `family-settings` | settings | `/family/settings` | `src/app/(app)/family/settings.tsx` | — | available |

## Parent (independent learner)

| Group | Label | Key | Icon | Link | Route file | Needs | Registry |
|---|---|---|---|---|---|---|---|
| — | Home | `home` | home | `/` | `src/app/(app)/index.tsx` | — | available |
| — | Classes | `home-classes` | book | `/learn/live` | `src/app/(app)/learn/live.tsx` | — | available |
| — | Assignments | `home-assignments` | clipboard | `/family/academics?tab=assignments` | `src/app/(app)/family/academics.tsx` | — | available |
| — | Tests & Quizzes | `home-tests` | sparkle | `/family/academics?tab=grades` | `src/app/(app)/family/academics.tsx` | — | available |
| — | Progress | `home-progress` | chart | `/family/academics?tab=skill-tree` | `src/app/(app)/family/academics.tsx` | — | available |
| — | Results | `home-results` | trophy | `/family/academics?tab=report-cards` | `src/app/(app)/family/academics.tsx` | — | available |
| — | Library | `home-library` | book | `/learn/library` | `src/app/(app)/learn/library/index.tsx` | — | available |
| — | Live Classes | `home-live-classes` | calendar | `/learn/live` | `src/app/(app)/learn/live.tsx` | — | available |
| — | Live Tutoring | `home-live-tutoring` | mic | `/learn/live` | `src/app/(app)/learn/live.tsx` | — | available |
| — | My Teachers | `home-teachers` | people | `/messages` | `src/app/(app)/messages/index.tsx` | — | available |
| — | Messages | `home-messages` | mail | `/messages` | `src/app/(app)/messages/index.tsx` | — | available |
| — | Settings | `home-settings` | settings | `/family/settings` | `src/app/(app)/family/settings.tsx` | — | available |

## Institution admin

| Group | Label | Key | Icon | Link | Route file | Needs | Registry |
|---|---|---|---|---|---|---|---|
| — | Dashboard | `school-dashboard` | home | `/` | `src/app/(app)/index.tsx` | — | available |
| People & Admissions | Admissions | `school-admissions` | clipboard | `/admin/admissions` | `src/app/(app)/admin/admissions.tsx` | — | available |
| People & Admissions | Students | `school-students-dir` | people | `/admin/students` | **no route** | — | unavailable |
| People & Admissions | Teachers | `school-teachers-dir` | person | `/admin/teachers` | **no route** | — | unavailable |
| People & Admissions | Rosters | `school-rosters` | columns | `/admin/rosters` | `src/app/(app)/admin/rosters.tsx` | — | available |
| Academics | Academic Structure | `school-academics` | cap | `/admin/academics` | `src/app/(app)/admin/academics.tsx` | — | available |
| Academics | Classes & Streams | `school-classes` | book | `/admin/classes` | **no route** | — | unavailable |
| Academics | Timetable | `school-timetable` | calendar | `/admin/timetable` | `src/app/(app)/admin/timetable.tsx` | — | available |
| Academics | Attendance | `school-attendance` | qr | `/admin/attendance` | `src/app/(app)/admin/attendance.tsx` | — | available |
| Academics | QR Scanner | `school-scan` | scan | `/admin/scan` | `src/app/(app)/admin/scan.tsx` | — | available |
| Academics | Report Cards | `school-report-cards` | clipboard | `/admin/report-cards` | `src/app/(app)/admin/report-cards.tsx` | — | available |
| Academics | Library | `school-library` | library | `/admin/library` | `src/app/(app)/admin/library.tsx` | — | available |
| Academics | Curriculum | `school-curriculum` | map | `/curriculum` | `src/app/(app)/curriculum.tsx` | — | available |
| Academics | Lessons | `school-lessons` | play | `/learn/live` | `src/app/(app)/learn/live.tsx` | — | available |
| Finance | Fees & Finance | `school-fees` | wallet | `/admin/finance/fees` | `src/app/(app)/admin/finance/fees.tsx` | — | available |
| Finance | Student Ledger | `school-ledger` | doc | `/admin/finance/ledger` | `src/app/(app)/admin/finance/ledger.tsx` | — | available |
| Accounting | Accounting Overview | `school-accounting-overview` | chart | `/admin/finance/accounting` | `src/app/(app)/admin/finance/accounting.tsx` | — | available |
| Accounting | Chart of Accounts | `school-chart-of-accounts` | clipboard | `/admin/finance/chart-of-accounts` | `src/app/(app)/admin/finance/chart-of-accounts.tsx` | — | available |
| Accounting | Journal Entries | `school-journal-entries` | doc | `/admin/finance/journal-entries` | `src/app/(app)/admin/finance/journal-entries.tsx` | — | available |
| Accounting | Accounts Receivable | `school-accounts-receivable` | database | `/admin/finance/receivables` | **no route** | — | unavailable |
| Accounting | Expenses | `school-expenses` | receipt | `/admin/finance/expenses` | **no route** | — | unavailable |
| Accounting | Vendors | `school-vendors` | building | `/admin/finance/vendors` | **no route** | — | unavailable |
| Accounting | Payroll | `school-payroll` | people | `/admin/finance/payroll` | **no route** | — | unavailable |
| School Management | School Profile | `school-profile` | building | `/admin/school-profile` | `src/app/(app)/admin/school-profile.tsx` | — | available |
| School Management | School Growth | `school-growth` | pulse | `/admin/growth` | `src/app/(app)/admin/growth.tsx` | — | available |
| School Management | School Reports | `school-reports` | chart | `/admin/reports` | **no route** | — | unavailable |
| School Management | School Network | `school-network` | globe | `/network/school` | `src/app/(app)/network/school.tsx` | — | available |
| — | Messages | `school-messages` | chat | `/messages` | `src/app/(app)/messages/index.tsx` | — | available |
| Administration | Onboarding | `school-onboarding` | school | `/admin/onboarding` | `src/app/(app)/admin/onboarding.tsx` | — | available |
| Administration | Subscription & Billing | `school-subscription` | receipt | `/admin/subscription` | `src/app/(app)/admin/subscription.tsx` | — | available |
| Administration | Settings | `school-settings` | settings | `/admin/settings` | `src/app/(app)/admin/settings.tsx` | — | available |

## Platform admin (Command)

| Group | Label | Key | Icon | Link | Route file | Needs | Registry |
|---|---|---|---|---|---|---|---|
| primary | Home | `command-home` | home | `/` | `src/app/(app)/index.tsx` | — | available |
| primary | Executive Overview | `executive-overview` | chart | `/command/overview` | `src/app/(app)/command/overview.tsx` | — | available |
| Users & Growth | User Management | `users-management` | people | `/command/growth` | **no route** | — | unavailable |
| Users & Growth | Engagement | `users-engagement` | sparkle | `/command/engagement` | **no route** | — | unavailable |
| Users & Growth | Retention | `users-retention` | sync | `/command/retention` | **no route** | — | unavailable |
| Users & Growth | Regions | `users-regions` | globe | `/command/regions` | **no route** | — | unavailable |
| Institutions | Institutional Onboarding | `institutions-onboarding` | building | `/command/institutions` | `src/app/(app)/command/institutions.tsx` | — | available |
| Institutions | Schools | `institutions-schools` | school | `/command/schools` | **no route** | — | unavailable |
| Learning & Academic | Live Classes | `learning-live-classes` | screen | `/command/classes/live` | **no route** | — | unavailable |
| Learning & Academic | Curricula | `learning-curricula` | book | `/command/curricula` | `src/app/(app)/command/curricula.tsx` | — | available |
| Learning & Academic | Curriculum Review | `learning-curriculum-review` | check | `/command/alignment` | `src/app/(app)/command/alignment.tsx` | — | available |
| Learning & Academic | Digital Library | `learning-digital-library` | library | `/learn/library` | `src/app/(app)/learn/library/index.tsx` | — | available |
| Commerce | Marketplace & GMV | `commerce-marketplace` | cart | `/command/commerce` | **no route** | — | unavailable |
| Finance | Finance Overview | `finance-overview` | chart | `/command/finance` | **no route** | — | unavailable |
| Finance | Revenue & Escrow | `finance-revenue` | chart | `/command/finance/revenue` | `src/app/(app)/command/finance/revenue.tsx` | — | available |
| Finance | Subscriptions | `finance-subscriptions` | sync | `/command/finance/subscriptions` | `src/app/(app)/command/finance/subscriptions.tsx` | — | available |
| Finance | Transactions | `finance-transactions` | wallet | `/command/finance/transactions` | `src/app/(app)/command/finance/transactions.tsx` | — | available |
| Finance | Invoices | `finance-invoices` | receipt | `/command/finance/invoices` | `src/app/(app)/command/finance/invoices.tsx` | — | available |
| Finance | Receivables | `finance-receivables` | database | `/command/finance/receivables` | `src/app/(app)/command/finance/receivables.tsx` | — | available |
| Finance | Settlements | `finance-settlements` | layers | `/command/finance/settlements` | `src/app/(app)/command/finance/settlements.tsx` | — | available |
| Finance | Payouts | `finance-payouts` | wallet | `/command/finance/payouts` | `src/app/(app)/command/finance/payouts.tsx` | — | available |
| Finance | Teacher Payables | `finance-teacher-payables` | people | `/command/finance/teacher-payables` | `src/app/(app)/command/finance/teacher-payables.tsx` | — | available |
| Finance | Expenses | `finance-expenses` | wallet | `/command/finance/expenses` | `src/app/(app)/command/finance/expenses.tsx` | — | available |
| Finance | Payroll | `finance-payroll` | people | `/command/finance/payroll` | `src/app/(app)/command/finance/payroll.tsx` | — | available |
| Finance | Contracts | `finance-contracts` | doc | `/command/finance/contracts` | `src/app/(app)/command/finance/contracts.tsx` | — | available |
| Finance | General Ledger | `finance-general-ledger` | book | `/command/finance/accounting` | `src/app/(app)/command/finance/accounting.tsx` | — | available |
| Finance | Auto Accountant | `finance-auto-accountant` | sparkle | `/command/finance/automation` | **no route** | — | unavailable |
| Finance | Revenue Recognition | `finance-revenue-recognition` | layers | `/command/finance/revenue-recognition` | `src/app/(app)/command/finance/revenue-recognition.tsx` | — | available |
| Finance | Financial Close & Periods | `finance-periods` | calendar | `/command/finance/periods` | **no route** | — | unavailable |
| Finance | Tax & Compliance | `finance-tax` | percent | `/command/finance/tax` | `src/app/(app)/command/finance/tax.tsx` | — | available |
| Finance | Treasury | `finance-treasury` | wallet | `/command/finance/treasury` | **no route** | — | unavailable |
| Finance | Forecasting | `finance-forecasting` | chart | `/command/finance/forecast` | `src/app/(app)/command/finance/forecast.tsx` | — | available |
| Finance | Financial Reports | `finance-reports` | doc | `/command/finance/reports` | `src/app/(app)/command/finance/reports.tsx` | — | available |
| Finance | Profitability | `finance-profitability` | chart | `/command/finance/profitability` | `src/app/(app)/command/finance/profitability.tsx` | — | available |
| Finance | Integrations | `finance-integrations` | link | `/command/finance/integrations` | `src/app/(app)/command/finance/integrations.tsx` | — | available |
| Operations | System Operations | `ops-system` | live | `/command/ops` | `src/app/(app)/command/ops.tsx` | — | available |
| Operations | LiveKit Health | `ops-livekit` | pulse | `/command/ops/livekit` | **no route** | — | unavailable |
| Operations | Job Queues | `ops-queues` | layers | `/command/ops/queues` | **no route** | — | unavailable |
| Operations | Infrastructure | `ops-infrastructure` | database | `/command/ops/infrastructure` | **no route** | — | unavailable |
| Operations | Alerts & Incidents | `ops-incidents` | alert | `/command/ops/incidents` | **no route** | — | unavailable |
| Security | Security Dashboard | `security-dashboard` | shield | `/command/security` | `src/app/(app)/command/security/index.tsx` | — | available |
| Security | Audit Logs | `security-audit-logs` | clipboard | `/command/security/audit-logs` | `src/app/(app)/command/security/audit-logs.tsx` | — | available |
| Security | Data Requests | `security-data-requests` | lock | `/command/security/data-requests` | `src/app/(app)/command/security/data-requests.tsx` | — | available |
| Security | Support Escalations | `security-support` | help | `/command/security/support` | `src/app/(app)/command/security/support.tsx` | — | available |
| Trust & Safety | Trust Hub | `trust-hub` | flag | `/command/trust` | `src/app/(app)/command/trust.tsx` | — | available |
| Trust & Safety | Verification Queue | `trust-verification-queue` | check | `/command/trust-queue` | `src/app/(app)/command/trust-queue.tsx` | — | available |
| Trust & Safety | Flagged Content | `trust-flagged` | flag | `/command/trust/flagged` | **no route** | — | unavailable |
| Trust & Safety | Safeguarding Alerts | `trust-safeguarding` | alert | `/command/trust/safeguarding` | **no route** | — | unavailable |
| Trust & Safety | Appeals | `trust-appeals` | clipboard | `/command/trust/appeals` | **no route** | — | unavailable |
| Trust & Safety | Policy Rules | `trust-policies` | doc | `/command/trust/policies` | **no route** | — | unavailable |
| Communications | Messages | `comms-messages` | chat | `/command/communications` | `src/app/(app)/command/communications/index.tsx` | — | available |
| Communications | Announcements | `comms-announcements` | megaphone | `/command/communications/announcements` | `src/app/(app)/command/communications/announcements.tsx` | — | available |
| Communications | Broadcasts | `comms-broadcasts` | send | `/command/communications/broadcasts` | `src/app/(app)/command/communications/broadcasts.tsx` | — | available |
| Communications | Templates | `comms-templates` | doc | `/command/communications/templates` | **no route** | — | unavailable |
| Communications | Notification Logs | `comms-logs` | clipboard | `/command/communications/logs` | **no route** | — | unavailable |
| primary | Platform Reports | `platform-reports` | chart | `/command/reports` | **no route** | — | unavailable |
| utility | Platform Settings | `platform-settings` | settings | `/command/settings` | **no route** | — | unavailable |
| Finance subsections | OVERVIEW | `overview` | None | `` | **no route** | — | available |
| Finance subsections | BILLING & COLLECTIONS | `billing-collections` | None | `` | **no route** | — | available |
| Finance subsections | PAYMENTS & OBLIGATIONS | `payments-obligations` | None | `` | **no route** | — | available |
| Finance subsections | ACCOUNTING | `accounting` | None | `` | **no route** | — | available |
| Finance subsections | PLANNING & REPORTING | `planning-reporting` | None | `` | **no route** | — | available |
| Finance subsections | CONFIGURATION | `configuration` | None | `` | **no route** | — | available |

## learner (design build only)

| Group | Label | Key | Icon | Link | Route file | Needs | Registry |
|---|---|---|---|---|---|---|---|
| More | Pricing | `pricing` | wallet | `/plans` | `src/app/(app)/plans.tsx` | — | preview |

## teacher (design build only)

| Group | Label | Key | Icon | Link | Route file | Needs | Registry |
|---|---|---|---|---|---|---|---|
| More | Pricing | `pricing` | wallet | `/plans` | `src/app/(app)/plans.tsx` | — | preview |

## school (design build only)

| Group | Label | Key | Icon | Link | Route file | Needs | Registry |
|---|---|---|---|---|---|---|---|
| — | Pricing | `pricing` | wallet | `/plans` | `src/app/(app)/plans.tsx` | — | preview |
