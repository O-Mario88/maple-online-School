package subjects

// A family's weekly digest (/p/digest/<token>): opened from WhatsApp or SMS without signing in. The token is the
// only key, so only its hash is stored and a link opens one child's one week and nothing else. It is the child's
// progress as their parent's report reads it (7d), cut to the week: the register, the work a teacher assessed and
// what they wrote, the child's subjects and the term's fees. It never says a child mastered anything; mastery is
// not worked out yet (docs/antigravity-integration.md, D3 to D6).

import (
	"crypto/sha256"
	"errors"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	pathDigest  = "/api/v1/digests/{token}/"
	schoolDays  = 5
	dateLayout  = "2006-01-02"
	digestGone  = "This digest link has expired. Sunday's message will have a new one, or sign in to see every week."
	digestUnset = "This link isn't valid. Open it exactly as it arrived."
	// A family opens its digest a few times a week; more tries than this from one address in a minute are guessing.
	digestAttempts = 30
	digestWindow   = time.Minute
)

// tokenShape is a digest token: 32 random bytes, base64url without padding.
var tokenShape = regexp.MustCompile(`^[A-Za-z0-9_-]{43}$`)

// digestZone is the school day's clock, which a week starts and ends by.
var digestZone = time.FixedZone("EAT", 3*60*60)

// Digest is one child's week.
type Digest struct {
	Learner   Person      `json:"learner"`
	Levels    []string    `json:"levels"`
	Schools   []string    `json:"schools"`
	WeekStart string      `json:"week_start"`
	ExpiresAt time.Time   `json:"expires_at"`
	Days      []DigestDay `json:"days"`
	Assessed  []ChildWork `json:"assessed"`
	Feedback  []Feedback  `json:"feedback"`
	Subjects  []string    `json:"subjects"`
	Fees      *DigestFees `json:"fees"`
	// LearnerPhoto is the child's picture, or null.
	LearnerPhoto *string `json:"learner_photo"`
	// Voice is the newest voice note one of the child's teachers left the family for the week, or null.
	Voice *DigestVoice `json:"voice"`
	// Photos are the newest photos the child's teachers posted of their classes in the week.
	Photos []DigestPhoto `json:"photos"`
	// Competencies are the learning outcomes a teacher last assessed the child at Demonstrating, newest first: the
	// key skills the Skill Tree counts as mastered.
	Competencies []DigestCompetency `json:"competencies"`
	// Marks are the child's mark in each subject for their newest term with marks.
	Marks []DigestMark `json:"marks"`
}

// DigestVoice is a teacher's voice note to the family: a signed link to the recording, and its words.
type DigestVoice struct {
	Teacher      string  `json:"teacher"`
	Role         string  `json:"role"`
	TeacherPhoto *string `json:"teacher_photo"`
	Audio        string  `json:"audio"`
	DurationMs   int32   `json:"duration_ms"`
	Transcript   string  `json:"transcript"`
}

// DigestPhoto is a photo of one of the child's classes.
type DigestPhoto struct {
	Photo   string `json:"photo"`
	Caption string `json:"caption"`
}

// DigestCompetency is a learning outcome the child demonstrated, with its topic and subject.
type DigestCompetency struct {
	Title   string `json:"title"`
	Topic   string `json:"topic"`
	Subject string `json:"subject"`
}

// DigestMark is the child's term mark in a subject, as a percentage.
type DigestMark struct {
	Subject string  `json:"subject"`
	Score   float64 `json:"score"`
}

// DigestDay is a school day's register mark: present, late or absent, or empty when no mark was saved.
type DigestDay struct {
	Date   string `json:"date"`
	Status string `json:"status"`
}

// DigestFees is the child's newest invoice. Balance is what is left after payments and bursaries.
type DigestFees struct {
	Invoice       string `json:"invoice"`
	Term          string `json:"term"`
	Currency      string `json:"currency"`
	TotalMinor    int64  `json:"total_minor"`
	PaidMinor     int64  `json:"paid_minor"`
	CreditedMinor int64  `json:"credited_minor"`
	BalanceMinor  int64  `json:"balance_minor"`
	Status        string `json:"status"`
}

