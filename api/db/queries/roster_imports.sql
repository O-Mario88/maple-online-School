-- The Roster Manager's imports (internal/rosterimport, migration 00120).

-- name: RosterViewerRoles :many
-- The signed-in person's active roles at a school.
SELECT role FROM institutions_institutionmembership
WHERE institution_id = $1 AND user_id = $2 AND status = 'active';

-- name: OpenRosterImport :one
SELECT * FROM roster_imports WHERE school_id = $1 AND status = 'open';

-- name: RosterImportForUpdate :one
SELECT * FROM roster_imports WHERE id = $1 AND school_id = $2 AND status = 'open' FOR UPDATE;

-- name: RosterImportRows :many
SELECT * FROM roster_import_rows WHERE import_id = $1 ORDER BY n;

-- name: RecentRosterImports :many
-- The school's finished imports since a time, newest first.
SELECT * FROM roster_imports
WHERE school_id = $1 AND status = 'completed' AND completed_at >= @since
ORDER BY completed_at DESC, id DESC
LIMIT 20;

-- name: CancelOpenRosterImport :exec
-- A new file replaces the open import, which is set aside as it is.
UPDATE roster_imports SET status = 'cancelled', completed_at = now() WHERE school_id = $1 AND status = 'open';

-- name: CreateRosterImport :one
INSERT INTO roster_imports (school_id, audience, file_name, file_bytes, columns, detected, mapping, total_rows, created_by)
VALUES ($1, $2, $3, $4, $5, $6, $6, $7, $8)
RETURNING id;

-- name: AddRosterImportRow :exec
INSERT INTO roster_import_rows (import_id, n, raw, fixes) VALUES ($1, $2, $3, $4);

-- name: NextRosterRowNumber :one
SELECT (COALESCE(max(n), 0) + 1)::integer FROM roster_import_rows WHERE import_id = $1;

-- name: AddRosterImportRowCount :exec
-- A row the school added by hand is one more row in the import.
UPDATE roster_imports SET total_rows = total_rows + 1 WHERE id = $1;

-- name: SetRosterImportMapping :exec
UPDATE roster_imports SET mapping = $2 WHERE id = $1;

-- name: SetRosterRowFixes :execrows
UPDATE roster_import_rows SET fixes = $3 WHERE import_id = $1 AND n = $2 AND state = 'pending';

-- name: RemoveRosterRow :execrows
UPDATE roster_import_rows SET state = 'removed' WHERE import_id = $1 AND n = $2 AND state = 'pending';

-- name: MarkRosterRowImported :exec
UPDATE roster_import_rows SET state = 'imported', person_id = $3 WHERE import_id = $1 AND n = $2;

-- name: KeepParentPhone :exec
-- The parent's number an imported row gave, for asking them to pay their child's plan.
INSERT INTO school_parent_phones (school_id, learner_id, phone, set_by) VALUES (@school_id, @learner_id, @phone, sqlc.narg(set_by))
ON CONFLICT (school_id, learner_id) DO UPDATE SET phone = EXCLUDED.phone, set_by = EXCLUDED.set_by, set_at = now();

-- name: CountRosterImport :exec
-- What an import did: people added, and rows it gave up on because they weren't ready.
UPDATE roster_imports SET imported_count = imported_count + @imported::integer, error_count = error_count + @errors::integer
WHERE id = @id;

-- name: CompleteRosterImport :exec
UPDATE roster_imports SET status = 'completed', completed_at = now() WHERE id = $1;

-- name: SchoolLearnersForRoster :many
-- The school's learners, by what a roster row is matched on: their name, birthday and admission number.
SELECT lower(u.full_name)::text AS name, u.date_of_birth, COALESCE(sp.student_id_number, '')::text AS admission
FROM institutions_institutionmembership m
JOIN accounts_user u ON u.id = m.user_id
LEFT JOIN accounts_studentprofile sp ON sp.user_id = u.id
WHERE m.institution_id = $1 AND m.role = 'student' AND m.status <> 'suspended';

-- name: SchoolMemberEmails :many
SELECT lower(u.email)::text FROM institutions_institutionmembership m
JOIN accounts_user u ON u.id = m.user_id
WHERE m.institution_id = $1;

-- name: CreateImportedLearner :one
-- A learner a school added from its roster. They have no mailbox: the address is Maple's own and never written to,
-- and they sign in with the badge and PIN their school prints. The school vouches for them, as for an invitation.
INSERT INTO accounts_user (password, is_superuser, email, full_name, country_code, role, whatsapp_opt_in,
  is_active, is_staff, date_joined, email_verified, verified_at, date_of_birth)
VALUES ('!', false, @email, @full_name, @country_code, 'student', false, true, false, now(), false, now(), sqlc.narg(date_of_birth)::date)
RETURNING id;

-- name: AddImportedLearnerProfile :exec
INSERT INTO accounts_studentprofile (user_id, onboarding_status, student_id_number, default_institution_id)
VALUES (@user_id, 'active', NULLIF(@admission::text, ''), @school_id);

-- name: AddImportedLearnerMembership :exec
INSERT INTO institutions_institutionmembership (role, status, joined_at, institution_id, user_id)
VALUES ('student', 'active', now(), @school_id, @user_id);

-- name: SchoolClassTitles :many
SELECT id, title FROM classes_class WHERE institution_id = $1 ORDER BY id;

-- name: ClassLevelNames :many
-- Every class level's name, to tell a class a roster names from one that is no class anywhere.
SELECT name FROM curriculum_classlevel ORDER BY id;

-- name: EnrolImportedLearner :exec
INSERT INTO classes_classenrollment (enrolled_class_id, student_id, status, enrolled_at)
SELECT @class_id, @student_id, 'active', now()
WHERE NOT EXISTS (SELECT 1 FROM classes_classenrollment WHERE enrolled_class_id = @class_id AND student_id = @student_id);

-- name: RecordSMS :exec
INSERT INTO sms_outbox (school_id, to_phone, body, purpose, sent_by) VALUES ($1, $2, $3, $4, $5);

-- name: RosterImportOfSchool :one
SELECT * FROM roster_imports WHERE id = $1 AND school_id = $2;

-- name: NameInvitedPerson :exec
-- Someone a roster invited who had no account yet is named as the roster has them, not by their email.
UPDATE accounts_user SET full_name = @full_name WHERE id = @id AND password = '!' AND last_login IS NULL;
