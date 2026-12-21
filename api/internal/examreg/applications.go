package examreg

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const maxSubjects = 20

// appRow is an application as both sides read it.
const appSelect = `
	SELECT a.id, a.learner_id, u.full_name, a.school_id, i.name, a.exam_code, a.exam_year, a.status, a.draft_step,
	       a.personal, a.academic, a.subjects, a.guardian, a.school_note, a.requirement_id, q.version, q.board_fee_ugx, q.registration_fee_ugx,
	       COALESCE(o.centre_charge_ugx, 0), q.documents, COALESCE(a.evidence_kind, ''), COALESCE(a.evidence_ref, ''),
	       a.confirmed_at, to_char(a.evidence_on, 'YYYY-MM-DD'), a.submitted_at, a.created_at, a.updated_at, a.slot_id,
	       s.starts_at, s.ends_at, COALESCE(s.location, ''), COALESCE(s.office, ''),
	       COALESCE(c.centre_number, ''), v.id, COALESCE(v.code, ''), COALESCE(v.name, ''), COALESCE(v.hall, ''),
	       COALESCE(v.address, ''), COALESCE(v.capacity, 0),
	       a.guardian_consent_requested_at, COALESCE(a.guardian_consent_decision, ''), COALESCE(cu.full_name, ''), a.guardian_consent_at,
	       a.correction_due_at, to_char(COALESCE(q.late_closes_on, q.closes_on), 'YYYY-MM-DD'), to_char(q.exams_start_on, 'YYYY-MM-DD'), q.candidate_category
	FROM exam_registration_applications a
	JOIN accounts_user u ON u.id = a.learner_id
	LEFT JOIN accounts_user cu ON cu.id = a.guardian_consent_by
	JOIN institutions_institution i ON i.id = a.school_id
	JOIN national_exam_requirements q ON q.id = a.requirement_id
	LEFT JOIN exam_centre_offers o ON o.school_id = a.school_id AND o.exam_code = a.exam_code AND o.exam_year = a.exam_year
	LEFT JOIN exam_appointment_slots s ON s.id = a.slot_id
	LEFT JOIN network_exam_centres c ON c.school_id = a.school_id
	LEFT JOIN exam_sitting_centres v ON v.id = a.sitting_centre_id`

type application struct {
	ID          int64  `json:"id"`
	Reference   string `json:"reference"`
	Learner     int64  `json:"learner"`
	LearnerName string `json:"learner_name"`
	School      int64  `json:"school"`
	SchoolName  string `json:"school_name"`
	// CentreNumber is the board's number for the school's centre; Sitting the venue the candidate sits at, when chosen.
	CentreNumber string          `json:"centre_number"`
	Sitting      *sittingCentre  `json:"sitting"`
	Exam         string          `json:"exam"`
	Year         int             `json:"year"`
	Status       string          `json:"status"`
	NextParty    string          `json:"next_party"`
	NextAction   string          `json:"next_action"`
	Official     bool            `json:"official"`
	DraftStep    string          `json:"draft_step"`
	Personal     json.RawMessage `json:"personal"`
	Academic     json.RawMessage `json:"academic"`
	Subjects     []string        `json:"subjects"`
	Guardian     json.RawMessage `json:"guardian"`
	// GuardianConsent is a linked parent's answer, which only they can give.
	GuardianConsent guardianConsent `json:"guardian_consent"`
	SchoolNote      string          `json:"school_note"`
	Requirement     map[string]any  `json:"requirement"`
	Fees            map[string]any  `json:"fees"`
	Documents       []document      `json:"documents"`
	Missing         []string        `json:"missing_documents"`
	Evidence        map[string]any  `json:"evidence"`
	Appointment     map[string]any  `json:"appointment"`
	// CorrectionDueAt is when the school asked for the correction by, while one is asked for.
	CorrectionDueAt *time.Time `json:"correction_due_at"`
	SubmittedAt     *time.Time `json:"submitted_at"`
	CreatedAt       time.Time  `json:"created_at"`
	UpdatedAt       time.Time  `json:"updated_at"`
	docSpecs        []docSpec
	slot            *int64
	// The booked visit, as the appointment pass prints it.
	visitStarts, visitEnds     *time.Time
	visitLocation, visitOffice string
}

