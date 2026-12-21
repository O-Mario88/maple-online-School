package examreg

// Exam centre setup (Edwin's mockup 15): everything a school keeps about its examination centre for one sitting, and
// sending it to Maple. Maple alone verifies the centre, its venues and its documents.

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

// externalCategory is the board's word for the candidates a centre takes from outside its own classes.
const externalCategory = "private"

// certificateKey is the centre's registration certificate. A centre whose certificate Maple has read, and which is
// valid when the papers start, isn't asked for it again.
const certificateKey = "certificate"

type setupExam struct {
	Code  string `json:"code"`
	Name  string `json:"name"`
	Board string `json:"board"`
	// Years are the sittings Maple keeps the board's requirements for.
	Years []int `json:"years"`
}

type setupCentre struct {
	School       int64  `json:"school"`
	Name         string `json:"name"`
	CentreNumber string `json:"centre_number"`
	District     string `json:"district"`
	Country      string `json:"country"`
	Verified     bool   `json:"verified"`
	External     bool   `json:"external"`
}

type setupWindow struct {
	ClosesOn string  `json:"closes_on"`
	StartsOn *string `json:"starts_on"`
	// EndsOn is the day of the last paper on the timetable Maple recorded.
	EndsOn *string `json:"ends_on"`
}

type setupFees struct {
	Board      int64 `json:"board_ugx"`
	Inspection int64 `json:"inspection_ugx"`
	Annex      int64 `json:"annex_ugx"`
}

type setupOffer struct {
	Rooms        *int     `json:"rooms"`
	RoomCapacity *int     `json:"room_capacity"`
	Capacity     int      `json:"capacity"`
	Taken        int      `json:"taken"`
	Charge       int64    `json:"centre_charge_ugx"`
	RegisterBy   *string  `json:"register_by"`
	Practicals   []string `json:"practical_subjects"`
}

type setupVenue struct {
	ID       int64  `json:"id"`
	Code     string `json:"code"`
	Name     string `json:"name"`
	Kind     string `json:"kind"`
	Hall     string `json:"hall"`
	Address  string `json:"address"`
	Places   int    `json:"places"`
	Verified bool   `json:"verified"`
}

type setupFile struct {
	ID         int64     `json:"id"`
	Name       string    `json:"file_name"`
	Mime       string    `json:"mime_type"`
	Size       int       `json:"size_bytes"`
	Status     string    `json:"status"`
	Note       string    `json:"note"`
	UploadedAt time.Time `json:"uploaded_at"`
}

type setupDocument struct {
	docSpec
	File *setupFile `json:"file"`
}

type setupVisit struct {
	Kind     string    `json:"kind"`
	Venue    *int64    `json:"venue"`
	StartsAt time.Time `json:"starts_at"`
}

type setupSubmission struct {
	Status      string     `json:"status"`
	Note        string     `json:"note"`
	SubmittedAt time.Time  `json:"submitted_at"`
	DecidedAt   *time.Time `json:"decided_at"`
}

type centreSetup struct {
	Centre     *setupCentre     `json:"centre"`
	Exams      []setupExam      `json:"exams"`
	Exam       string           `json:"exam"`
	Year       int              `json:"year"`
	Window     *setupWindow     `json:"window"`
	Fees       *setupFees       `json:"fees"`
	Offer      *setupOffer      `json:"offer"`
	Venues     []setupVenue     `json:"venues"`
	Documents  []setupDocument  `json:"documents"`
	Visits     []setupVisit     `json:"visits"`
	Submission *setupSubmission `json:"submission"`
	// Missing is what the school still has to do before it can send the centre to Maple, in its own words.
	Missing []string `json:"missing"`
}

