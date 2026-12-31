package command

// Maple Command's AI-assisted Trust, Safety & Teacher Verification Queue: the teacher applications Maple screened
// (command_teacher_screenings) with the AI pre-screen's checks, quality score, safeguarding screening, documents and
// every decision on them, then the applications made on Maple itself (teacher_applications), whose checks are the
// documents they uploaded. The tiles count the queue; the change in applications since last month is brought
// forward (maple_brought_forward, page "trust-queue").

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/site"
)

const (
	trustQueuePath        = "/api/v1/command/trust-queue/"
	TrustQueueForwardPage = "trust-queue"
	// mapleRefPrefix marks an application made on Maple: "TA-000042" is account 42's.
	mapleRefPrefix = "TA-"
)

type ScreeningCheck struct {
	Label string `json:"label"`
	State string `json:"state"`
}

type QueueDocument struct {
	Title string `json:"title"`
	File  string `json:"file"`
	// Stored says whether Maple keeps the file; screened applications kept only their checks.
	Stored bool `json:"stored"`
	// Opened says a Maple administrator has opened a stored file.
	Opened bool `json:"opened"`
}

type QueueDecision struct {
	Action   string `json:"action"`
	Note     string `json:"note"`
	Override bool   `json:"override"`
	By       string `json:"by"`
	At       string `json:"at"`
}

// MapleApplication is what an application made on Maple adds: its account and the form's codes.
type MapleApplication struct {
	UserID   int64    `json:"user_id"`
	Country  string   `json:"country"`
	Subjects []string `json:"subjects"`
	Levels   []string `json:"levels"`
}

type QueueApplication struct {
	Ref          string           `json:"ref"`
	Name         string           `json:"name"`
	Country      string           `json:"country"`
	Flag         string           `json:"flag"`
	Subjects     string           `json:"subjects"`
	Level        string           `json:"level"`
	Photo        *string          `json:"photo"`
	Checks       []ScreeningCheck `json:"checks"`
	Score        int32            `json:"score"`
	Safeguarding string           `json:"safeguarding"`
	Status       string           `json:"status"`
	SubmittedAt  string           `json:"submitted_at"`
	// Read is the AI's full read where Maple kept it.
	Read       json.RawMessage   `json:"read"`
	Documents  []QueueDocument   `json:"documents"`
	History    []QueueDecision   `json:"history"`
	AssignedTo string            `json:"assigned_to"`
	Maple      *MapleApplication `json:"maple"`
}

type QueueFigures struct {
	Total   int64 `json:"total"`
	Ready   int64 `json:"ready"`
	Review  int64 `json:"review"`
	Flagged int64 `json:"flagged"`
}

type QueueChanges struct {
	// Total is the change in applications since last month, in percent.
	Total int64 `json:"total"`
}

type TrustQueuePage struct {
	AsOf         string             `json:"as_of"`
	Applications []QueueApplication `json:"applications"`
	Figures      QueueFigures       `json:"figures"`
	Changes      QueueChanges       `json:"changes"`
}

func (h *Handler) trustQueue(w http.ResponseWriter, r *http.Request) {
	q := dbgen.New(h.pool)
	fwd, err := q.MapleBroughtForward(r.Context(), TrustQueueForwardPage)
	if err != nil {
		fail(w, "trust queue", fmt.Errorf("brought forward: %w", err))
		return
	}
	page, err := trustQueueOf(r.Context(), q)
	if err != nil {
		fail(w, "trust queue", err)
		return
	}
	if err := h.withQueuePhotos(r.Context(), page.Applications); err != nil {
		fail(w, "trust queue", err)
		return
	}
	page.Changes.Total = forwardFrom(fwd).get("change:total", allPeriods)
	page.AsOf = h.now().In(eat).Format(time.DateOnly)
	httpx.WriteJSON(w, http.StatusOK, page)
}

