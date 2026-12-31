package rosterimport

// What the Roster Manager changes: a new file (which sets the open import aside), a row added by hand, the mapping,
// a row's fixes, removing rows and importing them. An import is done once no row is left that could still be
// imported; rows given up on because they weren't ready are its errors.

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"path"
	"regexp"
	"slices"
	"strings"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/institutions"
	"github.com/O-Mario88/maple-online-School/api/internal/momo"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
	"github.com/O-Mario88/maple-online-School/api/internal/schoollearners"
)

const (
	// LearnerEmailDomain is the address domain of learners a roster adds: Maple's own, never written to (".invalid"
	// can't be delivered), so each learner has the unique address an account needs. They sign in with their badge.
	LearnerEmailDomain = "learners.maple.invalid"
	handFileName       = "Added by hand"
	maxFileName        = 200
	maxFixLength       = 200
	formMemory         = 8 << 20
	formOverhead       = 1 << 20
)

type uploadIn struct {
	Audience, Name string
	Data           []byte
}

func validAudience(a string) bool {
	return a == AudienceStudents || a == AudienceTeachers || a == AudienceParents
}

// readUpload reads the page's upload: the file and whom it lists.
func readUpload(w http.ResponseWriter, r *http.Request) (uploadIn, error) {
	r.Body = http.MaxBytesReader(w, r.Body, MaxFileBytes+formOverhead)
	if err := r.ParseMultipartForm(formMemory); err != nil {
		return uploadIn{}, badRequest("Upload a CSV or Excel file of up to 20 MB.")
	}
	in := uploadIn{Audience: r.FormValue("audience")}
	if !validAudience(in.Audience) {
		return uploadIn{}, badRequest("Choose students, teachers or parents.")
	}
	f, hdr, err := r.FormFile("file")
	if err != nil {
		return uploadIn{}, badRequest("Choose the file to upload.")
	}
	defer f.Close()
	if in.Data, err = io.ReadAll(io.LimitReader(f, MaxFileBytes+1)); err != nil {
		return uploadIn{}, badRequest("The file couldn't be read; try again.")
	}
	in.Name = strings.TrimSpace(path.Base(strings.ReplaceAll(hdr.Filename, `\`, "/")))
	if in.Name == "" || in.Name == "." || in.Name == "/" {
		in.Name = "roster.csv"
	}
	if utf8.RuneCountInString(in.Name) > maxFileName {
		in.Name = string([]rune(in.Name)[:maxFileName])
	}
	return in, nil
}

// inTx runs fn in one transaction with the queries bound to it.
func (h *Handler) inTx(ctx context.Context, fn func(q *dbgen.Queries) error) error {
	return pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error { return fn(h.q.WithTx(tx)) })
}

func asJSON(v any) []byte {
	b, err := json.Marshal(v)
	if err != nil {
		panic(fmt.Sprintf("rosterimport: marshal %T: %v", v, err))
	}
	return b
}

func (h *Handler) startImport(ctx context.Context, school, user int64, in uploadIn) (int64, error) {
	sheet, err := ReadSheet(in.Name, in.Data)
	if err != nil {
		return 0, err
	}
	var id int64
	err = h.inTx(ctx, func(q *dbgen.Queries) error {
		if err := q.CancelOpenRosterImport(ctx, school); err != nil {
			return fmt.Errorf("set aside the open import: %w", err)
		}
		id, err = q.CreateRosterImport(ctx, dbgen.CreateRosterImportParams{
			SchoolID: school, Audience: in.Audience, FileName: in.Name, FileBytes: int64(len(in.Data)),
			Columns: asJSON(sheet.Columns), Detected: asJSON(DetectMapping(sheet.Columns)), TotalRows: int32(len(sheet.Rows)),
			CreatedBy: pgtype.Int8{Int64: user, Valid: true},
		})
		if err != nil {
			return fmt.Errorf("create the import: %w", err)
		}
		for i, raw := range sheet.Rows {
			if err := q.AddRosterImportRow(ctx, dbgen.AddRosterImportRowParams{ImportID: id, N: int32(i + 1), Raw: asJSON(raw), Fixes: []byte("{}")}); err != nil {
				return fmt.Errorf("row %d: %w", i+1, err)
			}
		}
		return nil
	})
	return id, err
}

// cleanFixes checks what the school typed for a row: known fields, short values.
func cleanFixes(fixes map[string]string) (map[string]string, error) {
	out := map[string]string{}
	for f, v := range fixes {
		if f == FieldSkip || !slices.Contains(Fields, f) {
			return nil, badRequest("There is no field called " + f + ".")
		}
		v = strings.TrimSpace(v)
		if utf8.RuneCountInString(v) > maxFixLength {
			return nil, badRequest(f + " is too long.")
		}
		out[f] = v
	}
	return out, nil
}

func (h *Handler) addByHand(ctx context.Context, school, user int64, audience string, fields map[string]string) (int32, error) {
	if !validAudience(audience) {
		return 0, badRequest("Choose students, teachers or parents.")
	}
	fixes, err := cleanFixes(fields)
	if err != nil {
		return 0, err
	}
	if p := PersonFrom(nil, nil, fixes); p.First == "" || p.Last == "" {
		return 0, badRequest("Give the person's first and last name.")
	}
	var n int32
	err = h.inTx(ctx, func(q *dbgen.Queries) error {
		id, err := openOrStart(ctx, q, school, user, audience)
		if err != nil {
			return err
		}
		if n, err = q.NextRosterRowNumber(ctx, id); err != nil {
			return fmt.Errorf("next row: %w", err)
		}
		if err := q.AddRosterImportRow(ctx, dbgen.AddRosterImportRowParams{ImportID: id, N: n, Raw: []byte("[]"), Fixes: asJSON(fixes)}); err != nil {
			return fmt.Errorf("add the row: %w", err)
		}
		return q.AddRosterImportRowCount(ctx, id)
	})
	return n, err
}

// openOrStart is the open import a row added by hand joins, or a new one for it.
func openOrStart(ctx context.Context, q *dbgen.Queries, school, user int64, audience string) (int64, error) {
	open, err := q.OpenRosterImport(ctx, school)
	if err == nil {
		if open.Audience != audience {
			return 0, refusal{http.StatusConflict, "import_open", fmt.Sprintf("Finish or replace the open import of %s first.", open.Audience)}
		}
		if _, err := q.RosterImportForUpdate(ctx, dbgen.RosterImportForUpdateParams{ID: open.ID, SchoolID: school}); err != nil {
			return 0, fmt.Errorf("lock the import: %w", err)
		}
		return open.ID, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return 0, fmt.Errorf("open import: %w", err)
	}
	id, err := q.CreateRosterImport(ctx, dbgen.CreateRosterImportParams{
		SchoolID: school, Audience: audience, FileName: handFileName, Columns: []byte("[]"), Detected: []byte("[]"),
		CreatedBy: pgtype.Int8{Int64: user, Valid: true},
	})
	if err != nil {
		return 0, fmt.Errorf("start an import: %w", err)
	}
	return id, nil
}

// locked is the open import, locked for this transaction and read.
func locked(ctx context.Context, q *dbgen.Queries, school, id int64) (importRead, error) {
	imp, err := q.RosterImportForUpdate(ctx, dbgen.RosterImportForUpdateParams{ID: id, SchoolID: school})
	if errors.Is(err, pgx.ErrNoRows) {
		return importRead{}, errNoOpenImport
	}
	if err != nil {
		return importRead{}, fmt.Errorf("lock the import: %w", err)
	}
	return readImport(ctx, q, imp)
}

func (h *Handler) mapColumns(ctx context.Context, school, id int64, mapping []string, reset bool) error {
	return h.inTx(ctx, func(q *dbgen.Queries) error {
		read, err := locked(ctx, q, school, id)
		if err != nil {
			return err
		}
		if reset {
			mapping = read.detected
		}
		if !ValidMapping(mapping, len(read.columns)) {
			return badRequest("Map each column to one field; a field can be filled from one column only.")
		}
		return q.SetRosterImportMapping(ctx, dbgen.SetRosterImportMappingParams{ID: id, Mapping: asJSON(mapping)})
	})
}

func (h *Handler) fix(ctx context.Context, school, id int64, n int, typed map[string]string) (string, error) {
	fixes, err := cleanFixes(typed)
	if err != nil {
		return "", err
	}
	var status string
	err = h.inTx(ctx, func(q *dbgen.Queries) error {
		read, err := locked(ctx, q, school, id)
		if err != nil {
			return err
		}
		r, ok := read.pending(int32(n))
		if !ok {
			return refusal{http.StatusNotFound, "not_found", "That row is no longer waiting to be imported."}
		}
		merged := map[string]string{}
		for f, v := range r.fixes {
			merged[f] = v
		}
		for f, v := range fixes {
			merged[f] = v
		}
		if _, err := q.SetRosterRowFixes(ctx, dbgen.SetRosterRowFixesParams{ImportID: id, N: r.N, Fixes: asJSON(merged)}); err != nil {
			return fmt.Errorf("save the fix: %w", err)
		}
		again, err := readImport(ctx, q, read.imp)
		if err != nil {
			return err
		}
		fixed, _ := again.pending(r.N)
		status = fixed.status
		return nil
	})
	return status, err
}

func (h *Handler) remove(ctx context.Context, school, id int64, ns []int32) (map[string]any, error) {
	var removed, errs int32
	err := h.inTx(ctx, func(q *dbgen.Queries) error {
		read, err := locked(ctx, q, school, id)
		if err != nil {
			return err
		}
		for _, n := range ns {
			r, ok := read.pending(n)
			if !ok {
				continue
			}
			if _, err := q.RemoveRosterRow(ctx, dbgen.RemoveRosterRowParams{ImportID: id, N: n}); err != nil {
				return fmt.Errorf("remove row %d: %w", n, err)
			}
			removed++
			if r.status != StatusReady {
				errs++
			}
		}
		if err := q.CountRosterImport(ctx, dbgen.CountRosterImportParams{ID: id, Errors: errs}); err != nil {
			return fmt.Errorf("count: %w", err)
		}
		return completeIfDone(ctx, q, read.imp)
	})
	return map[string]any{"removed": removed, "detail": fmt.Sprintf("Removed %s from this import.", plural(int(removed), "row"))}, err
}

// completeIfDone finishes an import with no row left that could be imported; rows still missing a name are errors.
func completeIfDone(ctx context.Context, q *dbgen.Queries, imp dbgen.RosterImport) error {
	read, err := readImport(ctx, q, imp)
	if err != nil {
		return err
	}
	var missing int32
	for _, r := range read.rows {
		if r.State != "pending" {
			continue
		}
		if r.status != StatusMissing {
			return nil
		}
		missing++
	}
	if err := q.CountRosterImport(ctx, dbgen.CountRosterImportParams{ID: imp.ID, Errors: missing}); err != nil {
		return fmt.Errorf("count: %w", err)
	}
	return q.CompleteRosterImport(ctx, imp.ID)
}

func plural(n int, one string) string {
	if n == 1 {
		return "1 " + one
	}
	return fmt.Sprintf("%d %ss", n, one)
}

func (h *Handler) importSelected(ctx context.Context, school, id int64, user identity.User, ns []int32) (map[string]any, error) {
	if len(ns) == 0 {
		return nil, badRequest("Tick the rows you want to import.")
	}
	var done, skipped int
	var audience string
	// Invitation emails go once the import is saved.
	send := func() {}
	var noClass left
	// Read before the transaction begins, so the import never holds two connections.
	mayInvite := h.mayInvite(ctx, school, user)
	streams, err := schoollearners.Streams(ctx, h.pool, school)
	if err != nil {
		return nil, fmt.Errorf("school streams: %w", err)
	}
	err = h.inTx(ctx, func(q *dbgen.Queries) error {
		read, err := locked(ctx, q, school, id)
		if err != nil {
			return err
		}
		audience = read.imp.Audience
		var ready []row
		for _, n := range ns {
			if r, ok := read.pending(n); ok && r.status == StatusReady {
				ready = append(ready, r)
			} else {
				skipped++
			}
		}
		if audience == AudienceStudents {
			done, noClass, err = addLearners(ctx, q, school, read.imp.ID, ready, streams)
		} else {
			done, send, err = h.invitePeople(ctx, q, school, user, read.imp, ready, mayInvite)
		}
		if err != nil {
			return err
		}
		if err := q.CountRosterImport(ctx, dbgen.CountRosterImportParams{ID: id, Imported: int32(done)}); err != nil {
			return fmt.Errorf("count: %w", err)
		}
		return completeIfDone(ctx, q, read.imp)
	})
	if err != nil {
		return nil, err
	}
	send()
	detail := fmt.Sprintf("Imported %s.", plural(done, strings.TrimSuffix(audience, "s")))
	if skipped > 0 {
		detail += fmt.Sprintf(" %s still need fixing first.", plural(skipped, "row"))
	}
	detail += noClass.say(done)
	return map[string]any{"imported": done, "skipped": skipped, "no_class": noClass.learners, "detail": detail}, nil
}

var classWords = regexp.MustCompile(`[^a-z0-9]+`)

// classKey lets "P4A", "p4 a" and "Primary 4A" name the same class (and "S2" "Senior 2").
func classKey(title string) string {
	t := strings.ToLower(title)
	t = strings.ReplaceAll(t, "primary", "p")
	t = strings.ReplaceAll(t, "senior", "s")
	return classWords.ReplaceAllString(t, "")
}

func newLearnerEmail() (string, error) {
	b := make([]byte, 8)
	if _, err := rand.Read(b); err != nil {
		return "", fmt.Errorf("random address: %w", err)
	}
	return "learner-" + hex.EncodeToString(b) + "@" + LearnerEmailDomain, nil
}

// addLearners makes each ready row the school's learner, in the class the file names when the school has one, and says
// who is left in none.
func addLearners(ctx context.Context, q *dbgen.Queries, school, imp int64, ready []row, streams []schoollearners.Stream) (int, left, error) {
	var noClass left
	if len(ready) == 0 {
		return 0, noClass, nil
	}
	country, err := q.SchoolCountry(ctx, school)
	if err != nil {
		return 0, noClass, fmt.Errorf("school country: %w", err)
	}
	classes, err := q.SchoolClassTitles(ctx, school)
	if err != nil {
		return 0, noClass, fmt.Errorf("school classes: %w", err)
	}
	byKey := map[string]int64{}
	for _, c := range classes {
		if _, seen := byKey[classKey(c.Title)]; !seen {
			byKey[classKey(c.Title)] = c.ID
		}
	}
	for _, r := range ready {
		learner, err := addLearner(ctx, q, school, country, r.person)
		if err != nil {
			return 0, noClass, fmt.Errorf("row %d: %w", r.N, err)
		}
		into := classesFor(r.person.Class, streams, byKey)
		if len(into) == 0 {
			noClass.add(r.person.Class)
		}
		for _, class := range into {
			if err := q.EnrolImportedLearner(ctx, dbgen.EnrolImportedLearnerParams{ClassID: class, StudentID: learner}); err != nil {
				return 0, noClass, fmt.Errorf("enrol row %d: %w", r.N, err)
			}
		}
		if err := q.MarkRosterRowImported(ctx, dbgen.MarkRosterRowImportedParams{ImportID: imp, N: r.N, PersonID: pgtype.Int8{Int64: learner, Valid: true}}); err != nil {
			return 0, noClass, fmt.Errorf("mark row %d: %w", r.N, err)
		}
		// A number no network answers is left out: the school adds one before it asks the parent to pay.
		if phone, _, ok := momo.Number(country, r.person.Phone); ok {
			if err := q.KeepParentPhone(ctx, dbgen.KeepParentPhoneParams{SchoolID: school, LearnerID: learner, Phone: phone}); err != nil {
				return 0, noClass, fmt.Errorf("keep the parent's number of row %d: %w", r.N, err)
			}
		}
	}
	return len(ready), noClass, nil
}

func addLearner(ctx context.Context, q *dbgen.Queries, school int64, country string, p Person) (int64, error) {
	email, err := newLearnerEmail()
	if err != nil {
		return 0, err
	}
	birth := pgtype.Date{}
	if t, ok := p.ISOBirthDate(); ok {
		birth = pgtype.Date{Time: t, Valid: true}
	}
	learner, err := q.CreateImportedLearner(ctx, dbgen.CreateImportedLearnerParams{Email: email, FullName: p.FullName(), CountryCode: country, DateOfBirth: birth})
	if err != nil {
		return 0, fmt.Errorf("create the learner: %w", err)
	}
	if err := q.AddImportedLearnerProfile(ctx, dbgen.AddImportedLearnerProfileParams{UserID: learner, Admission: p.Admission, SchoolID: pgtype.Int8{Int64: school, Valid: true}}); err != nil {
		return 0, fmt.Errorf("learner profile: %w", err)
	}
	if err := q.AddImportedLearnerMembership(ctx, dbgen.AddImportedLearnerMembershipParams{SchoolID: school, UserID: learner}); err != nil {
		return 0, fmt.Errorf("learner membership: %w", err)
	}
	return learner, nil
}

// invitePeople invites each ready teacher or parent by email, as the school's own invitations do (only a verified
// school and leader may), and names those new to Maple as the roster has them. The emails go when send is called.
func (h *Handler) invitePeople(ctx context.Context, q *dbgen.Queries, school int64, user identity.User, imp dbgen.RosterImport, ready []row, allowed error) (int, func(), error) {
	send := func() {}
	if len(ready) == 0 {
		return 0, send, nil
	}
	if allowed != nil {
		return 0, send, allowed
	}
	emails := make([]string, 0, len(ready))
	for _, r := range ready {
		emails = append(emails, r.person.Email)
	}
	invited, schoolName, err := h.schools.InviteOn(ctx, q, school, emails, inviteRoles[imp.Audience])
	if err != nil {
		return 0, send, fmt.Errorf("invite: %w", err)
	}
	byEmail := map[string]int64{}
	for _, who := range invited {
		byEmail[strings.ToLower(who.Email)] = who.ID
	}
	for _, r := range ready {
		id, ok := byEmail[r.person.Email]
		if !ok {
			continue
		}
		if err := q.NameInvitedPerson(ctx, dbgen.NameInvitedPersonParams{ID: id, FullName: r.person.FullName()}); err != nil {
			return 0, send, fmt.Errorf("name row %d: %w", r.N, err)
		}
		if err := q.MarkRosterRowImported(ctx, dbgen.MarkRosterRowImportedParams{ImportID: imp.ID, N: r.N, PersonID: pgtype.Int8{Int64: id, Valid: true}}); err != nil {
			return 0, send, fmt.Errorf("mark row %d: %w", r.N, err)
		}
	}
	role := roles.One(inviteRoles[imp.Audience])
	send = func() {
		for _, who := range invited {
			h.invites.SendInvite(ctx, who, schoolName, role)
		}
	}
	return len(invited), send, nil
}

func (h *Handler) mayInvite(ctx context.Context, school int64, user identity.User) error {
	if user.Role == "admin" {
		return nil
	}
	userOK, err := h.schools.UserVerified(ctx, user.ID)
	if err != nil {
		return fmt.Errorf("check user verification: %w", err)
	}
	schoolOK, err := h.schools.SchoolVerified(ctx, school)
	if err != nil {
		return fmt.Errorf("check school verification: %w", err)
	}
	if !userOK || !schoolOK {
		return refusal{http.StatusForbidden, "verification_required", institutions.CheckWaiting(userOK)}
	}
	return nil
}
