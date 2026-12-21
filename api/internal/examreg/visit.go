package examreg

// The visit in person (Edwin's mockup 17): the day's appointments at a centre, and what its staff check when a candidate
// comes: that they are here, that their original documents were seen, that they are the person who applied, and the
// guardian's signature. Only a candidate with every check is marked verified, which is still not official registration.

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	// photoKey is the one document with no original to see: the photograph is matched with the person instead.
	photoKey = "photo"
	// A signature is drawn on a sheet this size, whatever the screen's.
	signatureW, signatureH = 600, 240
	maxStrokes             = 60
	maxStrokePoints        = 3000
	maxSignedAs            = 40

	// visitDay is the East African day of a slot s, and visitDays the school's applications with one.
	visitDay  = `(s.starts_at AT TIME ZONE 'Africa/Kampala')::date`
	visitDays = `FROM exam_registration_applications a JOIN exam_appointment_slots s ON s.id = a.slot_id WHERE a.school_id = $1 AND a.status = ANY($2)`
)

// onVisitDay is an application that is, or was, seen at its appointment.
var onVisitDay = []string{stScheduled, stMissed, stVerified, stOfficialWait, stOfficial, stUnsuccessful}

// atVisit is an application whose visit is still being checked.
var atVisit = []string{stScheduled, stMissed}

type original struct {
	Key   string `json:"key"`
	Label string `json:"label"`
	Seen  bool   `json:"seen"`
}

type signatureOnFile struct {
	Name         string          `json:"name"`
	Relationship string          `json:"relationship"`
	Strokes      json.RawMessage `json:"strokes"`
	SignedAt     time.Time       `json:"signed_at"`
}

// visitChecks is what the centre has checked, and the board's evidence it holds.
type visitChecks struct {
	CheckedInAt       *time.Time       `json:"checked_in_at"`
	Originals         []original       `json:"originals"`
	IdentityMatchedAt *time.Time       `json:"identity_matched_at"`
	Signature         *signatureOnFile `json:"signature"`
	// Ready is whether every check is made, so the candidate can be marked verified.
	Ready    bool      `json:"ready"`
	Evidence *document `json:"evidence"`
	// by is who checked the candidate in, for the slip.
	by string
}

type visitRow struct {
	Application application `json:"application"`
	Visit       visitChecks `json:"visit"`
}

// left names the checks still to make, in the order the page has them.
func (v visitChecks) left() []string {
	out := []string{}
	if v.CheckedInAt == nil {
		out = append(out, "check the candidate in")
	}
	if slices.ContainsFunc(v.Originals, func(o original) bool { return !o.Seen }) {
		out = append(out, "see every original document")
	}
	if v.IdentityMatchedAt == nil {
		out = append(out, "match the candidate's identity")
	}
	if v.Signature == nil {
		out = append(out, "take the signature")
	}
	return out
}

// checksFor is each application's visit, in the same order.
func checksFor(ctx context.Context, db dbgen.DBTX, apps []application) ([]visitRow, error) {
	ids := make([]int64, len(apps))
	for i, a := range apps {
		ids[i] = a.ID
	}
	kept, err := keptChecks(ctx, db, ids)
	if err != nil {
		return nil, err
	}
	evidence, err := evidenceFor(ctx, db, ids)
	if err != nil {
		return nil, err
	}
	out := make([]visitRow, len(apps))
	for i, a := range apps {
		k := kept[a.ID]
		v := k.checks
		v.Originals = originalsOf(a, k.seen)
		v.Evidence = evidence[a.ID]
		v.Ready = len(v.left()) == 0
		out[i] = visitRow{Application: a, Visit: v}
	}
	return out, nil
}

type keptCheck struct {
	checks visitChecks
	seen   []string
}