// sittingCentre is a venue a centre's candidates sit at: the centre itself or its annex, with the board's code.
type sittingCentre struct {
	ID       int64  `json:"id"`
	Code     string `json:"code"`
	Name     string `json:"name"`
	Hall     string `json:"hall"`
	Address  string `json:"address"`
	Capacity int    `json:"capacity"`
}

type document struct {
	ID       int64     `json:"id"`
	Key      string    `json:"key"`
	FileName string    `json:"file_name"`
	MimeType string    `json:"mime_type"`
	Size     int64     `json:"size_bytes"`
	Status   string    `json:"status"`
	Note     string    `json:"note"`
	At       time.Time `json:"at"`
}

func reference(exam string, year int, id int64) string {
	return fmt.Sprintf("EX-%05d", id)
}

func scanApp(row pgx.Row) (application, error) {
	var a application
	var reqID int64
	var version int
	var boardFee, registrationFee, charge int64
	var kind, ref string
	var confirmed *time.Time
	var venueID *int64
	var venue sittingCentre
	var consentAsked, consentAt *time.Time
	var consentDecision, consentBy, closesOn string
	var examsStart, evidenceOn *string
	var category string
	err := row.Scan(&a.ID, &a.Learner, &a.LearnerName, &a.School, &a.SchoolName, &a.Exam, &a.Year, &a.Status, &a.DraftStep,
		&a.Personal, &a.Academic, &a.Subjects, &a.Guardian, &a.SchoolNote, &reqID, &version, &boardFee, &registrationFee, &charge, &a.docSpecs,
		&kind, &ref, &confirmed, &evidenceOn, &a.SubmittedAt, &a.CreatedAt, &a.UpdatedAt, &a.slot, &a.visitStarts, &a.visitEnds, &a.visitLocation, &a.visitOffice,
		&a.CentreNumber, &venueID, &venue.Code, &venue.Name, &venue.Hall, &venue.Address, &venue.Capacity,
		&consentAsked, &consentDecision, &consentBy, &consentAt, &a.CorrectionDueAt, &closesOn, &examsStart, &category)
	if errors.Is(err, pgx.ErrNoRows) {
		return a, errNotFound
	}
	if err != nil {
		return a, fmt.Errorf("application: %w", err)
	}
	a.Reference = reference(a.Exam, a.Year, a.ID)
	a.GuardianConsent = consentOf(consentAsked, consentDecision, consentBy, consentAt)
	if venueID != nil {
		venue.ID = *venueID
		a.Sitting = &venue
	}
	a.NextParty, a.NextAction, a.Official = nextParty(a.Status), nextAction[a.Status], a.Status == stOfficial
	a.Requirement = map[string]any{"id": reqID, "version": version, "documents": a.docSpecs,
		"registration_closes_on": closesOn, "exams_start_on": examsStart, "category": category}
	a.Fees = map[string]any{"board_fee_ugx": boardFee, "registration_fee_ugx": registrationFee,
		"examination_fee_ugx": boardFee - registrationFee, "centre_charge_ugx": charge, "total_ugx": boardFee + charge}
	if a.Official {
		a.Evidence = map[string]any{"kind": kind, "ref": ref, "confirmed_at": confirmed, "on": evidenceOn}
	}
	if a.visitStarts != nil {
		a.Appointment = map[string]any{"slot": a.slot, "starts_at": a.visitStarts, "ends_at": a.visitEnds,
			"location": a.visitLocation, "office": a.visitOffice,
			"bring": "Your original documents and this application's reference."}
	}
	return a, nil
}

// load is one application with its documents, as the learner or the school reads it.
func load(ctx context.Context, db dbgen.DBTX, where string, args ...any) (application, error) {
	a, err := scanApp(db.QueryRow(ctx, appSelect+" WHERE "+where, args...))
	if err != nil {
		return a, err
	}
	list := []application{a}
	err = attachDocuments(ctx, db, list)
	return list[0], err
}

// loadAll is every application the query finds, each with its documents.
func loadAll(ctx context.Context, db dbgen.DBTX, where string, args ...any) ([]application, error) {
	rows, err := db.Query(ctx, appSelect+" WHERE "+where, args...)
	if err != nil {
		return nil, fmt.Errorf("applications: %w", err)
	}
	defer rows.Close()
	list := []application{}
	for rows.Next() {
		a, err := scanApp(rows)
		if err != nil {
			return nil, err
		}
		list = append(list, a)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("applications: %w", err)
	}
	return list, attachDocuments(ctx, db, list)
}

