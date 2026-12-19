# 02 · Existing test suites, rerun on 19 Dec 2026

| Suite | Result | Notes |
|---|---|---|
| Design suite (`test:nav`, sample build) | 52 passed, 25 failed, 282 skipped | 22 failures are visual-regression screenshots against baselines from 7 Nov, before the approved December designs. Two navigation tests expect old routes (F-018). The skips are parity tests that need a live stack |
| Parity suite (design build against the real build) | 94 passed, 16 failed, 172 did not run (stopped at the failure cap) | Over their limits: /network (parent) 16.4%, /admin/admissions 15.1%, / (admin) 6.3%, /claim-child 12.9%, /admin/onboarding 6.2%, phone /messages (teacher) 5.2%, phone /admin/finance/fees 1.5%, phone /@sarah-kimani 12.8%. /counseling/session-s1 is too short. Controls missing from real pages: Fees "choose a plan", learner Live join and remind-me, and /network/school "apply" |
| Real-build suite (48 tests) | 14 reached before the session stopped: 4 passed, 10 failed | Failures are data drift and a missing CBC seed (F-023), plus axe on desktop and phone (detail lost). 34 tests did not run |
| Go tests, Python analytics tests | Not rerun in this audit | They passed on PR 64's last push |
