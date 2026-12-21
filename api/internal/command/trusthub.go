package command

// Maple Command › Trust & Safety (GET /api/v1/command/trust/): the teacher applications the AI reviewed, each with
// its eight results, summary and risk, then the applications made on Maple, which a person checks from their
// documents; and the cases on the other five tabs, with the School Network's waiting and reported posts on Reported
// Content. Every figure is what the records count now plus what was brought forward from before them
// (maple_brought_forward, page "trust"), so each moves as admins decide.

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
	trustHubPath = "/api/v1/command/trust/"
	// TrustHubForwardPage is where the hub's figures from before its records are brought forward.
	TrustHubForwardPage = "trust"
	networkRefPrefix    = "NP-"
	reportedContentTab  = "Reported Content"
	teacherTab          = "Teacher Verification"
	mapleNotReviewed    = "Applications made on Maple aren’t reviewed by the AI yet: a person checks the documents."
	networkNotRead      = "The AI hasn’t read this post: a person decides."
	// TeacherTabMeasure is Teacher Verification's count.
	TeacherTabMeasure = "tab:teachers"
)

// TrustTabs are the hub's case tabs, after Teacher Verification, with the measure each count is kept under.
var TrustTabs = []struct{ Name, Measure string }{
	{"Subject Quality", "tab:subject-quality"},
	{"Copyright & IP", "tab:copyright"},
	{"Minor Safeguarding", "tab:minor-safeguarding"},
	{reportedContentTab, "tab:reported-content"},
	{"Appeals", "tab:appeals"},
}

// HubFigureMeasures are the six tiles, in the design's order.
var HubFigureMeasures = []string{"applications", "auto_approved", "needs_review", "high_risk", "quality_flags", "safeguarding"}

type HubResult struct {
	Label string `json:"label"`
	Text  string `json:"text"`
	State string `json:"state"`
	View  bool   `json:"view"`
}

type HubApplication struct {
	Ref           string `json:"ref"`
	AppID         string `json:"app_id"`
	Name          string `json:"name"`
	Email         string `json:"email"`
	Flag          string `json:"flag"`
	City          string `json:"city"`
	Qualification string `json:"qualification"`
	Subjects      string `json:"subjects"`
	Risk          string `json:"risk"`
	Status        string `json:"status"`
	AppliedAt     string `json:"applied_at"`
	// AIMinutes is how long after the application the AI finished; null where the AI didn't review it.
	AIMinutes  *int32            `json:"ai_minutes"`
	Photo      *string           `json:"photo"`
	Checks     []ScreeningCheck  `json:"checks"`
	Results    []HubResult       `json:"results"`
	Summary    string            `json:"summary"`
	Documents  []QueueDocument   `json:"documents"`
	History    []QueueDecision   `json:"history"`
	AssignedTo string            `json:"assigned_to"`
	Maple      *MapleApplication `json:"maple"`
}

type TrustCase struct {
	Ref        string          `json:"ref"`
	Tab        string          `json:"tab"`
	Title      string          `json:"title"`
	Owner      string          `json:"owner"`
	Flag       string          `json:"flag"`
	Signal     string          `json:"signal"`
	Risk       string          `json:"risk"`
	ReportedAt string          `json:"reported_at"`
	Status     string          `json:"status"`
	AI         string          `json:"ai"`
	Note       string          `json:"note"`
	History    []QueueDecision `json:"history"`
	// PostID is the School Network post a Reported Content case is, decided through the network's moderation.
	PostID *int64 `json:"post_id"`
}

type TrustHubPage struct {
	AsOf string `json:"as_of"`
	// Figures are the six tiles; Changes their change, in percent, as it was measured.
	Figures      map[string]int64 `json:"figures"`
	Changes      map[string]int64 `json:"changes"`
	Tabs         map[string]int64 `json:"tabs"`
	Applications []HubApplication `json:"applications"`
	Cases        []TrustCase      `json:"cases"`
}

func (h *Handler) trustHub(w http.ResponseWriter, r *http.Request) {
	q := dbgen.New(h.pool)
	fwd, err := q.MapleBroughtForward(r.Context(), TrustHubForwardPage)
	if err != nil {
		fail(w, "trust hub", fmt.Errorf("brought forward: %w", err))
		return
	}
	page, err := TrustHubOf(r.Context(), q)
	if err != nil {
		fail(w, "trust hub", err)
		return
	}
	if err := h.withHubPhotos(r.Context(), page.Applications); err != nil {
		fail(w, "trust hub", err)
		return
	}
	f := forwardFrom(fwd)
	for _, m := range HubFigureMeasures {
		page.Figures[m] += f.get(m, allPeriods)
		page.Changes[m] = f.get("change:"+m, allPeriods)
	}
	page.Tabs[teacherTab] += f.get(TeacherTabMeasure, allPeriods)
	for _, t := range TrustTabs {
		page.Tabs[t.Name] += f.get(t.Measure, allPeriods)
	}
	page.AsOf = h.now().In(eat).Format(time.DateOnly)
	httpx.WriteJSON(w, http.StatusOK, page)
}

