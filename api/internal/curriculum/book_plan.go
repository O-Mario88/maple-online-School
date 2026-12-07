package curriculum

import (
	"net/http"
	"slices"
	"strings"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

// The book plan (docs/curriculum-ncdc.md, N6a). A class and subject's learner's book and teacher's guide are planned
// from the catalogue when asked: a chapter per topic in planner order, each sized by its share of the year's periods.
// A book's length starts from the Textbook Specification's Appendix A (pp. 15–20) where it prints one. Where each
// chapter stands is read from the library and the content development queue; nothing here writes a book.

const (
	bookLearners = "learners_book"
	bookGuide    = "teachers_guide"

	// defaultBookPages is a book's length where Appendix A prints none: every teacher's guide, and books outside S1–S4.
	defaultBookPages = 160
	minBookPages     = 16
	maxBookPages     = 800

	// Whose rule a level's books follow (NR17): NCDC's Textbook Specification for Lower Secondary, Maple's own otherwise.
	ruleSpecification = "specification"
	ruleMaple         = "maple"

	pagesFromSpecification = "specification"
	pagesFromDefault       = "default"
	pagesFromSet           = "set"

	chapterNotStarted       = "not_started"
	chapterAssigned         = "assigned"
	chapterDraft            = "draft"
	chapterInReview         = "in_review"
	chapterChangesRequested = "changes_requested"
	chapterNeedsUpdate      = "needs_update"
	chapterApproved         = "approved"

	lowerSecondaryLevel = "Lower Secondary"
)

var bookKinds = []string{bookLearners, bookGuide}

// bookTypes are the library types that hold each book's chapters.
var bookTypes = map[string]string{bookLearners: "textbook", bookGuide: "teacher_guide"}

// bookWords name a book in a sentence.
var bookWords = map[string]string{bookLearners: "learner's book", bookGuide: "teacher's guide"}

// specExtents are Appendix A's printed pages for the S1–S4 learner's books, by subject. Local Languages print one
// extent for every language and are left to the default until Maple offers them by name.
var specExtents = map[string][4]int{
	"art and design":                  {192, 228, 256, 224},
	"english language":                {224, 224, 256, 224},
	"literature in english":           {224, 224, 256, 224},
	"kiswahili":                       {144, 144, 192, 60},
	"french":                          {144, 144, 192, 160},
	"german":                          {144, 144, 192, 160},
	"arabic":                          {144, 144, 192, 160},
	"chinese":                         {144, 144, 192, 160},
	"latin":                           {144, 144, 192, 160},
	"physical education":              {96, 96, 128, 112},
	"mathematics":                     {224, 256, 288, 416},
	"christian religious education":   {96, 96, 96, 96},
	"islamic religious education":     {96, 96, 96, 96},
	"history and political education": {224, 224, 224, 224},
	"geography":                       {224, 224, 224, 224},
	"technology and design":           {192, 256, 256, 160},
	"chemistry":                       {192, 256, 256, 160},
	"biology":                         {192, 256, 256, 160},
	"physics":                         {192, 256, 256, 160},
	"performing arts":                 {192, 228, 256, 224},
	"nutrition and food technology":   {192, 256, 256, 160},
	"entrepreneurship":                {192, 256, 256, 160},
	"information and communication technology": {192, 256, 256, 160},
	"general science":                          {192, 256, 256, 160},
	"agriculture":                              {192, 256, 256, 160},
}

var seniorYears = map[string]int{"S1": 0, "S2": 1, "S3": 2, "S4": 3}

// specExtent is Appendix A's length for a class's learner's book in a subject, and whether it prints one.
func specExtent(subject, class string) (int, bool) {
	year, ok := seniorYears[strings.ToUpper(strings.TrimSpace(class))]
	pages, known := specExtents[strings.ToLower(strings.TrimSpace(subject))]
	if !ok || !known {
		return defaultBookPages, false
	}
	return pages[year], true
}

// bookRule is whose rule a level's books follow.
func bookRule(level string) string {
	if level == lowerSecondaryLevel {
		return ruleSpecification
	}
	return ruleMaple
}

// chapterPages shares a book's pages among its chapters by their periods, by largest remainder so they add up to the
// book; earlier chapters take a tie. When a topic has no periods the chapters share the book equally.
func chapterPages(total int, periods []int) []int {
	out := make([]int, len(periods))
	if len(periods) == 0 {
		return out
	}
	weights := slices.Clone(periods)
	if slices.ContainsFunc(weights, func(p int) bool { return p <= 0 }) {
		for i := range weights {
			weights[i] = 1
		}
	}
	sum := 0
	for _, w := range weights {
		sum += w
	}
	type share struct{ index, rest int }
	rests := make([]share, len(weights))
	given := 0
	for i, w := range weights {
		out[i] = total * w / sum
		given += out[i]
		rests[i] = share{i, total * w % sum}
	}
	slices.SortStableFunc(rests, func(a, b share) int { return b.rest - a.rest })
	for i := 0; i < total-given; i++ {
		out[rests[i].index]++
	}
	return out
}

// statusRank orders what the library holds for a chapter, best first.
var statusRank = map[string]int{chapterApproved: 5, chapterNeedsUpdate: 4, chapterInReview: 3, chapterChangesRequested: 2, chapterDraft: 1}

// chapterStatus is where a chapter stands: approved when an approved item holds it, else as its open task stands, else
// as the best item stands, else not started.
func chapterStatus(items []string, taskStage string) string {
	best := ""
	for _, s := range items {
		if statusRank[s] > statusRank[best] {
			best = s
		}
	}
	if best == chapterApproved {
		return best
	}
	switch taskStage {
	case stageAssigned:
		return chapterAssigned
	case stageInReview:
		return chapterInReview
	case stageChangesRequested:
		return chapterChangesRequested
	}
	if best == "" {
		return chapterNotStarted
	}
	return best
}

// fitsTask says a library type answers a task: a book's chapter takes that book's type, a gap any type of its kind.
func fitsTask(kind, book, contentType string) bool {
	if book != "" {
		return bookTypes[book] == contentType
	}
	return coverageKind(contentType) == kind
}

// BookPlanSummary is a class's books, subject by subject.
type BookPlanSummary struct {
	Class      CoverageRef              `json:"class"`
	Curriculum CoverageCurriculum       `json:"curriculum"`
	Rule       string                   `json:"rule"`
	Subjects   []BookPlanSubjectSummary `json:"subjects"`
}

type BookPlanSubjectSummary struct {
	ID    int64         `json:"id"`
	Name  string        `json:"name"`
	Books []BookSummary `json:"books"`
}

// BookSummary is a book's length and how many of its chapters are approved or being written.
type BookSummary struct {
	Book       string `json:"book"`
	Pages      int    `json:"pages"`
	PagesFrom  string `json:"pages_from"`
	Chapters   int    `json:"chapters"`
	Approved   int    `json:"approved"`
	InProgress int    `json:"in_progress"`
}

// BookPlan is a subject's two books and their chapters.
type BookPlan struct {
	Class      CoverageRef        `json:"class"`
	Subject    CoverageRef        `json:"subject"`
	Curriculum CoverageCurriculum `json:"curriculum"`
	Rule       string             `json:"rule"`
	Periods    int                `json:"periods"`
	Books      []BookExtent       `json:"books"`
	Chapters   []BookChapter      `json:"chapters"`
}

// BookExtent is a book's length and where it comes from: the specification, Maple's default or an admin.
type BookExtent struct {
	Book      string `json:"book"`
	Pages     int    `json:"pages"`
	PagesFrom string `json:"pages_from"`
}

// BookChapter is a topic as a chapter: what it opens on, and its place in each book.
type BookChapter struct {
	Number     int              `json:"number"`
	Topic      CoverageRef      `json:"topic"`
	Code       string           `json:"code"`
	Term       *int             `json:"term"`
	Periods    *int             `json:"periods"`
	Competency string           `json:"competency"`
	Subtopics  []string         `json:"subtopics"`
	Outcomes   []ContentOutcome `json:"outcomes"`
	Books      []ChapterInBook  `json:"books"`
}

// ChapterInBook is a chapter's pages and where it stands in one book, with the items that hold it and its open task.
type ChapterInBook struct {
	Book   string            `json:"book"`
	Pages  int               `json:"pages"`
	Status string            `json:"status"`
	Items  []BookChapterItem `json:"items"`
	Task   *ContentTaskBrief `json:"task"`
}

type BookChapterItem struct {
	ID          string `json:"id"`
	Title       string `json:"title"`
	ContentType string `json:"content_type"`
	Status      string `json:"status"`
}

// BookPagesInput sets a book's length; 0 goes back to the specification's, or Maple's default.
type BookPagesInput struct {
	Book  string `json:"book"`
	Pages int    `json:"pages"`
}

func checkBookPages(in BookPagesInput) error {
	switch {
	case !slices.Contains(bookKinds, in.Book):
		return errBadContent{"Choose the learner's book or the teacher's guide."}
	case in.Pages != 0 && (in.Pages < minBookPages || in.Pages > maxBookPages):
		return errBadContent{"A book is 16 to 800 pages; 0 goes back to the specification's length."}
	}
	return nil
}

func (h *contentHandler) bookPlans(w http.ResponseWriter, r *http.Request) {
	class, ok := pathID(r, "class")
	if !ok {
		h.write(w, http.StatusOK, nil, errNoContentTask)
		return
	}
	out, err := h.store.books.summary(r.Context(), class)
	h.write(w, http.StatusOK, out, err)
}

func (h *contentHandler) bookPlan(w http.ResponseWriter, r *http.Request) {
	class, ok1 := pathID(r, "class")
	subject, ok2 := pathID(r, "subject")
	if !ok1 || !ok2 {
		h.write(w, http.StatusOK, nil, errNoContentTask)
		return
	}
	out, err := h.store.books.subject(r.Context(), class, subject)
	h.write(w, http.StatusOK, out, err)
}

func (h *contentHandler) setBookPages(w http.ResponseWriter, r *http.Request) {
	class, ok1 := pathID(r, "class")
	subject, ok2 := pathID(r, "subject")
	if !ok1 || !ok2 {
		h.write(w, http.StatusOK, nil, errNoContentTask)
		return
	}
	var in BookPagesInput
	if err := httpx.DecodeJSON(r, &in); err != nil {
		h.write(w, http.StatusOK, nil, errBadContent{"Send the book and its pages."})
		return
	}
	if err := checkBookPages(in); err != nil {
		h.write(w, http.StatusOK, nil, err)
		return
	}
	out, err := h.store.books.setPages(r.Context(), class, subject, in, identity.UserFrom(r.Context()).ID)
	h.write(w, http.StatusOK, out, err)
}