// withQueuePhotos gives each application made on Maple the photo its teacher put on it.
func (h *Handler) withQueuePhotos(ctx context.Context, apps []QueueApplication) error {
	users := []int64{}
	for _, a := range apps {
		if a.Maple != nil {
			users = append(users, a.Maple.UserID)
		}
	}
	links, err := h.applicantPhotos(ctx, users)
	if err != nil {
		return err
	}
	for i, a := range apps {
		if link, ok := links[maple(a.Maple)]; ok && a.Photo == nil {
			apps[i].Photo = &link
		}
	}
	return nil
}

// maple is the teacher behind an application made on Maple, or 0 for a screened one.
func maple(m *MapleApplication) int64 {
	if m == nil {
		return 0
	}
	return m.UserID
}

func trustQueueOf(ctx context.Context, q *dbgen.Queries) (TrustQueuePage, error) {
	screened, err := screenedApplications(ctx, q)
	if err != nil {
		return TrustQueuePage{}, err
	}
	made, err := mapleApplications(ctx, q)
	if err != nil {
		return TrustQueuePage{}, err
	}
	page := TrustQueuePage{Applications: append(screened, made...)}
	for _, a := range page.Applications {
		page.Figures.Add(a.Status)
	}
	return page, nil
}

// Add counts an application in the tiles as the queue's tabs do: info requests and escalations are in review.
func (f *QueueFigures) Add(status string) {
	switch status {
	case "ready":
		f.Ready++
	case "review", "info", "escalated":
		f.Review++
	case "flagged":
		f.Flagged++
	default:
		return
	}
	f.Total++
}

func screenedApplications(ctx context.Context, q *dbgen.Queries) ([]QueueApplication, error) {
	rows, err := q.TeacherScreenings(ctx)
	if err != nil {
		return nil, fmt.Errorf("screenings: %w", err)
	}
	docs, err := q.ScreeningDocuments(ctx)
	if err != nil {
		return nil, fmt.Errorf("screening documents: %w", err)
	}
	decisions, err := q.ScreeningDecisions(ctx)
	if err != nil {
		return nil, fmt.Errorf("screening decisions: %w", err)
	}
	docsOf := map[int64][]QueueDocument{}
	for _, d := range docs {
		docsOf[d.ScreeningID] = append(docsOf[d.ScreeningID], QueueDocument{Title: d.Title, File: d.FileName})
	}
	historyOf := map[int64][]QueueDecision{}
	for _, d := range decisions {
		historyOf[d.ScreeningID] = append(historyOf[d.ScreeningID], QueueDecision{
			Action: d.Action, Note: d.Note, Override: d.Override, By: d.ByName, At: d.DecidedAt.Time.UTC().Format(time.RFC3339),
		})
	}
	out := make([]QueueApplication, 0, len(rows))
	for _, s := range rows {
		var checks []ScreeningCheck
		if err := json.Unmarshal(s.Checks, &checks); err != nil {
			return nil, fmt.Errorf("screening %s checks: %w", s.Ref, err)
		}
		a := QueueApplication{
			Ref: s.Ref, Name: s.Name, Country: s.Country, Flag: s.Flag, Subjects: s.Subjects, Level: s.Level, Checks: checks,
			Score: s.Score, Safeguarding: s.Safeguarding, Status: s.Status, SubmittedAt: s.SubmittedAt.Time.UTC().Format(time.RFC3339),
			Read: rawOrNull(s.AiRead), Documents: orEmpty(docsOf[s.ID]), History: orEmpty(historyOf[s.ID]), AssignedTo: s.AssignedName,
		}
		if site.ValidAssetKey(s.PhotoKey) {
			u := site.AssetURL(s.PhotoKey)
			a.Photo = &u
		}
		out = append(out, a)
	}
	return out, nil
}

func rawOrNull(b []byte) json.RawMessage {
	if len(b) == 0 {
		return json.RawMessage("null")
	}
	return b
}