// attachDocuments gives each application its current documents, and which the sitting asks for are still missing.
func attachDocuments(ctx context.Context, db dbgen.DBTX, list []application) error {
	ids := make([]int64, len(list))
	for i := range list {
		ids[i] = list[i].ID
	}
	rows, err := db.Query(ctx, `SELECT application_id, id, doc_key, file_name, mime_type, size_bytes, status, review_note, created_at
		FROM exam_application_documents WHERE application_id = ANY($1) AND doc_key <> $2 AND status <> 'replaced' ORDER BY id`, ids, evidenceKey)
	if err != nil {
		return fmt.Errorf("documents: %w", err)
	}
	defer rows.Close()
	sent := map[int64][]document{}
	for rows.Next() {
		var app int64
		var d document
		if err := rows.Scan(&app, &d.ID, &d.Key, &d.FileName, &d.MimeType, &d.Size, &d.Status, &d.Note, &d.At); err != nil {
			return fmt.Errorf("document: %w", err)
		}
		sent[app] = append(sent[app], d)
	}
	if err := rows.Err(); err != nil {
		return fmt.Errorf("documents: %w", err)
	}
	for i := range list {
		list[i].Documents = nonNil(sent[list[i].ID])
		list[i].Missing = missingDocuments(list[i])
	}
	return nil
}

// missingDocuments names the required documents not sent, or sent back by the school.
func missingDocuments(a application) []string {
	missing := []string{}
	for _, spec := range a.docSpecs {
		if spec.Required && !slices.ContainsFunc(a.Documents, func(d document) bool { return d.Key == spec.Key && d.Status != "rejected" }) {
			missing = append(missing, spec.Label)
		}
	}
	return missing
}

// documentsReady refuses an application still missing a document the sitting asks for (or whose file was rejected).
func (a application) documentsReady() error {
	if len(a.Missing) == 0 {
		return nil
	}
	return bad("Add the required documents first: " + strings.Join(a.Missing, ", ") + ".")
}

// patchDocuments checks the documents when a PATCH moves the draft on to Review.
func patchDocuments(ctx context.Context, db dbgen.DBTX, me, app int64, in patchIn) error {
	if in.DraftStep == nil || *in.DraftStep != stepReview {
		return nil
	}
	a, err := load(ctx, db, "a.id = $1 AND a.learner_id = $2", app, me)
	if errors.Is(err, errNotFound) {
		// The update that follows answers for an application that isn't theirs.
		return nil
	}
	if err != nil {
		return err
	}
	return a.documentsReady()
}

// event records a change of status on the application's timeline.
func event(ctx context.Context, tx pgx.Tx, app int64, from, to string, actor int64, note string) error {
	var prev any
	if from != "" {
		prev = from
	}
	if _, err := tx.Exec(ctx, `INSERT INTO exam_application_events (application_id, from_status, to_status, actor_id, note)
		VALUES ($1, $2, $3, $4, $5)`, app, prev, to, actor, note); err != nil {
		return fmt.Errorf("event: %w", err)
	}
	return nil
}

type createIn struct {
	Exam     string `json:"exam"`
	Year     int    `json:"year"`
	Category string `json:"category"`
	School   int64  `json:"school"`
}