// setup is GET /schools/{school}/exam-centre/setup/?exam=&year=. Without a sitting it is the first the centre can set up.
func (h *Handler) setup(w http.ResponseWriter, r *http.Request) {
	_, school, ok := h.staff(w, r)
	if !ok {
		return
	}
	year := 0
	if v := r.URL.Query().Get("year"); v != "" {
		n, err := strconv.Atoi(v)
		if err != nil {
			fail(w, r, bad("Give the year of the sitting."))
			return
		}
		year = n
	}
	var out centreSetup
	err := pgx.BeginTxFunc(r.Context(), h.pool, pgx.TxOptions{AccessMode: pgx.ReadOnly}, func(tx pgx.Tx) error {
		var err error
		out, err = loadSetup(r.Context(), tx, school, strings.ToUpper(r.URL.Query().Get("exam")), year)
		return err
	})
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func loadSetup(ctx context.Context, tx pgx.Tx, school int64, exam string, year int) (centreSetup, error) {
	s := centreSetup{Exams: []setupExam{}, Venues: []setupVenue{}, Documents: []setupDocument{}, Visits: []setupVisit{}, Missing: []string{}}
	c := setupCentre{School: school}
	err := tx.QueryRow(ctx, `SELECT i.name, COALESCE(c.centre_number, ''), p.district, COALESCE(NULLIF(p.country, ''), n.name, ''),
		       c.verified_at IS NOT NULL, c.external
		FROM network_exam_centres c JOIN network_profiles p USING (school_id) JOIN institutions_institution i ON i.id = c.school_id
		LEFT JOIN curriculum_country n ON n.code = i.country_code WHERE c.school_id = $1`, school).
		Scan(&c.Name, &c.CentreNumber, &c.District, &c.Country, &c.Verified, &c.External)
	if errors.Is(err, pgx.ErrNoRows) {
		return s, nil
	}
	if err != nil {
		return s, fmt.Errorf("the centre: %w", err)
	}
	s.Centre = &c
	if s.Exams, err = setupExams(ctx, tx, school); err != nil {
		return s, err
	}
	if !s.choose(exam, year) {
		return s, nil
	}
	for _, part := range []func(context.Context, pgx.Tx) error{s.loadSitting, s.loadOffer, s.loadVenues, s.loadDocuments, s.loadVisits, s.loadSubmission} {
		if err := part(ctx, tx); err != nil {
			return s, err
		}
	}
	s.Missing = s.stillNeeded()
	return s, nil
}

func setupExams(ctx context.Context, tx pgx.Tx, school int64) ([]setupExam, error) {
	rows, err := tx.Query(ctx, `SELECT t.code, t.name, t.board,
		       COALESCE(array_agg(q.exam_year::int ORDER BY q.exam_year) FILTER (WHERE q.id IS NOT NULL), '{}')
		FROM network_exam_centres c JOIN national_exam_types t ON t.code = ANY(c.exams)
		LEFT JOIN national_exam_requirements q ON q.exam_code = t.code AND q.active AND q.candidate_category = $2
		WHERE c.school_id = $1 GROUP BY t.code, t.name, t.board ORDER BY min(t.sort)`, school, externalCategory)
	if err != nil {
		return nil, fmt.Errorf("its examinations: %w", err)
	}
	list, err := pgx.CollectRows(rows, pgx.RowToStructByPos[setupExam])
	if err != nil {
		return nil, fmt.Errorf("its examinations: %w", err)
	}
	return nonNil(list), nil
}

// choose settles the sitting to show, and whether there is one Maple keeps requirements for.
func (s *centreSetup) choose(exam string, year int) bool {
	for _, e := range s.Exams {
		if (exam != "" && e.Code != exam) || (exam == "" && len(e.Years) == 0) {
			continue
		}
		s.Exam = e.Code
		if len(e.Years) == 0 {
			return false
		}
		s.Year = e.Years[len(e.Years)-1]
		for _, y := range e.Years {
			if y == year {
				s.Year = y
			}
		}
		return true
	}
	if exam == "" && len(s.Exams) > 0 {
		s.Exam = s.Exams[0].Code
	}
	return false
}

func (s *centreSetup) loadSitting(ctx context.Context, tx pgx.Tx) error {
	var win setupWindow
	var fees setupFees
	var docs []docSpec
	var certified bool
	err := tx.QueryRow(ctx, `SELECT to_char(COALESCE(q.late_closes_on, q.closes_on), 'YYYY-MM-DD'), to_char(q.exams_start_on, 'YYYY-MM-DD'),
		       (SELECT to_char(max(p.sits_on), 'YYYY-MM-DD') FROM national_exam_papers p WHERE p.exam_code = q.exam_code AND p.exam_year = q.exam_year),
		       q.board_fee_ugx, q.centre_inspection_fee_ugx, q.annex_fee_ugx, q.centre_documents,
		       EXISTS (SELECT 1 FROM network_exam_centres c WHERE c.school_id = $4 AND COALESCE(q.exams_start_on, q.closes_on) BETWEEN c.valid_from AND c.valid_until)
		FROM national_exam_requirements q WHERE q.exam_code = $1 AND q.exam_year = $2 AND q.candidate_category = $3 AND q.active`,
		s.Exam, s.Year, externalCategory, s.Centre.School).Scan(&win.ClosesOn, &win.StartsOn, &win.EndsOn, &fees.Board, &fees.Inspection, &fees.Annex, &docs, &certified)
	if err != nil {
		return fmt.Errorf("the sitting: %w", err)
	}
	s.Window, s.Fees = &win, &fees
	for _, d := range docs {
		if d.Key == certificateKey && certified {
			continue
		}
		s.Documents = append(s.Documents, setupDocument{docSpec: d})
	}
	return nil
}

func (s *centreSetup) loadOffer(ctx context.Context, tx pgx.Tx) error {
	var o setupOffer
	err := tx.QueryRow(ctx, `SELECT o.rooms, o.room_capacity, o.capacity, o.centre_charge_ugx, to_char(o.register_by, 'YYYY-MM-DD'), o.practical_subjects,
		       (SELECT count(*) FROM exam_registration_applications a WHERE a.school_id = o.school_id AND a.exam_code = o.exam_code
		          AND a.exam_year = o.exam_year AND a.status = ANY($4))::int
		FROM exam_centre_offers o WHERE o.school_id = $1 AND o.exam_code = $2 AND o.exam_year = $3`,
		s.Centre.School, s.Exam, s.Year, holdsPlace).Scan(&o.Rooms, &o.RoomCapacity, &o.Capacity, &o.Charge, &o.RegisterBy, &o.Practicals, &o.Taken)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("its places: %w", err)
	}
	s.Offer = &o
	return nil
}