func keptChecks(ctx context.Context, db dbgen.DBTX, ids []int64) (map[int64]keptCheck, error) {
	rows, err := db.Query(ctx, `SELECT c.application_id, c.checked_in_at, COALESCE(u.full_name, ''), c.originals, c.identity_matched_at, c.signature,
			c.signed_name, c.signed_relationship, c.signed_at
		FROM exam_visit_checks c LEFT JOIN accounts_user u ON u.id = c.checked_in_by WHERE c.application_id = ANY($1)`, ids)
	if err != nil {
		return nil, fmt.Errorf("visit checks: %w", err)
	}
	defer rows.Close()
	out := map[int64]keptCheck{}
	for rows.Next() {
		var app int64
		var k keptCheck
		var strokes json.RawMessage
		var name, relationship string
		var signedAt *time.Time
		if err := rows.Scan(&app, &k.checks.CheckedInAt, &k.checks.by, &k.seen, &k.checks.IdentityMatchedAt, &strokes, &name, &relationship, &signedAt); err != nil {
			return nil, fmt.Errorf("visit checks: %w", err)
		}
		if signedAt != nil {
			k.checks.Signature = &signatureOnFile{Name: name, Relationship: relationship, Strokes: strokes, SignedAt: *signedAt}
		}
		out[app] = k
	}
	return out, rows.Err()
}

// originalsOf is the documents whose originals the candidate brings: the ones they sent, except their photograph.
func originalsOf(a application, seen []string) []original {
	out := []original{}
	for _, d := range a.docSpecs {
		sent := slices.ContainsFunc(a.Documents, func(x document) bool { return x.Key == d.Key })
		if d.Key != photoKey && (d.Required || sent) {
			out = append(out, original{Key: d.Key, Label: d.Label, Seen: slices.Contains(seen, d.Key)})
		}
	}
	return out
}

// visits is GET /schools/{school}/exam-visits/?day=2027-02-17: a day's appointments, the earliest first. Without a day
// it is today, or the next day somebody comes when nobody does today.
func (h *Handler) visits(w http.ResponseWriter, r *http.Request) {
	_, school, ok := h.staff(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	today := time.Now().In(eat).Format(time.DateOnly)
	day := r.URL.Query().Get("day")
	if day == "" {
		if err := h.pool.QueryRow(ctx, `SELECT COALESCE(to_char(min(`+visitDay+`), 'YYYY-MM-DD'), $3::text) `+visitDays+` AND `+visitDay+` >= $3::text::date`,
			school, onVisitDay, today).Scan(&day); err != nil {
			fail(w, r, fmt.Errorf("next visit: %w", err))
			return
		}
	} else if _, err := time.Parse(time.DateOnly, day); err != nil {
		fail(w, r, bad("Dates are YYYY-MM-DD."))
		return
	}
	var previous, next *string
	if err := h.pool.QueryRow(ctx, `SELECT to_char(max(`+visitDay+`) FILTER (WHERE `+visitDay+` < $3::text::date), 'YYYY-MM-DD'),
			to_char(min(`+visitDay+`) FILTER (WHERE `+visitDay+` > $3::text::date), 'YYYY-MM-DD') `+visitDays, school, onVisitDay, day).Scan(&previous, &next); err != nil {
		fail(w, r, fmt.Errorf("days with visits: %w", err))
		return
	}
	apps, err := loadAll(ctx, h.pool, `a.school_id = $1 AND a.status = ANY($2) AND `+visitDay+` = $3::text::date ORDER BY s.starts_at, a.id`, school, onVisitDay, day)
	if err != nil {
		fail(w, r, err)
		return
	}
	rows, err := checksFor(ctx, h.pool, apps)
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"today": today, "day": day, "previous_day": previous, "next_day": next, "appointments": rows})
}

// visitOf is one of the school's applications with its visit.
func visitOf(ctx context.Context, db dbgen.DBTX, app, school int64) (visitRow, error) {
	a, err := load(ctx, db, `a.id = $1 AND a.school_id = $2 AND a.status = ANY($3)`, app, school, onVisitDay)
	if err != nil {
		return visitRow{}, err
	}
	rows, err := checksFor(ctx, db, []application{a})
	if err != nil {
		return visitRow{}, err
	}
	return rows[0], nil
}

func (h *Handler) visit(w http.ResponseWriter, r *http.Request) {
	_, school, ok := h.staff(w, r)
	if ok {
		h.writeVisit(w, r, http.StatusOK, school)
	}
}