// mapleStatus is where an application made on Maple sits in the queue.
var mapleStatus = map[string]string{"submitted": "review", "approved": "approved", "declined": "rejected"}

// mapleDocumentTitles names the kinds of document an application made on Maple carries.
var mapleDocumentTitles = map[string]string{
	"government_id": "National ID / Passport", "academic": "Academic Certificates", "teaching_license": "Teaching License (if required)", "other": "Other Document",
}

// documentChecks are an application made on Maple's checks: the documents a person must look at, and any missing. kinds
// says for each kind sent whether all of it has been opened: a paper nobody has looked at isn't a check passed.
func documentChecks(kinds map[string]bool) []ScreeningCheck {
	check := func(kind, present, missing, missingState string) ScreeningCheck {
		opened, sent := kinds[kind]
		switch {
		case !sent:
			return ScreeningCheck{Label: missing, State: missingState}
		case !opened:
			return ScreeningCheck{Label: present + " not checked yet", State: "warn"}
		}
		return ScreeningCheck{Label: present, State: "ok"}
	}
	return []ScreeningCheck{
		check("government_id", "Government ID", "No government ID", "fail"),
		check("academic", "Academic certificate", "No academic certificate", "fail"),
		check("teaching_license", "Teaching license", "No teaching license", "warn"),
	}
}

type mapleAnswers struct {
	Country  string   `json:"country"`
	Subjects []string `json:"subjects"`
	Levels   []string `json:"levels"`
}

func mapleApplications(ctx context.Context, q *dbgen.Queries) ([]QueueApplication, error) {
	rows, err := q.MapleTeacherApplications(ctx)
	if err != nil {
		return nil, fmt.Errorf("applications: %w", err)
	}
	if len(rows) == 0 {
		return []QueueApplication{}, nil
	}
	users := make([]int64, 0, len(rows))
	for _, a := range rows {
		users = append(users, a.UserID)
	}
	docs, err := q.MapleApplicationDocuments(ctx, users)
	if err != nil {
		return nil, fmt.Errorf("application documents: %w", err)
	}
	docsOf := map[int64][]QueueDocument{}
	kindsOf := map[int64]map[string]bool{}
	for _, d := range docs {
		docsOf[d.UserID] = append(docsOf[d.UserID], QueueDocument{Title: mapleDocumentTitles[d.Kind], File: d.FileName, Stored: true, Opened: d.Opened})
		if kindsOf[d.UserID] == nil {
			kindsOf[d.UserID] = map[string]bool{}
		}
		before, sent := kindsOf[d.UserID][d.Kind]
		kindsOf[d.UserID][d.Kind] = d.Opened && (before || !sent)
	}
	out := make([]QueueApplication, 0, len(rows))
	for _, a := range rows {
		var ans mapleAnswers
		if err := json.Unmarshal(a.Answers, &ans); err != nil {
			return nil, fmt.Errorf("application %d answers: %w", a.UserID, err)
		}
		country := strings.ToUpper(strings.TrimSpace(ans.Country))
		out = append(out, QueueApplication{
			Ref: fmt.Sprintf("%s%06d", mapleRefPrefix, a.UserID), Name: a.FullName, Country: country, Flag: country,
			Subjects: strings.Join(ans.Subjects, ", "), Level: strings.Join(ans.Levels, ", "), Checks: documentChecks(kindsOf[a.UserID]),
			Safeguarding: "clear", Status: mapleStatus[a.Status], SubmittedAt: a.SubmittedAt.Time.UTC().Format(time.RFC3339),
			Read: json.RawMessage("null"), Documents: orEmpty(docsOf[a.UserID]), History: []QueueDecision{},
			Maple: &MapleApplication{UserID: a.UserID, Country: country, Subjects: orEmpty(ans.Subjects), Levels: orEmpty(ans.Levels)},
		})
	}
	return out, nil
}