func (h *Handler) create(w http.ResponseWriter, r *http.Request) {
	u, ok := learner(w, r)
	var in createIn
	if !ok || !decode(w, r, &in) {
		return
	}
	in.Exam = strings.ToUpper(in.Exam)
	if in.Category == "" {
		in.Category = "private"
	}
	if !contains(categories, in.Category) || in.School <= 0 {
		fail(w, r, bad("Choose the examination, the year and a centre."))
		return
	}
	ctx := r.Context()
	var id int64
	err := pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		req, _, _, err := liveRequirement(ctx, tx, in.Exam, in.Year, in.Category)
		if err != nil {
			return err
		}
		var live bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM exam_registration_applications
			WHERE learner_id = $1 AND exam_code = $2 AND exam_year = $3 AND NOT status = ANY($4))`, u.ID, in.Exam, in.Year, closed).Scan(&live); err != nil {
			return fmt.Errorf("live application: %w", err)
		}
		if live {
			return conflict("You already have an application for this examination and year.")
		}
		var offers bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM exam_centre_offers o JOIN network_exam_centres c USING (school_id)
			WHERE o.school_id = $1 AND o.exam_code = $2 AND o.exam_year = $3 AND c.verified_at IS NOT NULL AND c.external)`,
			in.School, in.Exam, in.Year).Scan(&offers); err != nil {
			return fmt.Errorf("centre: %w", err)
		}
		if !offers {
			return bad("That school isn't a verified centre for this sitting.")
		}
		if err := tx.QueryRow(ctx, `INSERT INTO exam_registration_applications (learner_id, school_id, exam_code, exam_year, requirement_id)
			VALUES ($1, $2, $3, $4, $5) RETURNING id`, u.ID, in.School, in.Exam, in.Year, req).Scan(&id); err != nil {
			var pg *pgconn.PgError
			if errors.As(err, &pg) && pg.Code == "23505" {
				return conflict("You already have an application for this examination and year.")
			}
			return fmt.Errorf("create: %w", err)
		}
		return event(ctx, tx, id, "", stDraft, u.ID, "Application started.")
	})
	if err != nil {
		fail(w, r, err)
		return
	}
	h.writeApp(w, r, http.StatusCreated, "a.id = $1", id)
}

func (h *Handler) writeApp(w http.ResponseWriter, r *http.Request, status int, where string, args ...any) {
	a, err := load(r.Context(), h.pool, where, args...)
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, status, a)
}

// own is the learner's own application in the path.
func (h *Handler) own(w http.ResponseWriter, r *http.Request) (int64, int64, bool) {
	u, ok := learner(w, r)
	if !ok {
		return 0, 0, false
	}
	return u.ID, pathID(r, "app"), true
}

func (h *Handler) get(w http.ResponseWriter, r *http.Request) {
	me, app, ok := h.own(w, r)
	if ok {
		h.writeApp(w, r, http.StatusOK, "a.id = $1 AND a.learner_id = $2", app, me)
	}
}

func (h *Handler) mine(w http.ResponseWriter, r *http.Request) {
	u, ok := learner(w, r)
	if !ok {
		return
	}
	out, err := loadAll(r.Context(), h.pool, "a.learner_id = $1 ORDER BY a.updated_at DESC, a.id DESC", u.ID)
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"results": out})
}

type patchIn struct {
	DraftStep *string         `json:"draft_step"`
	Personal  json.RawMessage `json:"personal"`
	Academic  json.RawMessage `json:"academic"`
	Subjects  []string        `json:"subjects"`
	Guardian  json.RawMessage `json:"guardian"`
	// SittingCentre is the venue, of the application's own centre, the candidate sits at.
	SittingCentre *int64 `json:"sitting_centre"`
}

func objectOf(raw json.RawMessage) (map[string]any, error) {
	var m map[string]any
	if err := json.Unmarshal(raw, &m); err != nil || m == nil {
		return nil, bad("Personal, academic and guardian details are objects.")
	}
	return m, nil
}

// patch saves the learner's draft as they go, from any device.
func (h *Handler) patch(w http.ResponseWriter, r *http.Request) {
	me, app, ok := h.own(w, r)
	var in patchIn
	if !ok || !decode(w, r, &in) {
		return
	}
	if len(in.Subjects) > maxSubjects {
		fail(w, r, bad("Choose at most 20 subjects."))
		return
	}
	parts := make([]any, 0, 3)
	for i, raw := range []json.RawMessage{in.Personal, in.Academic, in.Guardian} {
		v, err := details(raw, []string{"personal", "school history", "guardian"}[i])
		if err != nil {
			fail(w, r, err)
			return
		}
		parts = append(parts, v)
	}
	store, err := patchSubjects(r.Context(), h.pool, me, app, in)
	if err != nil {
		fail(w, r, err)
		return
	}
	if err := patchDocuments(r.Context(), h.pool, me, app, in); err != nil {
		fail(w, r, err)
		return
	}
	var subjects any
	if store != nil {
		subjects = store
	}
	if in.SittingCentre != nil {
		var ours bool
		if err := h.pool.QueryRow(r.Context(), `SELECT EXISTS (SELECT 1 FROM exam_sitting_centres v
			JOIN exam_registration_applications a ON a.school_id = v.school_id WHERE v.id = $1 AND a.id = $2 AND v.verified_at IS NOT NULL)`,
			*in.SittingCentre, app).Scan(&ours); err != nil {
			fail(w, r, err)
			return
		}
		if !ours {
			fail(w, r, bad("Choose one of your centre's own sitting venues."))
			return
		}
	}
	tag, err := h.pool.Exec(r.Context(), `UPDATE exam_registration_applications SET updated_at = now(),
		draft_step = COALESCE($3, draft_step), personal = personal || COALESCE($4::jsonb, '{}'),
		academic = academic || COALESCE($5::jsonb, '{}'), guardian = guardian || COALESCE($6::jsonb, '{}'), subjects = COALESCE($7, subjects),
		sitting_centre_id = COALESCE($9, sitting_centre_id)
		WHERE id = $1 AND learner_id = $2 AND status = ANY($8)`, app, me, in.DraftStep, parts[0], parts[1], parts[2], subjects,
		editable, in.SittingCentre)
	if err != nil {
		fail(w, r, err)
		return
	}
	if tag.RowsAffected() == 0 {
		h.notEditable(w, r, me, app)
		return
	}
	h.writeApp(w, r, http.StatusOK, "a.id = $1", app)
}