// HashDigestToken is how a token is stored and looked up.
func HashDigestToken(token string) []byte {
	sum := sha256.Sum256([]byte(token))
	return sum[:]
}

func (h *Handler) mountDigest(r chi.Router) {
	r.With(httpx.RateLimit(digestAttempts, digestWindow)).Get(pathDigest, h.digest)
}

func (h *Handler) digest(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Robots-Tag", "noindex, nofollow")
	token := chi.URLParam(r, "token")
	if !tokenShape.MatchString(token) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", digestUnset)
		return
	}
	link, err := h.q.DigestLinkByHash(r.Context(), HashDigestToken(token))
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && !link.Approved) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", digestUnset)
		return
	}
	if err != nil {
		serverError(w, "digest", err)
		return
	}
	if !link.ExpiresAt.Time.After(time.Now()) {
		httpx.WriteError(w, http.StatusGone, "expired", digestGone)
		return
	}
	out, err := h.weekOf(r, link)
	if err != nil {
		serverError(w, "digest", err)
		return
	}
	if err := h.q.OpenDigest(r.Context(), link.ID); err != nil {
		serverError(w, "digest opened", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

// weekOf reads the child's week: their parent's report of them, cut to the week, with the register and fees.
func (h *Handler) weekOf(r *http.Request, link dbgen.DigestLinkByHashRow) (Digest, error) {
	ctx := r.Context()
	report, err := h.childReport(ctx, dbgen.ApprovedChildrenRow{UserID: link.StudentID, FullName: link.StudentName})
	if err != nil {
		return Digest{}, err
	}
	monday := link.WeekStart.Time
	from := time.Date(monday.Year(), monday.Month(), monday.Day(), 0, 0, 0, 0, digestZone)
	to := from.AddDate(0, 0, 7)
	marks, err := h.q.DigestAttendance(ctx, dbgen.DigestAttendanceParams{
		StudentID: link.StudentID, FromDate: link.WeekStart,
		ToDate: pgtype.Date{Time: monday.AddDate(0, 0, schoolDays-1), Valid: true},
	})
	if err != nil {
		return Digest{}, err
	}
	fees, err := h.digestFees(r, link.StudentID)
	if err != nil {
		return Digest{}, err
	}
	out := Digest{
		Learner: report.Learner, Levels: levelNames(report.Context), Schools: nonNil(report.Context.Schools),
		WeekStart: monday.Format(dateLayout), ExpiresAt: link.ExpiresAt.Time,
		Days: schoolWeek(monday, marks), Assessed: []ChildWork{}, Feedback: []Feedback{},
		Subjects: make([]string, 0, len(report.Subjects)), Fees: fees,
	}
	for _, s := range report.Subjects {
		out.Subjects = append(out.Subjects, s.Subject.Name)
	}
	for _, wk := range report.Work {
		if within(wk.AssessedAt, from, to) {
			out.Assessed = append(out.Assessed, wk)
		}
	}
	for _, f := range report.Feedback {
		if within(f.At, from, to) {
			out.Feedback = append(out.Feedback, f)
		}
	}
	if link.StudentPhotoKey != "" {
		photo := siteAsset(link.StudentPhotoKey)
		out.LearnerPhoto = &photo
	}
	if err := h.digestExtras(r, link, &out); err != nil {
		return Digest{}, err
	}
	return out, nil
}

// digestExtras adds what the child's teachers sent for the week (a voice note, class photos), the outcomes they
// demonstrated and their term marks.
func (h *Handler) digestExtras(r *http.Request, link dbgen.DigestLinkByHashRow, out *Digest) error {
	ctx := r.Context()
	monday := link.WeekStart.Time
	voice, err := h.digestVoice(r, link)
	if err != nil {
		return err
	}
	out.Voice = voice
	photos, err := h.q.DigestClassPhotos(ctx, dbgen.DigestClassPhotosParams{
		LearnerID: link.StudentID, FromDate: link.WeekStart,
		ToDate: pgtype.Date{Time: monday.AddDate(0, 0, 6), Valid: true}, MaxPhotos: digestPhotoCount,
	})
	if err != nil {
		return err
	}
	out.Photos = make([]DigestPhoto, 0, len(photos))
	for _, p := range photos {
		if link := h.fileLink(p.MediaID); link != "" {
			out.Photos = append(out.Photos, DigestPhoto{Photo: link, Caption: p.Caption})
		}
	}
	competencies, err := h.q.DigestCompetencies(ctx, link.StudentID)
	if err != nil {
		return err
	}
	out.Competencies = make([]DigestCompetency, 0, len(competencies))
	for _, c := range competencies {
		out.Competencies = append(out.Competencies, DigestCompetency{Title: c.Description, Topic: c.TopicName, Subject: c.SubjectName})
	}
	marks, err := h.q.DigestSubjectMarks(ctx, link.StudentID)
	if err != nil {
		return err
	}
	out.Marks = make([]DigestMark, 0, len(marks))
	for _, m := range marks {
		out.Marks = append(out.Marks, DigestMark{Subject: m.Name, Score: m.Score})
	}
	return nil
}

// digestVoice is the week's newest voice note to the family, or nil when there is none or no link can be signed.
func (h *Handler) digestVoice(r *http.Request, link dbgen.DigestLinkByHashRow) (*DigestVoice, error) {
	v, err := h.q.DigestVoiceNote(r.Context(), dbgen.DigestVoiceNoteParams{LearnerID: link.StudentID, WeekStart: link.WeekStart})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	audio := h.fileLink(v.MediaID)
	if audio == "" {
		return nil, nil
	}
	out := &DigestVoice{Teacher: v.TeacherName, Role: teacherRole(v.LevelName, v.Teaches), Audio: audio,
		DurationMs: v.DurationMs, Transcript: v.Transcript}
	photos, err := h.files.Links(r.Context(), []int64{v.TeacherID})
	if err != nil {
		return nil, err
	}
	if p, ok := photos[v.TeacherID]; ok {
		out.TeacherPhoto = &p
	}
	return out, nil
}

// teacherRole is "S3 Mathematics Teacher": what the teacher teaches the child, at the child's level.
func teacherRole(level, teaches string) string {
	words := strings.TrimSpace(teaches)
	if level != "" && !strings.HasPrefix(words, level) {
		words = strings.TrimSpace(level + " " + words)
	}
	if words == "" {
		return "Teacher"
	}
	return words + " Teacher"
}

// siteAsset is a picture stored with the site's own (site_assets), by its key.
func siteAsset(key string) string {
	return "/api/v1/site/assets/" + key
}

func (h *Handler) digestFees(r *http.Request, student int64) (*DigestFees, error) {
	inv, err := h.q.DigestInvoice(r.Context(), student)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	balance := max(inv.TotalMinor-inv.PaidMinor-inv.CreditedMinor, 0)
	return &DigestFees{Invoice: inv.Number, Term: inv.TermName, Currency: inv.Currency, TotalMinor: inv.TotalMinor,
		PaidMinor: inv.PaidMinor, CreditedMinor: inv.CreditedMinor, BalanceMinor: balance, Status: inv.Status}, nil
}

// schoolWeek is Monday to Friday, each with its mark or none.
func schoolWeek(monday time.Time, marks []dbgen.DigestAttendanceRow) []DigestDay {
	byDate := make(map[string]string, len(marks))
	for _, m := range marks {
		byDate[m.RecordDate.Time.Format(dateLayout)] = m.Status
	}
	days := make([]DigestDay, 0, schoolDays)
	for i := range schoolDays {
		d := monday.AddDate(0, 0, i).Format(dateLayout)
		days = append(days, DigestDay{Date: d, Status: byDate[d]})
	}
	return days
}

func within(at *time.Time, from, to time.Time) bool {
	return at != nil && !at.Before(from) && at.Before(to)
}

func levelNames(c Context) []string {
	names := make([]string, 0, len(c.Levels))
	for _, l := range c.Levels {
		names = append(names, l.Name)
	}
	return names
}

func nonNil(s []string) []string {
	if s == nil {
		return []string{}
	}
	return s
}