// withHubPhotos gives each application made on Maple the photo its teacher put on it.
func (h *Handler) withHubPhotos(ctx context.Context, apps []HubApplication) error {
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

// TrustHubOf is the hub from its records alone, with what they count.
func TrustHubOf(ctx context.Context, q *dbgen.Queries) (TrustHubPage, error) {
	reviewed, err := hubApplications(ctx, q)
	if err != nil {
		return TrustHubPage{}, err
	}
	made, err := mapleHubApplications(ctx, q)
	if err != nil {
		return TrustHubPage{}, err
	}
	cases, err := trustCases(ctx, q)
	if err != nil {
		return TrustHubPage{}, err
	}
	network, err := networkCases(ctx, q)
	if err != nil {
		return TrustHubPage{}, err
	}
	page := TrustHubPage{Applications: append(reviewed, made...), Cases: append(cases, network...)}
	page.Figures, page.Tabs = HubRecorded(page.Applications, page.Cases)
	page.Changes = map[string]int64{}
	return page, nil
}

// openApplication is an application still waiting for a decision.
func openApplication(status string) bool {
	return status == "ready" || status == "review" || status == "info" || status == "escalated"
}

// openCase is a case nobody has closed.
func openCase(status string) bool {
	return status == "Open" || status == "Needs Review" || status == "Under Investigation"
}

// HubRecorded is what the records count for each tile and tab.
func HubRecorded(apps []HubApplication, cases []TrustCase) (map[string]int64, map[string]int64) {
	figures := map[string]int64{}
	for _, m := range HubFigureMeasures {
		figures[m] = 0
	}
	tabs := map[string]int64{teacherTab: 0}
	for _, t := range TrustTabs {
		tabs[t.Name] = 0
	}
	for _, a := range apps {
		if openApplication(a.Status) {
			figures["applications"]++
			figures["needs_review"]++
			tabs[teacherTab]++
		}
		if a.Risk == "High" || a.Status == "blocked" {
			figures["high_risk"]++
		}
	}
	for _, c := range cases {
		if !openCase(c.Status) {
			continue
		}
		tabs[c.Tab]++
		switch c.Tab {
		case "Subject Quality":
			figures["quality_flags"]++
		case "Minor Safeguarding":
			figures["safeguarding"]++
		}
	}
	return figures, tabs
}

func hubApplications(ctx context.Context, q *dbgen.Queries) ([]HubApplication, error) {
	rows, err := q.HubApplications(ctx)
	if err != nil {
		return nil, fmt.Errorf("hub applications: %w", err)
	}
	decisions, err := q.HubDecisions(ctx)
	if err != nil {
		return nil, fmt.Errorf("hub decisions: %w", err)
	}
	historyOf := map[int64][]QueueDecision{}
	for _, d := range decisions {
		historyOf[d.ApplicationID] = append(historyOf[d.ApplicationID], QueueDecision{
			Action: d.Action, Note: d.Note, Override: d.Override, By: d.ByName, At: d.DecidedAt.Time.UTC().Format(time.RFC3339),
		})
	}
	out := make([]HubApplication, 0, len(rows))
	for _, a := range rows {
		var results []HubResult
		if err := json.Unmarshal(a.Results, &results); err != nil {
			return nil, fmt.Errorf("application %s results: %w", a.Ref, err)
		}
		minutes := a.AiMinutes
		app := HubApplication{
			Ref: a.Ref, AppID: a.AppID, Name: a.Name, Email: a.Email, Flag: a.Flag, City: a.City, Qualification: a.Qualification,
			Subjects: a.Subjects, Risk: a.Risk, Status: a.Status, AppliedAt: a.AppliedAt.Time.UTC().Format(time.RFC3339),
			AIMinutes: &minutes, Checks: hubChecks(results), Results: orEmpty(results), Summary: a.AiSummary,
			Documents: []QueueDocument{}, History: orEmpty(historyOf[a.ID]), AssignedTo: a.AssignedName,
		}
		if site.ValidAssetKey(a.PhotoKey) {
			u := site.AssetURL(a.PhotoKey)
			app.Photo = &u
		}
		out = append(out, app)
	}
	return out, nil
}

// hubChecks are the three results the table's Checks column shows, as the design draws them.
func hubChecks(results []HubResult) []ScreeningCheck {
	out := []ScreeningCheck{}
	for i, r := range results {
		if i == 3 {
			break
		}
		out = append(out, ScreeningCheck{Label: r.Label, State: r.State})
	}
	return out
}

// riskOf is the design's overall read of a set of checks: a failed one is high risk, a warning medium.
func riskOf(checks []ScreeningCheck) string {
	risk := "Low"
	for _, c := range checks {
		switch c.State {
		case "fail":
			return "High"
		case "warn":
			risk = "Medium"
		}
	}
	return risk
}

// mapleHubAnswers are the answers the hub shows for an application made on Maple.
type mapleHubAnswers struct {
	City      string `json:"city"`
	Education []struct {
		Title string `json:"title"`
	} `json:"education"`
}

// mapleHubApplications are the applications made on Maple, as the hub lists them: their document checks stand
// for the AI's results, and the design's rule turns those into a risk.
func mapleHubApplications(ctx context.Context, q *dbgen.Queries) ([]HubApplication, error) {
	made, err := mapleApplications(ctx, q)
	if err != nil || len(made) == 0 {
		return []HubApplication{}, err
	}
	rows, err := q.MapleTeacherApplications(ctx)
	if err != nil {
		return nil, fmt.Errorf("applications: %w", err)
	}
	answersOf := map[int64]mapleHubAnswers{}
	users := make([]int64, 0, len(rows))
	for _, a := range rows {
		var ans mapleHubAnswers
		if err := json.Unmarshal(a.Answers, &ans); err != nil {
			return nil, fmt.Errorf("application %d answers: %w", a.UserID, err)
		}
		answersOf[a.UserID] = ans
		users = append(users, a.UserID)
	}
	emails, err := q.MapleApplicantEmails(ctx, users)
	if err != nil {
		return nil, fmt.Errorf("applicants' emails: %w", err)
	}
	emailOf := map[int64]string{}
	for _, e := range emails {
		emailOf[e.ID] = e.Email
	}
	out := make([]HubApplication, 0, len(made))
	for _, a := range made {
		ans := answersOf[a.Maple.UserID]
		qualification := ""
		if len(ans.Education) > 0 {
			qualification = ans.Education[0].Title
		}
		results := make([]HubResult, 0, len(a.Checks))
		for _, c := range a.Checks {
			text := "Uploaded"
			if c.State != "ok" {
				text = "Not uploaded"
			}
			results = append(results, HubResult{Label: c.Label, Text: text, State: c.State})
		}
		out = append(out, HubApplication{
			Ref: a.Ref, AppID: a.Ref, Name: a.Name, Email: emailOf[a.Maple.UserID], Flag: a.Flag, City: strings.TrimSpace(ans.City),
			Qualification: qualification, Subjects: a.Subjects, Risk: riskOf(a.Checks), Status: a.Status, AppliedAt: a.SubmittedAt,
			Checks: a.Checks, Results: results, Summary: mapleNotReviewed, Documents: a.Documents, History: a.History, Maple: a.Maple,
		})
	}
	return out, nil
}

func trustCases(ctx context.Context, q *dbgen.Queries) ([]TrustCase, error) {
	rows, err := q.TrustCases(ctx)
	if err != nil {
		return nil, fmt.Errorf("trust cases: %w", err)
	}
	decisions, err := q.CaseDecisions(ctx)
	if err != nil {
		return nil, fmt.Errorf("case decisions: %w", err)
	}
	historyOf := map[int64][]QueueDecision{}
	for _, d := range decisions {
		historyOf[d.CaseID] = append(historyOf[d.CaseID], QueueDecision{Action: d.Action, Note: d.Note, By: d.ByName, At: d.DecidedAt.Time.UTC().Format(time.RFC3339)})
	}
	out := make([]TrustCase, 0, len(rows))
	for _, c := range rows {
		out = append(out, TrustCase{
			Ref: c.Ref, Tab: c.Tab, Title: c.Title, Owner: c.Owner, Flag: c.Flag, Signal: c.Signal, Risk: c.Risk,
			ReportedAt: c.ReportedAt.Time.UTC().Format(time.RFC3339), Status: c.Status, AI: c.Ai, Note: c.Note, History: orEmpty(historyOf[c.ID]),
		})
	}
	return out, nil
}

// networkCases are the School Network's posts waiting for a moderator or reported. Nobody reads them for risk, so a
// reported post is medium risk and one only waiting for approval low.
func networkCases(ctx context.Context, q *dbgen.Queries) ([]TrustCase, error) {
	rows, err := q.TrustNetworkItems(ctx)
	if err != nil {
		return nil, fmt.Errorf("network posts: %w", err)
	}
	out := make([]TrustCase, 0, len(rows))
	for _, p := range rows {
		signal, risk, status := "Waiting for approval", "Low", "Open"
		if p.Reports > 0 {
			signal, risk, status = fmt.Sprintf("Reported %d×", p.Reports), "Medium", "Needs Review"
			if p.Reasons != "" {
				signal += ": " + p.Reasons
			}
		}
		id := p.ID
		out = append(out, TrustCase{
			Ref: fmt.Sprintf("%s%d", networkRefPrefix, p.ID), Tab: reportedContentTab, Title: networkTitle(p.Kind, p.Body), Owner: p.AuthorName,
			Flag: strings.ToUpper(p.AuthorCountry), Signal: signal, Risk: risk, ReportedAt: p.CreatedAt.Time.UTC().Format(time.RFC3339),
			Status: status, AI: networkNotRead, History: []QueueDecision{}, PostID: &id,
		})
	}
	return out, nil
}

// networkTitle names a post by its kind and the start of what it says.
func networkTitle(kind, body string) string {
	const most = 60
	label := "Post"
	if kind != "" {
		label = strings.ToUpper(kind[:1]) + kind[1:]
	}
	text := strings.Join(strings.Fields(body), " ")
	if r := []rune(text); len(r) > most {
		text = string(r[:most]) + "…"
	}
	return fmt.Sprintf("%s: “%s”", label, text)
}