func (h *Handler) writeVisit(w http.ResponseWriter, r *http.Request, status int, school int64) {
	v, err := visitOf(r.Context(), h.pool, pathID(r, "app"), school)
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, status, v)
}

// visitIn is the checks being made; the ones left out stay as they are.
type visitIn struct {
	CheckedIn       *bool     `json:"checked_in"`
	Originals       *[]string `json:"originals"`
	IdentityMatched *bool     `json:"identity_matched"`
	// Signature is a new signature, or null to take it again.
	Signature json.RawMessage `json:"signature"`
}

type signatureIn struct {
	Name         string  `json:"name"`
	Relationship string  `json:"relationship"`
	Strokes      [][]int `json:"strokes"`
}

// signed reads the signature sent: nil when none is, or when it is being taken again.
func (in visitIn) signed() (*signatureIn, error) {
	if len(in.Signature) == 0 || bytes.Equal(bytes.TrimSpace(in.Signature), []byte("null")) {
		return nil, nil
	}
	unread := bad("The signature couldn't be read.")
	var x signatureIn
	if err := json.Unmarshal(in.Signature, &x); err != nil {
		return nil, unread
	}
	x.Name, x.Relationship = strings.TrimSpace(x.Name), strings.TrimSpace(x.Relationship)
	if x.Name == "" || x.Relationship == "" || len([]rune(x.Name)) > maxDetail || len([]rune(x.Relationship)) > maxSignedAs {
		return nil, bad("Give the name of who signs, and what they are to the candidate.")
	}
	points := 0
	for _, line := range x.Strokes {
		if len(line) < 4 || len(line)%2 != 0 {
			return nil, unread
		}
		for i := 0; i < len(line); i += 2 {
			if line[i] < 0 || line[i] > signatureW || line[i+1] < 0 || line[i+1] > signatureH {
				return nil, unread
			}
		}
		points += len(line) / 2
	}
	if points == 0 {
		return nil, bad("Sign in the box first.")
	}
	if len(x.Strokes) > maxStrokes || points > maxStrokePoints {
		return nil, bad("That signature is too long. Clear the box and sign again.")
	}
	return &x, nil
}