func (s *centreSetup) loadVenues(ctx context.Context, tx pgx.Tx) error {
	rows, err := tx.Query(ctx, `SELECT v.id, v.code, v.name, v.kind, v.hall, v.address, COALESCE(p.places, 0), v.verified_at IS NOT NULL
		FROM exam_sitting_centres v LEFT JOIN exam_offer_venues p ON p.sitting_centre_id = v.id AND p.exam_code = $2 AND p.exam_year = $3
		WHERE v.school_id = $1 ORDER BY v.kind <> 'main', v.code, v.id`, s.Centre.School, s.Exam, s.Year)
	if err != nil {
		return fmt.Errorf("its venues: %w", err)
	}
	list, err := pgx.CollectRows(rows, pgx.RowToStructByPos[setupVenue])
	if err != nil {
		return fmt.Errorf("its venues: %w", err)
	}
	s.Venues = nonNil(list)
	return nil
}

func (s *centreSetup) loadDocuments(ctx context.Context, tx pgx.Tx) error {
	rows, err := tx.Query(ctx, `SELECT doc_key, id, file_name, mime_type, size_bytes, status, review_note, created_at
		FROM exam_centre_documents WHERE school_id = $1 AND exam_code = $2 AND exam_year = $3 AND status <> 'replaced'`, s.Centre.School, s.Exam, s.Year)
	if err != nil {
		return fmt.Errorf("its documents: %w", err)
	}
	files := map[string]*setupFile{}
	var key string
	var f setupFile
	if _, err := pgx.ForEachRow(rows, []any{&key, &f.ID, &f.Name, &f.Mime, &f.Size, &f.Status, &f.Note, &f.UploadedAt}, func() error {
		kept := f
		files[key] = &kept
		return nil
	}); err != nil {
		return fmt.Errorf("its documents: %w", err)
	}
	for i := range s.Documents {
		s.Documents[i].File = files[s.Documents[i].Key]
	}
	return nil
}

func (s *centreSetup) loadVisits(ctx context.Context, tx pgx.Tx) error {
	rows, err := tx.Query(ctx, `SELECT kind, sitting_centre_id, starts_at FROM exam_centre_visits
		WHERE school_id = $1 AND exam_code = $2 AND exam_year = $3 ORDER BY starts_at, id`, s.Centre.School, s.Exam, s.Year)
	if err != nil {
		return fmt.Errorf("its inspections: %w", err)
	}
	list, err := pgx.CollectRows(rows, pgx.RowToStructByPos[setupVisit])
	if err != nil {
		return fmt.Errorf("its inspections: %w", err)
	}
	s.Visits = nonNil(list)
	return nil
}

func (s *centreSetup) loadSubmission(ctx context.Context, tx pgx.Tx) error {
	var x setupSubmission
	err := tx.QueryRow(ctx, `SELECT status, note, submitted_at, decided_at FROM exam_centre_submissions
		WHERE school_id = $1 AND exam_code = $2 AND exam_year = $3 ORDER BY id DESC LIMIT 1`, s.Centre.School, s.Exam, s.Year).
		Scan(&x.Status, &x.Note, &x.SubmittedAt, &x.DecidedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("what it sent Maple: %w", err)
	}
	s.Submission = &x
	return nil
}