// notEditable answers 404 for an application that isn't the learner's, 409 for one past the stage of changes.
func (h *Handler) notEditable(w http.ResponseWriter, r *http.Request, me, app int64) {
	var exists bool
	if err := h.pool.QueryRow(r.Context(), `SELECT EXISTS (SELECT 1 FROM exam_registration_applications WHERE id = $1 AND learner_id = $2)`, app, me).Scan(&exists); err != nil {
		fail(w, r, err)
		return
	}
	if !exists {
		fail(w, r, errNotFound)
		return
	}
	fail(w, r, conflict("This application can't be changed at this stage."))
}

// lockOwn locks the learner's application for a change of status.
func lockOwn(ctx context.Context, tx pgx.Tx, app, me int64) (string, int64, error) {
	var status string
	var school int64
	err := tx.QueryRow(ctx, `SELECT status, school_id FROM exam_registration_applications WHERE id = $1 AND learner_id = $2 FOR UPDATE`, app, me).Scan(&status, &school)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", 0, errNotFound
	}
	return status, school, err
}

// submitNote keeps on the timeline that the learner declared what they sent is true.
const submitNote = "Declared the information true and correct."

// submit sends the application to the centre once its required documents are there and the window is open. The
// learner declares that what they send is true; the timeline keeps it.
func (h *Handler) submit(w http.ResponseWriter, r *http.Request) {
	me, app, ok := h.own(w, r)
	var in struct {
		Declaration bool `json:"declaration"`
	}
	if !ok || !decode(w, r, &in) {
		return
	}
	if !in.Declaration {
		fail(w, r, bad("Confirm that the information in your application is true and correct."))
		return
	}
	ctx := r.Context()
	err := pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		status, school, err := lockOwn(ctx, tx, app, me)
		if err != nil {
			return err
		}
		if !slices.Contains(editable, status) {
			return conflict("This application has already been sent.")
		}
		a, err := load(ctx, tx, "a.id = $1", app)
		if err != nil {
			return err
		}
		if err := a.documentsReady(); err != nil {
			return err
		}
		var open bool
		if err := tx.QueryRow(ctx, `SELECT current_date BETWEEN opens_on AND COALESCE(late_closes_on, closes_on), guardian_required
			FROM national_exam_requirements WHERE id = (SELECT requirement_id FROM exam_registration_applications WHERE id = $1)`, app).Scan(&open, new(bool)); err != nil {
			return fmt.Errorf("window: %w", err)
		}
		if !open {
			return conflict("The registration window for this sitting isn't open.")
		}
		if err := guardianReady(ctx, tx, app); err != nil {
			return err
		}
		if err := subjectsReady(ctx, tx, app); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `UPDATE exam_registration_applications SET status = $2, submitted_at = now(), correction_due_at = NULL, updated_at = now() WHERE id = $1`, app, stSubmitted); err != nil {
			return fmt.Errorf("submit: %w", err)
		}
		if err := event(ctx, tx, app, status, stSubmitted, me, submitNote); err != nil {
			return err
		}
		return tellSchool(ctx, tx, school, fmt.Sprintf("%s applied to sit %s %d at your centre.", a.LearnerName, a.Exam, a.Year), app)
	})
	if err != nil {
		fail(w, r, err)
		return
	}
	h.writeApp(w, r, http.StatusOK, "a.id = $1", app)
}