// setVisitChecks is PUT /schools/{school}/exam-applications/{app}/visit/: the checks the centre has made so far.
func (h *Handler) setVisitChecks(w http.ResponseWriter, r *http.Request) {
	u, school, ok := h.staff(w, r)
	var in visitIn
	if !ok || !decode(w, r, &in) {
		return
	}
	sign, err := in.signed()
	if err != nil {
		fail(w, r, err)
		return
	}
	app := pathID(r, "app")
	ctx := r.Context()
	err = pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT 1 FROM exam_registration_applications WHERE id = $1 AND school_id = $2 FOR UPDATE`, app, school); err != nil {
			return fmt.Errorf("lock: %w", err)
		}
		v, err := visitOf(ctx, tx, app, school)
		if err != nil {
			return err
		}
		if err := in.allowed(v, sign); err != nil {
			return err
		}
		return keepChecks(ctx, tx, app, u.ID, in, sign)
	})
	if err != nil {
		fail(w, r, err)
		return
	}
	h.writeVisit(w, r, http.StatusOK, school)
}

// allowed refuses a check on a visit that is over, on a candidate who isn't here, or of a document they never sent.
func (in visitIn) allowed(v visitRow, sign *signatureIn) error {
	if !slices.Contains(atVisit, v.Application.Status) {
		return conflict("This visit is finished, so its checks can't be changed.")
	}
	here := v.Visit.CheckedInAt != nil
	if in.CheckedIn != nil {
		here = *in.CheckedIn
	}
	if !here && (in.Originals != nil || in.IdentityMatched != nil || sign != nil) {
		return conflict("Check the candidate in first.")
	}
	if in.Originals == nil {
		return nil
	}
	for _, key := range *in.Originals {
		if !slices.ContainsFunc(v.Visit.Originals, func(o original) bool { return o.Key == key }) {
			return bad("That isn't one of the candidate's documents.")
		}
	}
	return nil
}

// keepChecks stores the checks sent. One made again keeps when it was first made, and who made it.
func keepChecks(ctx context.Context, tx pgx.Tx, app, by int64, in visitIn, sign *signatureIn) error {
	if _, err := tx.Exec(ctx, `INSERT INTO exam_visit_checks (application_id) VALUES ($1) ON CONFLICT DO NOTHING`, app); err != nil {
		return fmt.Errorf("visit: %w", err)
	}
	if _, err := tx.Exec(ctx, `UPDATE exam_visit_checks SET updated_at = now(),
			checked_in_at = CASE WHEN $3::boolean IS NULL THEN checked_in_at WHEN $3::boolean THEN COALESCE(checked_in_at, now()) END,
			checked_in_by = CASE WHEN $3::boolean IS NULL THEN checked_in_by WHEN $3::boolean THEN COALESCE(checked_in_by, $2::bigint) END,
			originals = COALESCE($4::text[], originals),
			identity_matched_at = CASE WHEN $5::boolean IS NULL THEN identity_matched_at WHEN $5::boolean THEN COALESCE(identity_matched_at, now()) END,
			identity_matched_by = CASE WHEN $5::boolean IS NULL THEN identity_matched_by WHEN $5::boolean THEN COALESCE(identity_matched_by, $2::bigint) END
		WHERE application_id = $1`, app, by, in.CheckedIn, in.Originals, in.IdentityMatched); err != nil {
		return fmt.Errorf("checks: %w", err)
	}
	if len(in.Signature) == 0 {
		return nil
	}
	if sign == nil {
		if _, err := tx.Exec(ctx, `UPDATE exam_visit_checks SET signature = NULL, signed_name = '', signed_relationship = '', signed_at = NULL,
			witnessed_by = NULL WHERE application_id = $1`, app); err != nil {
			return fmt.Errorf("signature: %w", err)
		}
		return nil
	}
	strokes, err := json.Marshal(sign.Strokes)
	if err != nil {
		return fmt.Errorf("signature: %w", err)
	}
	if _, err := tx.Exec(ctx, `UPDATE exam_visit_checks SET signature = $2::jsonb, signed_name = $3, signed_relationship = $4, signed_at = now(),
		witnessed_by = $5 WHERE application_id = $1`, app, string(strokes), sign.Name, sign.Relationship, by); err != nil {
		return fmt.Errorf("signature: %w", err)
	}
	return nil
}

// visitDone refuses to mark a candidate verified while a check is left.
func visitDone(ctx context.Context, tx pgx.Tx, app, school int64) error {
	v, err := visitOf(ctx, tx, app, school)
	if err != nil {
		return err
	}
	if left := v.Visit.left(); len(left) > 0 {
		return conflict("Before marking the candidate verified, " + strings.Join(left, ", ") + ".")
	}
	return nil
}

func checkedIn(ctx context.Context, tx pgx.Tx, app int64) (bool, error) {
	var here bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM exam_visit_checks WHERE application_id = $1 AND checked_in_at IS NOT NULL)`, app).Scan(&here); err != nil {
		return false, fmt.Errorf("checked in: %w", err)
	}
	return here, nil
}

// notHere refuses to call a visit missed when the candidate was checked in.
func notHere(ctx context.Context, tx pgx.Tx, app int64) error {
	here, err := checkedIn(ctx, tx, app)
	if err != nil {
		return err
	}
	if here {
		return conflict("The candidate is checked in, so the visit wasn't missed.")
	}
	return nil
}

// leaveDoor clears the check-in when a visit moves to another time; what was already seen stays.
func leaveDoor(ctx context.Context, tx pgx.Tx, app int64) error {
	if _, err := tx.Exec(ctx, `UPDATE exam_visit_checks SET checked_in_at = NULL, checked_in_by = NULL, updated_at = now() WHERE application_id = $1`, app); err != nil {
		return fmt.Errorf("check-in: %w", err)
	}
	return nil
}
