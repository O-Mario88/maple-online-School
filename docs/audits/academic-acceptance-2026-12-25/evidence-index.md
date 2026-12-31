# Evidence index

Pictures, raw answers and sign-ins stay on the audit's own computer, outside version control, because they show people's names and records. Each line names the file a finding rests on. Files under `shots/` and `results/` are in the private audit folder; a path in `api/`, `mobile/` or `analytics/` is the code at commit af78be10.

| Case | Result | Fault | Evidence |
|---|---|---|---|
| AUTH04 | FAIL P3 | A21 | shots/signup-errors.png |
| AUTH01-gate | FAIL P2 | A18 | shots/signin-unconfirmed.png; api/internal/config/config.go |
| AUTH01 | PASS |  | shots/signin-needs-confirm.png |
| AUTH02 | PASS |  | shots/consent-sent.png |
| AUTH03 | PASS |  | shots/guardian-page.png; shots/guardian-agreed.png |
| AUTH05 | PASS |  | shots/activate-wrong.png; shots/activate-twice.png |
| ADJ-bell-school | FAIL P2 | A80 | shots/head-bell.png |
| J01a | FAIL P1 | A17 | shots/import-refused.png; api/internal/usergrowth/actions.go verifyFounder |
| J01e-class | FAIL P1 | A13 | api/internal/rosterimport/actions.go addLearners |
| J01e-invalid | FAIL P2 | A14 | shots/import-bad-rows.png; api/internal/rosterimport/person.go Status |
| J01e-duplicate | PASS |  | shots/roster-row-menu.png |
| J01b | MISSING P1 | A15 | shots/streams.png; shots/subject-row.png; grep of api/internal |
| J01e-place | MISSING P1 | A13 | shots/class-roster.png |
| J01c | FAIL P1 | A16 | shots/tt-subject.png; api/internal/schooltimetable/page.go subjects() |
| J01c-periods | PASS |  | PUT periods 400, 200 |
| J01f-claim | FAIL P1 | A17 | shots/signup-parent.png; shots/claim-wrong.png; shots/parent-create.png |
| J01d | PASS |  | shots/tessa-home.png |
| J01f-link | PASS |  | shots/parent-home.png |
| J01e-signin | MISSING P1 | A13 | mobile/src/features/school/live/BadgesCard.tsx has no importer |
| AUTH-badge | PASS |  | shots/liam-home.png |
| J01g | FAIL P1 | A13 | shots/liam-setup.png |
| J02-form | FAIL P1 | A22 | shots/tessa-activity-form.png |
| J02-told | FAIL P2 | A23 | shots/liam-activity.png |
| CLS-create | FAIL P1 | A11 | shots/tessa-newclass.png; api/internal/teacherscope ErrNeedClass |
| CLS-list | FAIL P1 | A11 | shots/tessa-classes.png |
| A11Y-teachlib | FAIL P2 | A84 | driver controls() NOROLE |
| SUBJ-key | FAIL P2 | A72 | observed 25 Dec 2026 |
| J02a | PASS |  | shots/shared-open.png |
| J02b | FAIL P1 | A23 | shots/liam-inbox.png |
| PLAN-level | FAIL P2 | A10 | shots/liam-plan.png |
| J02d-resume | PASS |  | shots/liam-reader.png; shots/liam-resume-phone.png |
| LIB-continue | FAIL P2 | A55 | shots/liam-lib.png |
| LIB-level | FAIL P2 | A55 | shots/liam-lib-phone.png |
| J02c | MISSING P1 | A25 | shots/paula-academics.png |
| PAR-nowork | FAIL P2 | A25 | text captured 25 Dec 2026 |
| J03d | PASS |  | shots/liam-progress-1.png |
| J04a | PASS |  | shots/liam-ex-1.png |
| J04b | PASS |  | shots/liam-mock-submit.png |
| PP-reopen | FAIL P2 | A45 | shots/liam-mock-reload.png |
| PP-solution | FAIL P2 | A45 | shots/liam-mock-q3.png |
| PP-marks | FAIL P2 | A45 | shots/liam-past-papers.png |
| J05a | FAIL P1 | A11 | shots/tessa-analytics.png; shots/tessa-liam.png |
| TCH-ontrack | FAIL P2 | A10 | shots/tessa-liam.png |
| TCH-zero | FAIL P2 | A10 | response captured |
| TCH-catchup | FAIL P1 | A12 | shots/tessa-catchup.png |
| MSG-family | FAIL P2 | A26 | shots/paula-messages.png |
| ASN-topics | FAIL P1 | A28 | shots/assign-topic.png |
| J05b | PASS |  | shots/tessa-assign-done.png |
| ASN-outcomes | FAIL P1 | A28 | shots/assign-topic.png |
| J05c | PASS |  | shots/liam-offline.png; shots/liam-submitted.png |
| J06a | MISSING P1 | A27 | shots/tessa-grade.png |
| J06b | FAIL P2 | A31 | shots/tessa-grade2.png |
| J06c | PASS |  | shots/tessa-saved.png; shots/liam-feedback.png |
| J06d | PASS |  | cases.jsonl |
| MRK-others | PASS |  | cases.jsonl |
| MRK-outcome | MISSING P1 | A09 | shots/liam-progress-marked.png |
| MRK-label | FAIL P2 | A32 | shots/tessa-saved.png; shots/liam-feedback.png |
| MRK-draft | FAIL P2 | A27 | shots/tessa-draft-sarah.png |
| MRK-quick | FAIL P2 | A31 | shots/liam-feedback.png |
| SQD-told | FAIL P2 | A23 | shots/tessa-squad-made.png |
| J07a | MISSING P1 | A43 | shots/tessa-sessions.png; shots/tessa-squad-manage.png |
| SQD-chat | PASS |  | shots/say-closed.png; shots/say-held.png |
| SQD-session | FAIL P2 | A43 | shots/liam-session-tab.png; shots/tessa-session-start.png |
| ACT-task | FAIL P2 | A36 | shots/liam-activity.png; shots/liam-act-step1.png |
| ACT-submit | FAIL P3 | A40 | shots/liam-act-sent.png |
| ACT-returned | FAIL P1 | A37 | shots/liam-act-revise-fresh.png |
| J07b | PASS |  | shots/liam-act-assessed.png |
| ACT-return | PASS |  | shots/tessa-returned.png |
| ACT-nooutcome | FAIL P1 | A38 | shots/liam-act-assessed.png |
| ACT-told | FAIL P2 | A24 | shots/tessa-act-mark.png |
| ACT-form | PASS |  | shots/form-review.png |
| ACT-publish-told | FAIL P1 | A23 | database read; pages / and /learn/assignments |
| ACT-exam | FAIL P2 | A39 | shots/liam-re-plan.png; activity-live.ts stepsOf |
| J08a | PASS |  | shots/tessa-re-marked.png; shots/liam-re-results.png |
| J08b | FAIL P1 | A09 | shots/liam-tree-after.png; shots/paula-tree.png; mastery_engine.py score_so_far |
| J08c | FAIL P1 | A09 | GET /learner/mastery/ |
| MRK-gap | FAIL P2 | A09 | shots/tessa-re-marked.png |
| MRK-plan | FAIL P2 | A31 | shots/tessa-re-mark.png |
| J08d | FAIL P1 | A09 | shots/tessa-stella.png |
| TREE-five | FAIL P2 | A09 | shots/liam-tree-after.png; skill-tree-data.ts treeOf |
| FUP-plan | PASS |  | shots/tessa-followup-set.png; shots/liam-followup.png |
| FUP-notices | FAIL P1 | A41 | follow_up_plan_store.go; inbox read |
| FUP-retention | FAIL P1 | A41 | follow_up_plan_store.go moveItem; shots/liam-followup.png |
| ACT-facts | FAIL P1 | A36 | shots/liam-check.png; shots/liam-check-solve.png |
| FUP-check | PASS |  | shots/liam-check-done.png |
| J08e | FAIL P1 | A41 | FUP-check, FUP-retention |
| FUP-done | FAIL P2 | A42 | follow_up_plan.go:260; shots/tessa-check-done.png |
| RPT-proposal | FAIL P1 | A06 | shots/hope-cards-options.png; fixtures/README.md |
| RPT-empty | FAIL P2 | A06 | shots/hope-cards.png |
| RPT-after-approval | FAIL P1 | A04 | marks.go checks only errPublished |
| RPT-who | PASS |  | 403/404 |
| RPT-order | PASS |  | shots/hope-early-publish.png |
| RPT-remark | FAIL P0 | A03 | reports/handler.go updateReport; shots/stella-card-remark.png |
| RPT-staff-read | FAIL P1 | A03 | reports/handler.go listReports, getReport |
| RPT-withdraw | FAIL P1 | A04 | API only; no screen offers it |
| RPT-split | FAIL P1 | A06 | app/(app)/report/[id].tsx:98; shots/paula-card.png |
| RPT-year | FAIL P2 | A06 | shots/dorothy-published.png |
| RPT-learner-told | FAIL P2 | A07 | seen on the page |
| J09a | PASS |  | shots/dorothy-published.png |
| J09b | PASS |  | shots/paula-cards-tab.png; shots/verify-liam.png |
| J09c-screen | MISSING P1 | A05 | shots/dorothy-row-after.png |
| J09c | PASS |  | shots/liam-card-pdf-edition2.png |
| RPT-old-genuine | FAIL P1 | A05 | shots/verify-liam-old.png |
| RPT-pdf | FAIL P2 | A08 | shots/liam-card-pdf-edition2.png |
| IND-comma | FAIL P2 | A79 | shots/ivy-exercise-comma.png |
| IND-setup | FAIL P2 | A85 | shots/ivy-electives.png |
| IND-streak | FAIL P2 | A76 | learnerhome.go; shots/ivy-home.png |
| IND-home | FAIL P1 | A76 | shots/ivy-home.png |
| J10a | FAIL P1 | A76 | IND-home |
| DUAL-invite | MISSING P1 | A78 | shots/hope-add-user.png; shots/hope-add-individual.png |
| DUAL-accept | PASS |  | shots/diana-invite.png |
| J10b | MISSING P1 | A77 | shots/diana-menu.png |
| J10c | PASS |  | cases/diana-links.js |
| WDR-screen | MISSING P1 | A71 | DELETE 204 (by API) |
| WDR-history | FAIL P2 | A72 | 404 |
| J10d | PASS |  | shots/rita-ended.png |
| PAR-end-link | MISSING P1 | A73 | 200 (by API) |
| TCH-heatmap | FAIL P1 | A11 | shots/tessa-cohort-made.png |
| TCH-intel | FAIL P2 | A09 | 200 |
| TCH-assessed | FAIL P2 | A10 | 200 |
| FUP-open-told | FAIL P2 | A23 | FUP-check |
| AUTH06 | PASS |  | shots/signin-wrong.png |
| AUTH11 | FAIL P2 | A20 | 200 |
| AUTH12 | PASS |  | seen on the page |
| AUTH07 | FAIL P1 | A19 | api/db/queries/signup.sql:59; api/internal/identity/model.go:32 |
| SUBJ01 | PASS |  | 200 |
| SUBJ02 | FAIL P3 | A86 | shots/topic-1.png |
| SUBJ03 | PASS |  | curriculum_topic |
| SUBJ05 | PASS |  | 200 |
| SUBJ06 | PASS |  | shots/noenrol-home.png |
| SUBJ07 | PASS |  | 200 |
| SUBJ08 | FAIL P3 | A85 | shots/phone-subject.png |
| SUBJ-notstarted | FAIL P2 | A09 | 200 |
| LIB01 | FAIL P2 | A55 | api/internal/library/shelf.go:132 |
| LIB02 | FAIL P3 | A55 | 200 |
| LIB03 | FAIL P2 | A55 | scratch run va.js |
| LIB04 | FAIL P3 | A55 | 200 |
| LIB05 | PASS |  | 200 |
| LIB09 | PASS |  | 404 |
| LIB10 | PASS |  | 200 |
| AUTH10 | FAIL P2 | A52 | shots/continue-learning.png |
| READ01 | PASS |  | 200 |
| READ-toolbar | FAIL P2 | A56 | shots/reader.png |
| READ02 | NOT RUN |  | partly run |
| READ03 | NOT RUN |  | partly run |
| READ04 | NOT RUN |  | partly run |
| READ07 | NOT RUN |  | partly run |
| PP04 | FAIL P3 | A45 | 200 |
| PP05 | FAIL P1 | A46 | scratch runs p4, p5 |
| PP06 | PASS |  | shots/mock-result.png |
| PP01 | PASS |  | 200 |
| VID01 | PASS |  | shots/videos.png |
| VID02 | BLOCKED P3 |  | console: ERR_NAME_NOT_RESOLVED |
| AL03 | PASS |  | shots/assign-list.png |
| AL04 | FAIL P2 | A23 | shots/assign-list.png |
| AL05 | PASS |  | 404 |
| AL06 | PASS |  | 200 |
| AL07 | PASS |  | 200 |
| AE02 | PASS |  | shots/editor-preview.png |
| AE03 | PASS |  | shots/editor-files.png |
| AE04 | PASS |  | 415, 400 |
| AE09 | PASS |  | 200 |
| SM01 | PASS |  | 200 |
| SM02 | PASS |  | shots/late-submitted.png |
| SM03 | FAIL P2 | A34 | shots/late-submitted.png; shots/teacher-late.png |
| SM05 | PASS |  | shots/mark-ronald.png |
| SM06 | PASS |  | 200 |
| SM07 | PASS |  | 400 |
| SM10 | PASS |  | 409 |
| MRK-criteria | FAIL P2 | A35 | shots/mark-ronald.png |
| FB01 | PASS |  | shots/feedback-1440.png |
| FB09 | PASS |  | 200 |
| SQ08 | PASS |  | shots/squad-report.png |
| SQ12 | PASS |  | 200 |
| SQ13 | PASS |  | 404 |
| PJ02 | PASS |  | shots/teacher-project.png |
| PJ07 | PASS |  | 200 |
| PR02 | FAIL P1 | A66 | mobile/src/features/learner/plan/PersonalizedPlanScreen.tsx:836 |
| PR01 | PASS |  | shots/second-progress.png |
| PR03 | PASS |  | shots/second-progress.png |
| PR10 | PASS |  | 200 |
| PJ04 | PASS |  | shots/project-all.png |
| PJ05 | PASS |  | shots/project-assessed.png |
| PJ08 | PASS |  | shots/portfolio.png |
| PERM-project-staff | FAIL P0 | A02 | shots/unassigned-accepts.png; api/db/queries/activities.sql:384 |
| PJ-after | FAIL P2 | A83 | shots/unassigned-accepts.png |
| SM11 | PASS |  | 200 empty, 404, 403 |
| PT09 | PASS |  | 404 |
| PT08 | PASS |  | 200 without the child, 404 |
| PUB01 | FAIL P2 | A57 | shots/teach-upload.png |
| PUB02 | FAIL P3 | A57 | 415, 400, 201 |
| EX01 | PASS |  | shots/exams.png |
| EX02 | PASS |  | shots/exams-centres.png |
| EX04 | PASS |  | shots/exam-compare.png |
| EX05 | PASS |  | shots/exam-centre.png |
| EX-guardian | FAIL P1 | A73 | shots/exam-guardian.png |
| EX06 | PASS |  | shots/exam-review.png; shots/exam-submitted.png |
| EX07 | PASS |  | shots/guardian-consent.png |
| EX12 | PASS |  | 200 |
| EX03 | PASS |  | seen on the page |
| EX08 | PASS |  | shots/centre-correction.png; shots/exam-docs-returned.png |
| EX09 | PASS |  | shots/exam-visit.png |
| EX10 | PASS |  | shots/exam-pass.png; shots/centre-verified.png |
| EX11 | PASS |  | seen on the page |
| VID04 | PASS |  | seen on the page |
| VID05 | FAIL P1 | A49 | seen on the page |
| VID06 | MISSING P1 | A49 | seen on the page |
| VID07 | MISSING P1 | A49 | seen on the page |
| VID08 | PASS |  | seen on the page |
| VID-host | FAIL P2 | A50 | seen on the page |
| VID09 | PASS |  | seen on the page |
| VID12 | PASS |  | 404 |
| PUB03 | PASS |  | seen on the page |
| PUB07 | PASS |  | seen on the page |
| PUB08 | MISSING P2 | A57 | seen on the page |
| PT05 | PASS |  | seen on the page |
| SQ01 | PASS |  | shots/sq-form.png; shots/sq-created.png |
| SQ02 | MISSING P2 | A44 | seen on the page |
| SQ03 | MISSING P2 | A44 | seen on the page |
| SQ04 | FAIL P2 | A44 | seen on the page |
| SQ06 | PASS |  | shots/sq-removed.png |
| SQ07 | PASS |  | shots/sq-role.png |
| SQ-role-told | FAIL P2 | A23 | seen on the page |
| SQ09 | PASS |  | shots/sq-mod.png |
| SQ10 | PASS |  | shots/sq-res-learner.png |
| SQ11 | MISSING P1 | A43 | shots/sqt-Live.png |
| SR01 | FAIL P1 | A16 | shots/tt-clash.png; shots/cal-liam.png |
| SR-cover | FAIL P3 | A86 | shots/tt-cover.png |
| SR02 | PASS |  | shots/reg-saved.png |
| SR03 | PASS |  | seen on the page |
| SR-register-names | FAIL P2 | A84 | shots/reg.png |
| SM09 | FAIL P2 | A33 | 200 |
| PT10 | FAIL P1 | A74 | seen on the page |
| PT02 | FAIL P2 | A75 | shots/digest.png |
| PT03 | FAIL P2 | A26 | shots/msg-new.png |
| PT04 | PASS |  | shots/guardian-consent.png |
| SQ05 | MISSING P2 | A44 | seen on the page |
| PP02 | PASS |  | shots/mock-q.png |
| PP03 | PASS |  | shots/mock-expired.png |
| PP07 | PASS |  | seen on the page |
| PP-label | FAIL P2 | A47 | shots/pp-list.png |
| PP10 | PASS |  | shots/pp-list.png |
| AL01 | PASS |  | seen on the page |
| AE05 | FAIL P3 | A86 | shots/ae-seven.png |
| AE07 | FAIL P3 | A86 | shots/ae-rec.png |
| AE08 | PASS |  | shots/ae-mic.png |
| AE10 | PASS |  | shots/ae-clash.png |
| AE12 | FAIL P3 | A86 | shots/ae-code.png |
| AE11 | PASS |  | shots/msg-teacher.png |
| FB02 | PASS |  | shots/fb-annot.png |
| FB03 | PASS |  | shots/fb-annot.png |
| FB04 | PASS |  | seen on the page |
| FB05 | PASS |  | shots/fb-video.png |
| FB06 | PASS |  | shots/fb-score.png |
| FB07 | FAIL P3 | A86 | seen on the page |
| FB08 | PASS |  | shots/fb-phone.png |
| AN-validate | PASS |  | shots/an-noclass.png |
| AN-draft | FAIL P1 | A27 | shots/an-draft-open.png |
| AN-edit | FAIL P1 | A27 | shots/an-dup.png |
| AN-double | PASS |  | shots/an-dup.png |
| AL02 | PASS |  | shots/al-midnight.png |
| AE06 | PASS |  | shots/ae-camera.png |
| SM04 | PASS |  | shots/sm-upload-broken.png |
| VID03 | FAIL P2 | A51 | shots/vid-end.png |
| VID-course | FAIL P2 | A51 | shots/course-m12.png |
| VID-play | FAIL P3 | A51 | seen on the page |
| VID-broken | FAIL P2 | A51 | shots/vid-99.png |
| SUBJ04 | FAIL P2 | A52 | shots/lesson-cont.png |
| PJ01 | PASS |  | shots/pj-group3.png |
| PJ03 | PASS |  | shots/pj-team.png |
| PJ-proposal | PASS |  | shots/pj-approve.png |
| PJ-teacher-told | FAIL P2 | A24 | shots/pj-teacher-prop.png |
| PJ06 | PASS |  | shots/pract-done.png |
| SM12 | PASS |  | shots/pract-done.png |
| PJ09 | PASS |  | shots/showcase-added.png |
| PT01 | PASS |  | shots/two-children.png |
| PR06 | PASS |  | shots/mk196-done.png |
| SM-submit-review | PASS |  | shots/sub-one.png |
| PR04 | PASS |  | shots/vid-end.png |
| PR09 | PASS |  | shots/pr9-prog.png |
| PR07 | BLOCKED |  | seen on the page |
| PLAN-zero | FAIL P2 | A10 | shots/pr8.png |
| PLAN-uneb-words | FAIL P2 | A47 | shots/pr8.png |
| PR08 | PASS |  | shots/pr8.png |
| PR05 | PASS |  | seen on the page |
| PT11 | PASS |  | 201; 403 and 404 for others |
| PT-counsel-page | FAIL P1 | A68 | shots/cn-teacher2.png |
| SR08 | MISSING P1 | A70 | shots/ac-term2cur.png |
| SR-term-overlap | FAIL P2 | A70 | shots/ac-term2.png |
| SR09 | MISSING P1 | A71 | seen on the page |
| SR04 | FAIL P1 | A69 | shots/marks-all.png |
| PT06 | FAIL P1 | A12 | shots/hm-pack.png |
| PT-parent-update | FAIL P1 | A12 | shots/hm-parent.png |
| PT-heat-scores | FAIL P1 | A11 | shots/hm-seed.png |
| PT07 | FAIL P1 | A12 | shots/hm-group.png |
| ADJ10 | PASS |  | 403, 404 |
| AUTH13 | PASS |  | 404, 200, 410 |
| ADJ08 | PASS |  | seen on the page |
| ADJ-notice-teacher | FAIL P2 | A80 | seen on the page |
| ADJ-notice-parent | FAIL P3 | A80 | seen on the page |
| ADJ01 | FAIL P2 | A82 | shots/adj-learn-explore.png |
| ADJ04 | PASS |  | shots/rec-review.png |
| ADJ-app-unseen | FAIL P1 | A67 | shots/adm-apps.png |
| ADJ-offer-link | FAIL P1 | A67 | shots/apps-learner.png |
| ADJ-app-ref | FAIL P3 | A67 | shots/apply-5.png |
| ADJ03-crash | FAIL P1 | A65 | shots/car-prog.png |
| ADJ03 | PASS |  | shots/uni-program.png |
| ADJ02 | PASS |  | shots/car-nurse2.png |
| PLAN-career-blank | FAIL P1 | A66 | shots/plan-career.png |
| ADJ-offer-status | FAIL P2 | A67 | seen on the page |
| ADJ05 | PASS |  | shots/trust-rep.png |
| ADJ-net-lost | FAIL P2 | A81 | shots/net-learners.png |
| ADJ-net-told | FAIL P3 | A81 | seen on the page |
| VIS-network-1024 | FAIL P2 | A85 | shots/net-learners.png |
| ADJ06 | PASS |  | 202; webhook 200/401 |
| ACC-free-allowance | FAIL P1 | A58 | shots/free-paper.png |
| ACC-plans-pay | FAIL P1 | A59 | shots/plan-pay.png |
| ACC-extension | FAIL P1 | A59 | none |
| ACC-pro-off | FAIL P1 | A60 | shots/locked-billing.png |
| ACC-nocharge | FAIL P1 | A60 | POST access/pass 202 |
| ACC-preview-words | FAIL P2 | A60 | shots/bill-topup2.png |
| ACC-pay-told | FAIL P2 | A61 | seen on the page |
| ACC-link-lost | FAIL P2 | A58 | seen on the page |
| ACC-server | FAIL P2 | A62 | GET learner/practice-papers/1 200; lessons/lesson 200 |
| ADJ07 | PASS |  | POST tutoring/bookings 202 |
| ADJ09 | PASS |  | shots/cmd-support.png |
| ADJ-unsafe | FAIL P1 | A63 | shots/cmd-support.png |
| ADJ-concern-nolink | FAIL P1 | A64 | shots/help-concern.png |
| AUTH09 | FAIL P3 | A20 | shots/expired-work.png |
| AE01 | FAIL P1 | A29 | shots/files-learner.png |
| ASN-dead-options | FAIL P2 | A30 | seen on the page |
| ASN-attach-own | FAIL P2 | A29 | shots/attach.png |
| PP08 | PASS |  | shots/timed-done.png |
| PP08-screen | MISSING P1 | A48 | seen on the page |
| PP-submit-blank | FAIL P2 | A40 | seen on the page |
| PP09 | MISSING P1 | A48 | seen on the page |
| PUB-share-tab | FAIL P2 | A57 | seen on the page |
| PUB04 | PASS |  | POST library/items 201 |
| PUB05 | FAIL P2 | A24 | moderate 200; PATCH 200 |
| PUB06 | PASS |  | moderate 200 |
| PUB-told | FAIL P2 | A24 | seen on the page |
| PUB09 | FAIL P2 | A57 | DELETE teacher/library/files 204; learner GET 404 |
| PUB10 | PASS |  | POST library/items 201 |
| VID10 | FAIL P1 | A53 | shots/course-public.png |
| VID-publish-blank | FAIL P2 | A54 | publish 200 |
| VID-publish-after | FAIL P2 | A54 | publish 200 |
| VID-publish-told | FAIL P2 | A24 | seen on the page |
| AUTH08 | PASS |  | PUT curriculum/setup 200 |
| READ11 | PASS |  | file 200/403; item 404 |
| LIB06 | FAIL P2 | A55 | shots/lib-covers.png |
| LIB07 | PASS |  | shots/lib-covers.png |
| LIB-card-label | FAIL P3 | A55 | shots/lib-covers.png |
| LIB08 | FAIL P1 | A58 | shots/expired-lib.png |
| READ08 | NOT RUN |  | seen on the page |
| READ09 | NOT RUN |  | seen on the page |
| READ10 | NOT RUN |  | seen on the page |
| VID11 | BLOCKED |  | seen on the page |
| ACC-paused-promise | FAIL P1 | A58 | shots/expired-lib.png |
| LOAD-activity-save | FAIL P0 | A01 | tools/together-few.mjs; tools/together.mjs |
| LOAD-activity-groups | FAIL P1 | A01 | results/permissions.json; results/permissions-bodies.json |
| LOAD-reads | PASS |  | results/permissions.json; results/permissions-bodies.json |
| PERM-outsiders | PASS |  | results/permissions.json; results/permissions-bodies.json |
| PERM-card-remark | FAIL P0 | A03 | results/permissions.json; results/permissions-bodies.json |
| PERM-activity-staff | FAIL P1 | A02 | results/permissions.json; results/permissions-bodies.json |
| PERM-assignment-read | FAIL P2 | A87 | results/permissions.json; results/permissions-bodies.json |
| PERM-unproven | NOT RUN |  | results/permissions.json; results/permissions-bodies.json |
| LIVE-all-links | FAIL P3 | A88 | tools/sweep.mjs; repeated by hand on 30 Dec |
| PLN-scheme | PASS |  | shots/scheme-open.png; shots/lesson-plan.png |
| PLN-lesson | PASS |  | shots/scheme-open.png; shots/lesson-plan.png |
| PLN-private | PASS |  | shots/scheme-open.png; shots/lesson-plan.png |
| PLN-shortcuts | FAIL P2 | A90 | shots/scheme-open.png; shots/lesson-plan.png |
| PLN-told | FAIL P2 | A24 | shots/scheme-open.png; shots/lesson-plan.png |
| PLN-nonote | FAIL P3 | A86 | shots/scheme-open.png; shots/lesson-plan.png |
| COC-chain | PASS |  | shots/co-patron.png; shots/co-open.png |
| RPT-late-record | FAIL P1 | A89 | shots/co-patron.png; shots/co-open.png |
| COC-future | FAIL P2 | A91 | shots/co-patron.png; shots/co-open.png |
| COC-told | FAIL P2 | A23 | shots/co-patron.png; shots/co-open.png |
| COC-patron-search | FAIL P3 | A86 | shots/co-patron.png; shots/co-open.png |
| ARR-general-science | PASS |  | shots/arrange.png; shots/arrange2.png |
| ARR-told | FAIL P2 | A23 | shots/arrange.png; shots/arrange2.png |
| ARR-row | FAIL P3 | A97 | shots/arrange.png; shots/arrange2.png |
| PJ-group-final | PASS |  | shots/project-group.png; shots/project-marked.png |
| VID-question-vote | PASS |  | shots/host-q.png; shots/learner-q.png |
| CUR-align | PASS |  | shots/alignment-review.png; shots/alignment-done.png |
| CUR-no-topics-covered | FAIL P2 | A93 | shots/alignment-Development.png; shots/alignment-Coverage.png |
| TUT-apply | PASS |  | shots/apply-done.png; shots/trust-tom.png |
| TUT-verified-label | FAIL P1 | A92 | shots/trust-tom.png |
| TUT-phone-code | FAIL P3 | A95 | shots/apply-3.png |
| TUT-subject-names | FAIL P2 | A95 | shots/apply-3.png |
| CUR-task | PASS |  | shots/content-assigned.png; shots/tutor-request-sent.png; shots/content-closed.png |
| CUR-task-link | FAIL P2 | A80 | shots/tutor-task.png |
| CUR-two-records | FAIL P2 | A94 | shots/content-closed.png |
| TUT-verify-controls | FAIL P2 | A84 | shots/verification-after.png |
| TUT-after-approval | FAIL P3 | A95 | shots/verification-after.png |
| CUR-exempt | PASS |  | shots/coverage-na.png |
| CUR-covered-word | FAIL P2 | A93 | shots/coverage-matrix.png |
| CUR-cell-names | FAIL P3 | A84 | shots/coverage-matrix.png |
| ACT-source-types | MISSING P2 | A96 | shots/form-Book.png; shots/form-Video-based.png; shots/form-Past-paper.png |
| ATT-nav | FAIL P2 | A98 | shots/attendance-quiz.png |
| ATT-play | FAIL P3 | A98 | shots/attendance-quiz.png |
| ADJ-share-silent | FAIL P2 | A100 | mobile/src/lib/save-text.ts |
| ADJ-same-list | FAIL P3 | A88 | mobile/src/features/learner/careers/CompassScholarships.tsx:276 |
| SQD-notice-404 | FAIL P2 | A80 | shots/squad-notice-404.png; api/internal/squadchat/cases.go:53; tutoring/times.go:482; tutoring/payments.go:225; bootcamps/bootcamps.go:191 |
| SUBJ-preview | FAIL P2 | A99 | shots/preview-refused.png |
| PP-withdrawn | FAIL P2 | A45 | api/db/queries/practice_papers.sql:23 |
| ADJ-community-register | FAIL P2 | A101 | shots/community-register.png; api/internal/compass/mine.go:143 |
| SQD-start-written | FAIL P3 | A43 | results/sweep |
| PT-attach-file | FAIL P1 | A102 | shots/parent-attach.png; mobile/src/features/parent/messages/MessagesParts.tsx:140 |
| PT-no-child | FAIL P2 | A103 | shots/parent-first.png |
| ENR-claim-reprint | FAIL P2 | A104 | fixtures/README.md |
| ATT-names | FAIL P2 | A84 | results/sweep |
| NAV-unmatched | FAIL P3 | A86 | iPhone and web |
| WORDS-misleading | FAIL P3 | A86 | fixtures/README.md |
| VID-sample-room | FAIL P2 | A105 | shots/live-room.png; api/internal/account/shared_pages.go:21 |
| LAY-sideways | PASS |  | accessibility.csv; tools/looks.mjs |
| LAY-phone-cut | FAIL P2 | A85 | accessibility.csv; results/looks/shots |
| A11Y-axe | FAIL P2 | A84 | accessibility.csv |
| VIS-parent-notes | FAIL P2 | A106 | visual-parity.csv; results/parity/pictures |
| VIS-teach-live | FAIL P2 | A107 | visual-parity.csv; results/parity/pictures |
| VIS-claim-scan | FAIL P2 | A108 | visual-parity.csv; results/parity/pictures |
| VIS-paper-title | FAIL P2 | A85 | visual-parity.csv; results/parity/pictures |
| SETUP-ssr-address | FAIL P3 | A109 | visual-parity.csv; results/parity/pictures |
| CAR-group-register | FAIL P2 | A110 | results/sweep; controls.csv |
| CAR-event-plan | FAIL P2 | A111 | results/sweep; controls.csv |
| LIVE-room-silent | FAIL P2 | A112 | results/sweep; controls.csv |
| TS-network-decide | FAIL P3 | A113 | results/sweep; controls.csv |
| STO-public-unpublished | FAIL P2 | A113 | results/sweep; controls.csv |
| SQD-written-start | FAIL P3 | A113 | results/sweep; controls.csv |
| NET-search | FAIL P2 | A115 | results/second; controls.csv |
| CTL-silent | FAIL P3 | A114 | results/second; controls.csv |
