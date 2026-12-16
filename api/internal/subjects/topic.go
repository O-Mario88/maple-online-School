package subjects

// The topic workspace (GET /api/v1/learner/subjects/{key}/topics/{topic}/, docs/curriculum-cbc.md phase 4): one
// topic of a learner's subject with its outcomes, its lessons, the catalogue items the curriculum review placed on
// it and the past paper questions mapped to it. Who may see an item is the library's to decide; misclassified and
// archived resources are never shown; nothing counts as aligned until a reviewer says so.

import (
	"context"
	"fmt"
	"net/http"
	"regexp"
	"slices"
	"strconv"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/activities"
	"github.com/O-Mario88/maple-online-School/api/internal/curriculum"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/library"
)

// alignmentRank orders a topic's resources: reviewed and aligned first, legacy last.
var alignmentRank = map[string]int{"aligned": 0, "partially_aligned": 1, "supplementary": 2, "unverified": 3, "legacy": 4}

var topicPattern = regexp.MustCompile(`^[1-9][0-9]{0,17}$`)

// Outcome is one of a topic's outcomes.
type Outcome struct {
	ID          int64  `json:"id"`
	Description string `json:"description"`
	Code        string `json:"code"`
}

// Part is the part of a resource a reviewer placed on the topic: a chapter, section or question, or the whole.
type Part struct {
	Kind  string `json:"kind"`
	Label string `json:"label"`
	Pages string `json:"pages"`
}

// TopicResource is a catalogue item on the topic, with its review's status, the parts placed here and the
// topic's outcomes they cover. One the catalogue files here that no reviewer has mapped has no parts.
type TopicResource struct {
	Resource
	Alignment string  `json:"alignment"`
	Parts     []Part  `json:"parts"`
	Outcomes  []int64 `json:"outcomes"`
}

// QuestionPaper is the past paper a question comes from; Label is what kind of paper it is.
type QuestionPaper struct {
	Board   string `json:"board"`
	Subject string `json:"subject"`
	Year    int32  `json:"year"`
	Title   string `json:"title"`
	Exam    string `json:"exam"`
	Label   string `json:"label"`
}

// TopicSyllabus is where a topic imported from a syllabus Maple holds sits in it (docs/curriculum-primary.md): the
// curriculum it belongs to and whether that is official or Maple's adaptation, the competency, when it is taught,
// the strand of the subject it belongs to (empty when the subject has none) and the pages of the source it comes from.
type TopicSyllabus struct {
	Basis      string `json:"basis"`
	Curriculum string `json:"curriculum"`
	Competency string `json:"competency"`
	Term       *int16 `json:"term"`
	Periods    *int16 `json:"periods"`
	Strand     string `json:"strand"`
	Source     string `json:"source"`
	Pages      string `json:"pages"`
	// Choice is what the syllabus leaves to the school on the topic, null when nothing.
	Choice *curriculum.TopicChoice `json:"choice"`
	// Constructs is the end-of-cycle assessment constructs the topic counts towards (phase N5b), null when its
	// curriculum sets none.
	Constructs *curriculum.TopicConstructs `json:"constructs"`
}

// Question is a part of a past paper mapped to the topic.
type Question struct {
	ID       int64         `json:"id"`
	Paper    QuestionPaper `json:"paper"`
	Kind     string        `json:"kind"`
	Label    string        `json:"label"`
	Pages    string        `json:"pages"`
	Marks    *int32        `json:"marks"`
	Outcomes []int64       `json:"outcomes"`
}

// TopicPage is GET /api/v1/learner/subjects/{key}/topics/{topic}/.
type TopicPage struct {
	Subject  Subject   `json:"subject"`
	Topic    Topic     `json:"topic"`
	Outcomes []Outcome `json:"outcomes"`
	// Verified says the topic and its outcomes come from a syllabus Maple holds, which Syllabus then describes.
	Verified bool           `json:"verified"`
	Syllabus *TopicSyllabus `json:"syllabus"`
	Lessons  []Lesson       `json:"lessons"`
	// Chapter is the topic's approved chapter of Maple's learner's book (docs/curriculum-ncdc.md N6d), which the
	// learner reads first; null when it has none. Its teacher's guide is never given to a learner.
	Chapter   *curriculum.BookRef `json:"chapter"`
	Resources []TopicResource     `json:"resources"`
	Questions []Question          `json:"questions"`
	// Exercises are the topic's exercises the learner may practise (phase 5d).
	Exercises []activities.ExerciseSummary `json:"exercises"`
	// Activities, Projects and Practicals are those the learner may see that are written on the topic (5a–5c): the
	// learning journey's apply, investigate and assess steps open them.
	Activities []activities.Summary        `json:"activities"`
	Projects   []activities.ProjectSummary `json:"projects"`
	Practicals []activities.Summary        `json:"practicals"`
}

