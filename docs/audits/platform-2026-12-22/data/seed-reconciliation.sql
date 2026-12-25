-- Seed reconciliation: every record the sample API names must exist in the seeded database.
-- Generated from the design export of 22 Dec 2026. Run: psql <db> -f seed-reconciliation.sql
-- Each row: what, the sample key, how many rows carry it (0 = MISSING).
SELECT kind, key, found, CASE WHEN found > 0 THEN 'PASS' ELSE 'MISSING' END AS status FROM (
  SELECT 'class' AS kind, 'O-Level Mathematics' AS key, (SELECT count(*) FROM classes_class WHERE title = 'O-Level Mathematics') AS found
  UNION ALL
  SELECT 'class' AS kind, 'O-Level Science' AS key, (SELECT count(*) FROM classes_class WHERE title = 'O-Level Science') AS found
  UNION ALL
  SELECT 'class' AS kind, 'Senior 5 Mathematics' AS key, (SELECT count(*) FROM classes_class WHERE title = 'Senior 5 Mathematics') AS found
  UNION ALL
  SELECT 'class' AS kind, 'Primary 6 Mathematics' AS key, (SELECT count(*) FROM classes_class WHERE title = 'Primary 6 Mathematics') AS found
  UNION ALL
  SELECT 'lesson' AS kind, 'Quadratic Equations – Solving by Factorization' AS key, (SELECT count(*) FROM lessons_lesson WHERE title = 'Quadratic Equations – Solving by Factorization') AS found
  UNION ALL
  SELECT 'lesson' AS kind, 'Fractions and Decimals Mastery' AS key, (SELECT count(*) FROM lessons_lesson WHERE title = 'Fractions and Decimals Mastery') AS found
  UNION ALL
  SELECT 'lesson' AS kind, 'Investigating Soil Types & Conservation' AS key, (SELECT count(*) FROM lessons_lesson WHERE title = 'Investigating Soil Types & Conservation') AS found
  UNION ALL
  SELECT 'live session' AS kind, 'Mathematics Live Class' AS key, (SELECT count(*) FROM live_sessions_livesession s JOIN lessons_lesson l ON l.id = s.lesson_id WHERE l.title = 'Mathematics Live Class') AS found
  UNION ALL
  SELECT 'live session' AS kind, 'Science Revision Clinic' AS key, (SELECT count(*) FROM live_sessions_livesession s JOIN lessons_lesson l ON l.id = s.lesson_id WHERE l.title = 'Science Revision Clinic') AS found
  UNION ALL
  SELECT 'assessment' AS kind, 'Quadratic Equations – Problem Set 2' AS key, (SELECT count(*) FROM assessments_assessment WHERE title = 'Quadratic Equations – Problem Set 2') AS found
  UNION ALL
  SELECT 'assessment' AS kind, 'Algebra Worksheet' AS key, (SELECT count(*) FROM assessments_assessment WHERE title = 'Algebra Worksheet') AS found
  UNION ALL
  SELECT 'assessment' AS kind, 'Science Lab Report' AS key, (SELECT count(*) FROM assessments_assessment WHERE title = 'Science Lab Report') AS found
  UNION ALL
  SELECT 'fee item' AS kind, 'Term 3 tuition' AS key, (SELECT count(*) FROM fin_fee_items WHERE name = 'Term 3 tuition') AS found
  UNION ALL
  SELECT 'fee item' AS kind, 'Science & virtual lab pack' AS key, (SELECT count(*) FROM fin_fee_items WHERE name = 'Science & virtual lab pack') AS found
  UNION ALL
  SELECT 'fee item' AS kind, 'Activity Fee' AS key, (SELECT count(*) FROM fin_fee_items WHERE name = 'Activity Fee') AS found
  UNION ALL
  SELECT 'invoice' AS kind, 'INV-2026-00458' AS key, (SELECT count(*) FROM fin_invoices WHERE number = 'INV-2026-00458') AS found
  UNION ALL
  SELECT 'invoice' AS kind, 'INV-2026-00492' AS key, (SELECT count(*) FROM fin_invoices WHERE number = 'INV-2026-00492') AS found
  UNION ALL
  SELECT 'invoice' AS kind, 'INV-2026-00511' AS key, (SELECT count(*) FROM fin_invoices WHERE number = 'INV-2026-00511') AS found
  UNION ALL
  SELECT 'library item' AS kind, 'Our Environment' AS key, (SELECT count(*) FROM resources_contentitem WHERE title = 'Our Environment') AS found
  UNION ALL
  SELECT 'library item' AS kind, 'Fractions and Decimals' AS key, (SELECT count(*) FROM resources_contentitem WHERE title = 'Fractions and Decimals') AS found
  UNION ALL
  SELECT 'library item' AS kind, 'Basic Algebra' AS key, (SELECT count(*) FROM resources_contentitem WHERE title = 'Basic Algebra') AS found
  UNION ALL
  SELECT 'message thread' AS kind, 'Mary’s weekly progress' AS key, (SELECT count(*) FROM msg_threads WHERE subject = 'Mary’s weekly progress') AS found
  UNION ALL
  SELECT 'message thread' AS kind, 'Question on Quadratic Equations Q2' AS key, (SELECT count(*) FROM msg_threads WHERE subject = 'Question on Quadratic Equations Q2') AS found
  UNION ALL
  SELECT 'message thread' AS kind, 'Friday Science Practical — Lab Checklist' AS key, (SELECT count(*) FROM msg_threads WHERE subject = 'Friday Science Practical — Lab Checklist') AS found
  UNION ALL
  SELECT 'message thread' AS kind, 'Term 3 Parent-Teacher Conference Slot' AS key, (SELECT count(*) FROM msg_threads WHERE subject = 'Term 3 Parent-Teacher Conference Slot') AS found
  UNION ALL
  SELECT 'message thread' AS kind, 'Trigonometry Small-Group Clinic' AS key, (SELECT count(*) FROM msg_threads WHERE subject = 'Trigonometry Small-Group Clinic') AS found
  UNION ALL
  SELECT 'message thread' AS kind, 'Term 3 Mock Exam Timetable Published' AS key, (SELECT count(*) FROM msg_threads WHERE subject = 'Term 3 Mock Exam Timetable Published') AS found
  UNION ALL
  SELECT 'message thread' AS kind, 'Holiday Revision Bootcamp Placement' AS key, (SELECT count(*) FROM msg_threads WHERE subject = 'Holiday Revision Bootcamp Placement') AS found
  UNION ALL
  SELECT 'message thread' AS kind, 'Term 2 End-of-Term Report Summary' AS key, (SELECT count(*) FROM msg_threads WHERE subject = 'Term 2 End-of-Term Report Summary') AS found
  UNION ALL
  SELECT 'design account', 'student: Daniel Okello', (SELECT count(*) FROM accounts_user WHERE full_name = 'Daniel Okello' AND role = 'student')
  UNION ALL
  SELECT 'design account', 'teacher: Sarah N.', (SELECT count(*) FROM accounts_user WHERE full_name = 'Sarah N.' AND role = 'teacher')
  UNION ALL
  SELECT 'design account', 'parent: Grace Namukasa', (SELECT count(*) FROM accounts_user WHERE full_name = 'Grace Namukasa' AND role = 'parent')
  UNION ALL
  SELECT 'design account', 'institution: Dr. James Mukasa', (SELECT count(*) FROM accounts_user WHERE full_name = 'Dr. James Mukasa' AND role = 'institution')
  UNION ALL
  SELECT 'design account', 'admin: Amina Kato', (SELECT count(*) FROM accounts_user WHERE full_name = 'Amina Kato' AND role = 'admin')
) x ORDER BY status DESC, kind, key;