// guardianReady checks a parent or guardian's details and consent where the sitting asks for them.
func guardianReady(ctx context.Context, tx pgx.Tx, app int64) error {
	var required, consent bool
	var name string
	if err := tx.QueryRow(ctx, `SELECT q.guardian_required, a.guardian_consent_decision IS NOT DISTINCT FROM 'approved', COALESCE(a.guardian->>'name', '')
		FROM exam_registration_applications a JOIN national_exam_requirements q ON q.id = a.requirement_id WHERE a.id = $1`, app).Scan(&required, &consent, &name); err != nil {
		return fmt.Errorf("guardian: %w", err)
	}
	if required && (!consent || strings.TrimSpace(name) == "") {
		return bad("This sitting needs your parent or guardian's name, and their consent from their own Maple account.")
	}
	return nil
}

// tellSchool notifies the centre's leaders and registrar.
func tellSchool(ctx context.Context, tx pgx.Tx, school int64, body string, app int64) error {
	rows, err := tx.Query(ctx, `SELECT DISTINCT user_id FROM institutions_institutionmembership
		WHERE institution_id = $1 AND status = 'active' AND role = ANY($2)`, school, admissionsRoles())
	if err != nil {
		return fmt.Errorf("school staff: %w", err)
	}
	staff, err := pgx.CollectRows(rows, pgx.RowTo[int64])
	if err != nil {
		return fmt.Errorf("school staff: %w", err)
	}
	q := dbgen.New(tx)
	link := fmt.Sprintf("%s?application=%d", schoolAppsLink, app)
	for _, id := range staff {
		if err := inbox.Notify(ctx, q, id, inbox.Note{Kind: noteKind, Title: "Examination application", Body: body, Link: link}); err != nil {
			return err
		}
	}
	return nil
}

func (h *Handler) withdraw(w http.ResponseWriter, r *http.Request) {
	me, app, ok := h.own(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	err := pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		status, school, err := lockOwn(ctx, tx, app, me)
		if err != nil {
			return err
		}
		if isClosed(status) || status == stOfficial {
			return conflict("This application can't be withdrawn now.")
		}
		if _, err := tx.Exec(ctx, `UPDATE exam_registration_applications SET status = $2, slot_id = NULL, correction_due_at = NULL, updated_at = now() WHERE id = $1`, app, stWithdrawn); err != nil {
			return fmt.Errorf("withdraw: %w", err)
		}
		if err := event(ctx, tx, app, status, stWithdrawn, me, ""); err != nil {
			return err
		}
		if status == stDraft {
			return nil
		}
		return tellSchool(ctx, tx, school, "A learner withdrew their examination application.", app)
	})
	if err != nil {
		fail(w, r, err)
		return
	}
	h.writeApp(w, r, http.StatusOK, "a.id = $1", app)
}

// timeline is every step the application has taken, for its learner.
func (h *Handler) timeline(w http.ResponseWriter, r *http.Request) {
	me, app, ok := h.own(w, r)
	if !ok {
		return
	}
	h.writeTimeline(w, r, "a.id = $1 AND a.learner_id = $2", app, me)
}

func (h *Handler) writeTimeline(w http.ResponseWriter, r *http.Request, where string, args ...any) {
	rows, err := h.pool.Query(r.Context(), `SELECT e.from_status, e.to_status, e.note, e.created_at,
		CASE WHEN e.actor_id = a.learner_id THEN 'learner' ELSE 'school' END
		FROM exam_application_events e JOIN exam_registration_applications a ON a.id = e.application_id
		WHERE `+where+` ORDER BY e.id`, args...)
	if err != nil {
		fail(w, r, err)
		return
	}
	defer rows.Close()
	events := []map[string]any{}
	for rows.Next() {
		var from *string
		var to, note, by string
		var at time.Time
		if err := rows.Scan(&from, &to, &note, &at, &by); err != nil {
			fail(w, r, err)
			return
		}
		events = append(events, map[string]any{"from": from, "to": to, "note": note, "at": at, "by": by})
	}
	if err := rows.Err(); err != nil {
		fail(w, r, err)
		return
	}
	if len(events) == 0 {
		fail(w, r, errNotFound)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"events": events})
}