func (h *Handler) topic(w http.ResponseWriter, r *http.Request) {
	user, viewer, s, ok := h.ownSubject(w, r)
	if !ok {
		return
	}
	raw := chi.URLParam(r, "topic")
	if !topicPattern.MatchString(raw) {
		notFound(w)
		return
	}
	id, _ := strconv.ParseInt(raw, 10, 64)
	topics, err := h.topics(r.Context(), s)
	if err != nil {
		serverError(w, "topic", err)
		return
	}
	i := slices.IndexFunc(topics, func(t Topic) bool { return t.ID == id })
	if i < 0 {
		notFound(w)
		return
	}
	page, err := h.topicPage(r.Context(), user, viewer, s, topics[i])
	if err != nil {
		serverError(w, "topic page", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, page)
}

func (h *Handler) topicPage(ctx context.Context, user identity.User, v library.Viewer, s Subject, t Topic) (TopicPage, error) {
	p := TopicPage{Subject: s, Topic: t, Outcomes: []Outcome{}, Lessons: []Lesson{}, Exercises: []activities.ExerciseSummary{},
		Activities: []activities.Summary{}, Projects: []activities.ProjectSummary{}, Practicals: []activities.Summary{}}
	syllabus, err := h.topicSyllabus(ctx, t.ID)
	if err != nil {
		return p, err
	}
	p.Syllabus, p.Verified = syllabus, syllabus != nil
	outcomes, err := h.q.TopicOutcomes(ctx, t.ID)
	if err != nil {
		return p, fmt.Errorf("outcomes: %w", err)
	}
	for _, o := range outcomes {
		p.Outcomes = append(p.Outcomes, Outcome{ID: o.ID, Description: o.Description, Code: o.Code})
	}
	lessons, err := h.lessons(ctx, user.ID, s)
	if err != nil {
		return p, err
	}
	for _, l := range lessons {
		if l.Topic != nil && *l.Topic == t.ID {
			p.Lessons = append(p.Lessons, l)
		}
	}
	if p.Resources, err = h.topicResources(ctx, v, t.ID); err != nil {
		return p, err
	}
	books, err := curriculum.TopicBooks(ctx, h.q, []int64{t.ID})
	if err != nil {
		return p, err
	}
	p.Chapter = books[t.ID].Chapter
	if p.Questions, err = h.topicQuestions(ctx, t.ID); err != nil {
		return p, err
	}
	if s.Subject != nil {
		place := activities.Place{Learner: user.ID, ClassLevel: s.Level.ID, Subject: *s.Subject}
		if p.Exercises, err = h.activities.ExercisesOnTopic(ctx, place, t.ID); err != nil {
			return p, fmt.Errorf("exercises: %w", err)
		}
		if err = h.topicActivities(ctx, place, t.ID, &p); err != nil {
			return p, err
		}
	}
	return p, nil
}

// topicActivities fills in the subject's Activities of Integration, projects and practicals that are written on the
// topic, as the learner sees them on the subject's page.
func (h *Handler) topicActivities(ctx context.Context, place activities.Place, topic int64, p *TopicPage) error {
	ids, err := h.q.ActivityIDsOnTopic(ctx, topic)
	if err != nil {
		return fmt.Errorf("topic activities: %w", err)
	}
	if len(ids) == 0 {
		return nil
	}
	onTopic := func(id int64) bool { return slices.Contains(ids, id) }
	all, err := h.activities.ForSubject(ctx, place)
	if err != nil {
		return fmt.Errorf("activities: %w", err)
	}
	p.Activities = filterSummaries(all, onTopic)
	if all, err = h.activities.PracticalsFor(ctx, place); err != nil {
		return fmt.Errorf("practicals: %w", err)
	}
	p.Practicals = filterSummaries(all, onTopic)
	projects, err := h.activities.ProjectsFor(ctx, place)
	if err != nil {
		return fmt.Errorf("projects: %w", err)
	}
	for _, pr := range projects {
		if onTopic(pr.ID) {
			p.Projects = append(p.Projects, pr)
		}
	}
	return nil
}

func filterSummaries(all []activities.Summary, keep func(int64) bool) []activities.Summary {
	out := []activities.Summary{}
	for _, a := range all {
		if keep(a.ID) {
			out = append(out, a)
		}
	}
	return out
}

// topicSyllabus is where the topic sits in a syllabus Maple holds, nil when none gives it.
func (h *Handler) topicSyllabus(ctx context.Context, topic int64) (*TopicSyllabus, error) {
	rows, err := h.q.TopicSyllabus(ctx, topic)
	if err != nil {
		return nil, fmt.Errorf("syllabus: %w", err)
	}
	if len(rows) == 0 {
		return nil, nil
	}
	r := rows[0]
	ts := &TopicSyllabus{Basis: r.Basis, Curriculum: r.ShortName, Competency: r.Competency, Strand: r.Strand,
		Source: r.SourceTitle, Pages: r.SourcePages, Constructs: curriculum.NewTopicConstructs(r.ConstructNumbers, r.ConstructNames, r.ConstructsAwaited)}
	if r.Term.Valid {
		ts.Term = &r.Term.Int16
	}
	if r.Periods.Valid {
		ts.Periods = &r.Periods.Int16
	}
	switch {
	case r.ChoiceName != "":
		ts.Choice = &curriculum.TopicChoice{Kind: "topic", Name: r.ChoiceName, Pick: int(r.ChoicePick), Options: r.ChoiceOptions}
	case len(r.OptionalSubtopics) > 0:
		ts.Choice = &curriculum.TopicChoice{Kind: "subtopic", Pick: 1, Options: r.OptionalSubtopics}
	}
	return ts, nil
}

// topicResources is the items placed on the topic that the learner may see, in the catalogue's order within each
// status, each item once with every part placed here.
func (h *Handler) topicResources(ctx context.Context, v library.Viewer, topic int64) ([]TopicResource, error) {
	rows, err := h.q.TopicItemPlacements(ctx, pgtype.Int8{Int64: topic, Valid: true})
	if err != nil {
		return nil, fmt.Errorf("placements: %w", err)
	}
	placed := map[string]*TopicResource{}
	ids := []string{}
	for _, row := range rows {
		tr, seen := placed[row.ItemID]
		if !seen {
			tr = &TopicResource{Alignment: row.Status, Parts: []Part{}, Outcomes: []int64{}}
			placed[row.ItemID] = tr
			ids = append(ids, row.ItemID)
		}
		if row.MappingID != 0 {
			tr.Parts = append(tr.Parts, Part{Kind: row.PartKind, Label: row.PartLabel, Pages: row.Pages})
		}
		for _, o := range row.Outcomes {
			if !slices.Contains(tr.Outcomes, o) {
				tr.Outcomes = append(tr.Outcomes, o)
			}
		}
	}
	out := []TopicResource{}
	if len(ids) == 0 {
		return out, nil
	}
	items, _, err := h.catalogue.List(ctx, v, library.Filter{IDs: ids}, httpx.Page{Number: 1, Limit: maxResources})
	if err != nil {
		return nil, fmt.Errorf("topic resources: %w", err)
	}
	for _, it := range items {
		tr := *placed[it.ID]
		tr.Resource = resourceOf(it)
		out = append(out, tr)
	}
	slices.SortStableFunc(out, func(a, b TopicResource) int { return alignmentRank[a.Alignment] - alignmentRank[b.Alignment] })
	return out, nil
}

func (h *Handler) topicQuestions(ctx context.Context, topic int64) ([]Question, error) {
	rows, err := h.q.TopicPaperQuestions(ctx, pgtype.Int8{Int64: topic, Valid: true})
	if err != nil {
		return nil, fmt.Errorf("questions: %w", err)
	}
	out := make([]Question, 0, len(rows))
	for _, row := range rows {
		q := Question{ID: row.ID, Kind: row.PartKind, Label: row.PartLabel, Pages: row.Pages, Outcomes: row.Outcomes,
			Paper: QuestionPaper{Board: row.Board, Subject: row.Subject, Year: row.Year, Title: row.Title, Exam: row.Exam, Label: row.PaperLabel}}
		if row.Marks.Valid {
			marks := row.Marks.Int32
			q.Marks = &marks
		}
		out = append(out, q)
	}
	return out, nil
}