func (s *centreSetup) stillNeeded() []string {
	need := []string{}
	if len(s.Venues) == 0 {
		need = append(need, "Add your sitting centre.")
	}
	// A centre takes candidates only once verified, so its first submission has no places yet.
	if s.Centre.Verified {
		need = append(need, s.placesNeeded()...)
	}
	for _, d := range s.Documents {
		switch {
		case d.File == nil && d.Required:
			need = append(need, fmt.Sprintf("Upload the document: %s.", d.Label))
		case d.File != nil && d.File.Status == "rejected":
			need = append(need, fmt.Sprintf("Replace the document: %s.", d.Label))
		}
	}
	for _, v := range s.Visits {
		if v.Kind == "inspection" {
			return need
		}
	}
	return append(need, "Propose a date for the inspection.")
}

func (s *centreSetup) placesNeeded() []string {
	if s.Offer == nil || s.Offer.Capacity == 0 {
		return []string{"Set your rooms and how many candidates each seats."}
	}
	shared := 0
	for _, v := range s.Venues {
		shared += v.Places
	}
	if shared == s.Offer.Capacity {
		return nil
	}
	return []string{fmt.Sprintf("Share all %s places among your sitting centres (%s so far).", grouped(s.Offer.Capacity), grouped(shared))}
}

// grouped writes a count with its thousands apart.
func grouped(n int) string {
	text := strconv.Itoa(n)
	for i := len(text) - 3; i > 0; i -= 3 {
		text = text[:i] + "," + text[i:]
	}
	return text
}

// submitSetup is POST /schools/{school}/exam-centre/submissions/: the centre goes to Maple once nothing is missing.
func (h *Handler) submitSetup(w http.ResponseWriter, r *http.Request) {
	u, school, ok := h.staff(w, r)
	var in sitting
	if !ok || !decode(w, r, &in) {
		return
	}
	ctx := r.Context()
	var id int64
	err := pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		if err := lockSetup(ctx, tx, school, &in, true); err != nil {
			return err
		}
		s, err := loadSetup(ctx, tx, school, in.Exam, in.Year)
		if err != nil {
			return err
		}
		if len(s.Missing) > 0 {
			return conflict(strings.Join(s.Missing, " "))
		}
		if err := tx.QueryRow(ctx, `INSERT INTO exam_centre_submissions (school_id, exam_code, exam_year, submitted_by)
			VALUES ($1, $2, $3, $4) RETURNING id`, school, in.Exam, in.Year, u.ID).Scan(&id); err != nil {
			return fmt.Errorf("submission: %w", err)
		}
		return nil
	})
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"id": id, "status": "submitted"})
}

// sitting names the examination and year a change is for.
type sitting struct {
	Exam string `json:"exam"`
	Year int    `json:"year"`
}

// lockSetup holds the school's centre while one part of it changes, and checks the sitting is one it can set up. With
// settled, the change waits while Maple is checking what the school sent.
func lockSetup(ctx context.Context, tx pgx.Tx, school int64, in *sitting, settled bool) error {
	in.Exam = strings.ToUpper(strings.TrimSpace(in.Exam))
	var offered, waiting bool
	err := tx.QueryRow(ctx, `SELECT $2 = ANY(c.exams) AND EXISTS (SELECT 1 FROM national_exam_requirements q WHERE q.exam_code = $2
		         AND q.exam_year = $3 AND q.candidate_category = $4 AND q.active),
		       EXISTS (SELECT 1 FROM exam_centre_submissions s WHERE s.school_id = c.school_id AND s.exam_code = $2 AND s.exam_year = $3 AND s.status = 'submitted')
		FROM network_exam_centres c WHERE c.school_id = $1 FOR UPDATE OF c`, school, in.Exam, in.Year, externalCategory).Scan(&offered, &waiting)
	if errors.Is(err, pgx.ErrNoRows) {
		return conflict("Add the examinations your school is a centre for on your School Profile first.")
	}
	if err != nil {
		return fmt.Errorf("the centre: %w", err)
	}
	if !offered {
		return bad("Choose one of your centre's examinations and an open sitting.")
	}
	if settled && waiting {
		return conflict("Maple is checking your centre. You can change this once it answers.")
	}
	return nil
}
