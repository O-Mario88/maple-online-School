// Package subjects serves a learner's Subject Library (/learn/subjects): their academic context and their
// subjects, then one subject's topics, recorded lessons and catalogue items. The classes a learner is enrolled
// in come first; their own set-up (/get-started) adds the subjects no class covers. Catalogue items come from
// the library's own store, so who may see what is decided in one place. A subject's Activities of Integration come
// from the activities package, whose learner routes sit under the subject's address.
package subjects

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/academic"
	"github.com/O-Mario88/maple-online-School/api/internal/activities"
	"github.com/O-Mario88/maple-online-School/api/internal/course"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/learnerscope"
	"github.com/O-Mario88/maple-online-School/api/internal/library"
	"github.com/O-Mario88/maple-online-School/api/internal/markassist"
	"github.com/O-Mario88/maple-online-School/api/internal/media"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	learnerRole = "student"
	pathLibrary = "/api/v1/learner/subjects/"
	// pathProjects lists the learner's projects across their subjects (docs/curriculum-cbc.md, 5b).
	pathProjects = "/api/v1/learner/projects/"
	// maxResources caps a subject page's catalogue items; one subject of one class holds far fewer.
	maxResources = 200
	// originMaple marks practice Maple made, not a school.
	originMaple = "maple"
)

// Level is a class level ("P5", "S2") and the past paper board of the exam it prepares for ("uneb-ple"),
// empty when Maple knows none.
type Level struct {
	ID    int64  `json:"id"`
	Name  string `json:"name"`
	Board string `json:"board"`
}

// Context is the learner's academic context. Ready is false when they have neither a class nor a set-up.
type Context struct {
	Ready      bool     `json:"ready"`
	Curriculum string   `json:"curriculum"`
	Country    string   `json:"country"`
	Levels     []Level  `json:"levels"`
	Schools    []string `json:"schools"`
}

// Subject is one of the learner's subjects: a class they are in ("class-12"), or a subject of their set-up
// that no class at its level covers ("subject-5"). Slug is its curriculum subject's name as the past papers
// spell it ("mathematics"), empty without one; Kinds counts its catalogue items by content type.
type Subject struct {
	Key       string           `json:"key"`
	Name      string           `json:"name"`
	Slug      string           `json:"slug"`
	Subject   *int64           `json:"subject"`
	Class     *int64           `json:"class"`
	Level     Level            `json:"level"`
	Topics    int64            `json:"topics"`
	Resources int64            `json:"resources"`
	Kinds     map[string]int64 `json:"kinds"`
	Lessons   int64            `json:"lessons"`
	Done      int64            `json:"done"`
	// Activities and Exercises count the practice the learner may open, and LatestTopic is the topic the newest of
	// it is on; only the library counts them.
	Activities  int64  `json:"activities"`
	Exercises   int64  `json:"exercises"`
	LatestTopic string `json:"latest_topic"`
}

// Totals add up the subjects.
type Totals struct {
	Subjects  int   `json:"subjects"`
	Resources int64 `json:"resources"`
	Lessons   int64 `json:"lessons"`
}

// Library is GET /api/v1/learner/subjects/.
type Library struct {
	Context  Context   `json:"context"`
	Subjects []Subject `json:"subjects"`
	Totals   Totals    `json:"totals"`
}

// Topic is one of the curriculum's topics for a subject and class level, in the curriculum's order.
type Topic struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
	// Strand is the part of the subject the topic belongs to, such as Christian Religious Education or Physical
	// Education (docs/curriculum-primary.md, PR1 and PR3); empty when the subject has none.
	Strand string `json:"strand"`
	// SchoolChoice names the group of topics the syllabus leaves to the school that the topic is one of, such as two
	// games of six (migration 00076); empty when every school teaches it.
	SchoolChoice string `json:"school_choice"`
	// Term is the term the syllabus teaches the topic in, 1 to 3; null where it gives none. It is never guessed.
	Term *int16 `json:"term"`
	// Started is whether the learner has handed in or tried work on the topic; only the subject page says it.
	Started bool `json:"started,omitempty"`
}

// Lesson is one of a class's recorded lessons, opened in the lesson player.
type Lesson struct {
	ID      int64  `json:"id"`
	Title   string `json:"title"`
	Topic   *int64 `json:"topic"`
	Seconds int64  `json:"seconds"`
	Done    bool   `json:"done"`
}

// Resource is a catalogue item, opened by its id in the reader.
type Resource struct {
	ID          string     `json:"id"`
	Title       string     `json:"title"`
	Description string     `json:"description"`
	ContentType string     `json:"content_type"`
	Topic       *int64     `json:"topic"`
	TopicName   string     `json:"topic_name"`
	Duration    *int32     `json:"duration_seconds"`
	Cover       *string    `json:"cover"`
	PublishedAt *time.Time `json:"published_at"`
}

// Page is GET /api/v1/learner/subjects/{key}/.
type Page struct {
	Subject   Subject    `json:"subject"`
	Topics    []Topic    `json:"topics"`
	Lessons   []Lesson   `json:"lessons"`
	Resources []Resource `json:"resources"`
	// Activities are the subject's Activities of Integration the learner may see (phase 5a).
	Activities []activities.Summary `json:"activities"`
	// Projects are the subject's projects the learner may see (phase 5b).
	Projects []activities.ProjectSummary `json:"projects"`
	// Practicals are the subject's practical activities the learner may see (phase 5c).
	Practicals []activities.Summary `json:"practicals"`
	// Exercises are the subject's exercises the learner may practise (phase 5d).
	Exercises []activities.ExerciseSummary `json:"exercises"`
}

// LearnerProject is a project in the learner's Projects list, with the subject it belongs to.
type LearnerProject struct {
	activities.ProjectSummary
	SubjectKey  string `json:"subject_key"`
	SubjectName string `json:"subject_name"`
	LevelName   string `json:"level_name"`
}

// Catalogue is the library's store: who may see what, and the items they may see.
type Catalogue interface {
	Viewer(ctx context.Context, userID int64, role string) (library.Viewer, error)
	List(ctx context.Context, v library.Viewer, f library.Filter, page httpx.Page) ([]library.Item, int64, error)
	Counts(ctx context.Context, v library.Viewer, places []library.SubjectOfClass) (map[library.SubjectOfClass]map[string]int64, error)
}

type Handler struct {
	pool        *pgxpool.Pool
	q           *dbgen.Queries
	catalogue   Catalogue
	activities  *activities.Service
	requireUser func(http.Handler) http.Handler
	// files signs links to uploads (a digest's voice note and class photos) and people's photos; nil leaves them out.
	files *media.PhotoLinks
}

func NewHandler(pool *pgxpool.Pool, catalogue Catalogue, requireUser func(http.Handler) http.Handler) *Handler {
	return &Handler{pool: pool, q: dbgen.New(pool), catalogue: catalogue, activities: activities.New(pool), requireUser: requireUser}
}

// WithSquadChat opens (or keeps closed) writing in a study squad's discussion of an activity; it starts closed.
func (h *Handler) WithSquadChat(open bool) *Handler {
	h.activities.WithSquadChat(open)
	return h
}

// WithAssistant lets teachers ask for marking suggestions on activities.
func (h *Handler) WithAssistant(a *markassist.Assistant) *Handler {
	h.activities.WithAssistant(a)
	return h
}

// WithMedia lets the handler sign links to uploads and people's photos.
func (h *Handler) WithMedia(files *media.PhotoLinks) *Handler {
	h.files = files
	if files != nil {
		h.activities.WithPhotos(files.LinksOn)
	}
	return h
}

// fileLink is a signed link to an upload, or "" when the handler signs none.
func (h *Handler) fileLink(id pgtype.UUID) string {
	if h.files == nil || !id.Valid {
		return ""
	}
	b := id.Bytes
	return h.files.File(fmt.Sprintf("%x-%x-%x-%x-%x", b[0:4], b[4:6], b[6:8], b[8:10], b[10:16]))
}

func (h *Handler) Mount(r chi.Router) {
	// A family's weekly digest link opens without signing in; its token is the key.
	h.mountDigest(r)
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser, academic.Selected, learnerscope.Selected)
		r.Get(pathLibrary, h.library)
		r.Get(pathLibrary+"{key}/", h.subject)
		r.Get(pathLibrary+"{key}/topics/{topic}/", h.topic)
		r.Get(pathProjects, h.projects)
		// The learner's progress and portfolio (docs/curriculum-cbc.md, 7c).
		r.Get(pathProgress, h.progress)
		r.Get(pathProgress+"subjects/{key}/", h.subjectProgress)
		r.Get(pathViewedProgress, h.viewedProgress)
		r.Get(pathViewedProgress+"subjects/{key}/", h.viewedSubjectProgress)
		r.Get(pathPortfolio, h.portfolio)
		// A parent's report of each approved child, and a teacher's next steps for a class (7d).
		r.Get(pathParentProgress, h.parentProgress)
		r.Get(pathClassSupport, h.classSupport)
		// What a teacher adds to a family's weekly digest: a voice note, and photos of their class.
		h.mountDigestNotes(r)
		// A school's curriculum delivery, class by class and subject by subject, for its leaders (7e).
		r.Get(pathSchoolDelivery, h.schoolDelivery)
		r.Get(pathSchoolDelivery+"classes/{class}/", h.classDelivery)
		// Activities of Integration and projects: the learner's under their subject, and the staff routes
		// (docs/curriculum-cbc.md, 5a and 5b).
		h.activities.MountLearner(r, pathLibrary+"{key}/", h.place)
		h.activities.MountStaff(r)
	})
}

// keyPattern is a subject's key: a class id or a curriculum subject id.
var keyPattern = regexp.MustCompile(`^(class|subject)-[1-9][0-9]{0,17}$`)

func (h *Handler) library(w http.ResponseWriter, r *http.Request) {
	user, ok := learner(w, r)
	if !ok {
		return
	}
	lib, _, err := h.build(r.Context(), user, true)
	if err != nil {
		serverError(w, "library", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, lib)
}

// projects is the learner's projects across their subjects, each once.
func (h *Handler) projects(w http.ResponseWriter, r *http.Request) {
	user, ok := learner(w, r)
	if !ok {
		return
	}
	lib, _, err := h.build(r.Context(), user, false)
	if err != nil {
		serverError(w, "projects", err)
		return
	}
	out := []LearnerProject{}
	seen := map[int64]bool{}
	for _, s := range lib.Subjects {
		if s.Subject == nil {
			continue
		}
		rows, err := h.activities.ProjectsFor(r.Context(), activities.Place{Learner: user.ID, ClassLevel: s.Level.ID, Subject: *s.Subject})
		if err != nil {
			serverError(w, "projects", err)
			return
		}
		if s.Class == nil && learnerscope.From(r.Context()) == learnerscope.Own {
			rows = made(rows, func(p activities.ProjectSummary) string { return p.Origin })
		}
		for _, p := range rows {
			if !seen[p.ID] {
				seen[p.ID] = true
				out = append(out, LearnerProject{ProjectSummary: p, SubjectKey: s.Key, SubjectName: s.Name, LevelName: s.Level.Name})
			}
		}
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"results": out})
}

func (h *Handler) subject(w http.ResponseWriter, r *http.Request) {
	user, viewer, s, ok := h.ownSubject(w, r)
	if !ok {
		return
	}
	page, err := h.page(r.Context(), user, viewer, s)
	if err != nil {
		serverError(w, "subject page", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, page)
}

// ownSubject is the signed-in learner and the subject of theirs the address names; it has answered otherwise.
func (h *Handler) ownSubject(w http.ResponseWriter, r *http.Request) (identity.User, library.Viewer, Subject, bool) {
	user, ok := learner(w, r)
	if !ok {
		return user, library.Viewer{}, Subject{}, false
	}
	viewer, s, ok := h.subjectOf(w, r, user)
	return user, viewer, s, ok
}

// subjectOf is the learner's subject the address's {key} names; else it writes the answer and is false.
func (h *Handler) subjectOf(w http.ResponseWriter, r *http.Request, user identity.User) (library.Viewer, Subject, bool) {
	viewer, s, err := h.keyed(r.Context(), user, chi.URLParam(r, "key"))
	switch {
	case errors.Is(err, errNotStudied):
		notFound(w)
	case err != nil:
		serverError(w, "subject", err)
	}
	return viewer, s, err == nil
}

// errNotStudied is an address that names no subject the learner studies now.
var errNotStudied = errors.New("not a subject the learner studies")

// keyed is the learner's subject a key names. A link opens whichever work it belongs to; a subject of their own goes on
// opening once a school teaches it, chosen in their set-up or not.
func (h *Handler) keyed(ctx context.Context, user identity.User, key string) (library.Viewer, Subject, error) {
	if !keyPattern.MatchString(key) {
		return library.Viewer{}, Subject{}, errNotStudied
	}
	viewer, l, err := h.learning(ctx, user)
	if err != nil {
		return viewer, Subject{}, err
	}
	taught := l.taught()
	for _, s := range slices.Concat(taught, l.own()) {
		if s.Key == key {
			return viewer, s, nil
		}
	}
	for _, s := range taught {
		if s.Subject != nil && key == "subject-"+strconv.FormatInt(*s.Subject, 10) {
			return viewer, s, nil
		}
	}
	last, err := h.lastSubjects(ctx, user.ID)
	if err != nil {
		return viewer, Subject{}, err
	}
	if at := slices.IndexFunc(last, func(s Subject) bool { return s.Key == key }); at >= 0 {
		return viewer, last[at], nil
	}
	return viewer, Subject{}, errNotStudied
}

// lastSubjects are those of the class the learner's school moved them up from in the last year, in the curriculum the
// request is for. They keep the class's address and nothing else of it: it is study of their own now.
func (h *Handler) lastSubjects(ctx context.Context, learner int64) ([]Subject, error) {
	track, err := curriculumOf(ctx, h.q, learner)
	if err != nil {
		return nil, err
	}
	rows, err := h.q.LearnerLastSubjects(ctx, learner)
	if err != nil {
		return nil, fmt.Errorf("last class's subjects: %w", err)
	}
	out := make([]Subject, 0, len(rows))
	for _, row := range rows {
		if row.TrackID != track {
			continue
		}
		subject := row.SubjectID
		out = append(out, Subject{Key: "class-" + strconv.FormatInt(row.ClassID, 10), Name: row.SubjectName, Slug: slug(row.CurriculumSubject),
			Subject: &subject, Level: Level{ID: row.LevelID, Name: row.LevelName, Board: row.Board}, Topics: row.Topics, Kinds: map[string]int64{}})
	}
	return out, nil
}

// pastPlace is where work the learner handed in belongs, to read and never to change.
func (h *Handler) pastPlace(w http.ResponseWriter, r *http.Request, learnerID int64, key string) (activities.Place, bool) {
	activity, err := strconv.ParseInt(chi.URLParam(r, "activity"), 10, 64)
	if err != nil || r.Method != http.MethodGet || !keyPattern.MatchString(key) {
		notFound(w)
		return activities.Place{}, false
	}
	work, err := h.q.LearnerPastWork(r.Context(), dbgen.LearnerPastWorkParams{ActivityID: activity, LearnerID: learnerID})
	if errors.Is(err, pgx.ErrNoRows) {
		notFound(w)
		return activities.Place{}, false
	}
	if err != nil {
		serverError(w, "past work", err)
		return activities.Place{}, false
	}
	return activities.Place{Learner: learnerID, ClassLevel: work.ClassLevelID, Subject: work.SubjectID, Address: pathLibrary + key + "/", Reading: true}, true
}

// place is the learner's subject the address names, for its activities; one with no curriculum subject has none.
// Work they handed in goes on opening to read once they no longer study the subject.
func (h *Handler) place(w http.ResponseWriter, r *http.Request) (activities.Place, bool) {
	user, ok := learner(w, r)
	if !ok {
		return activities.Place{}, false
	}
	key := chi.URLParam(r, "key")
	_, s, err := h.keyed(r.Context(), user, key)
	if errors.Is(err, errNotStudied) {
		return h.pastPlace(w, r, user.ID, key)
	}
	if err != nil {
		serverError(w, "subject", err)
		return activities.Place{}, false
	}
	if s.Subject == nil {
		notFound(w)
		return activities.Place{}, false
	}
	place := activities.Place{Learner: user.ID, ClassLevel: s.Level.ID, Subject: *s.Subject, Address: pathLibrary + s.Key + "/", Reading: r.Method == http.MethodGet}
	if s.Class != nil {
		place.Class = *s.Class
	}
	return place, true
}

// build is the learner's context and subjects, of the work the request is for; with counts, each subject's catalogue
// items they may see.
func (h *Handler) build(ctx context.Context, user identity.User, counts bool) (Library, library.Viewer, error) {
	viewer, l, err := h.learning(ctx, user)
	if err != nil {
		return Library{}, viewer, err
	}
	l = l.scopedTo(learnerscope.From(ctx))
	subjects := l.subjects()
	if counts {
		if subjects, err = h.withResources(ctx, viewer, subjects); err != nil {
			return Library{}, viewer, err
		}
		if subjects, err = h.withPractice(ctx, user.ID, subjects); err != nil {
			return Library{}, viewer, err
		}
	}
	return Library{Context: contextOf(l.classes, l.setup, l.hasSetup), Subjects: subjects, Totals: totalsOf(subjects)}, viewer, nil
}

// learning is where the subjects of a learner come from: the classes they are in, and their own set-up.
type learning struct {
	classes  []dbgen.LearnerSubjectClassesRow
	setup    dbgen.LearnerSetupContextRow
	hasSetup bool
	chosen   []dbgen.LearnerSetupSubjectsRow
}

// scopedTo keeps only one kind of work. A learner whose school teaches them no subject yet keeps their own beside it,
// and one with no set-up keeps their classes: neither is left with an empty list.
func (l learning) scopedTo(scope learnerscope.Scope) learning {
	taught := slices.ContainsFunc(l.classes, func(c dbgen.LearnerSubjectClassesRow) bool { return c.SubjectID.Valid })
	switch {
	case scope == learnerscope.School && taught:
		return learning{classes: l.classes}
	case scope == learnerscope.Own && l.hasSetup:
		return learning{setup: l.setup, hasSetup: true, chosen: l.chosen}
	default:
		return l
	}
}

// learning reads the learner's classes and set-up in the curriculum the request is for.
func (h *Handler) learning(ctx context.Context, user identity.User) (library.Viewer, learning, error) {
	viewer, err := h.catalogue.Viewer(ctx, user.ID, user.Role)
	if err != nil {
		return viewer, learning{}, fmt.Errorf("viewer: %w", err)
	}
	track, err := curriculumOf(ctx, h.q, user.ID)
	if err != nil {
		return viewer, learning{}, err
	}
	all, err := h.q.LearnerSubjectClasses(ctx, user.ID)
	if err != nil {
		return viewer, learning{}, fmt.Errorf("classes: %w", err)
	}
	classes := make([]dbgen.LearnerSubjectClassesRow, 0, len(all))
	for _, c := range all {
		if c.TrackID == track {
			classes = append(classes, c)
		}
	}
	setup, hasSetup, chosen, err := h.setup(ctx, user.ID)
	if err != nil {
		return viewer, learning{}, err
	}
	return viewer, learning{classes: classes, setup: setup, hasSetup: hasSetup && setup.TrackID == track, chosen: chosen}, nil
}

// curriculumOf is the curriculum the request is for (docs/global-curriculum-spec.md §5): the one the learner chose
// when it is theirs, else their own set-up's or their only one; 0, so nothing is shown, when they have to choose.
func curriculumOf(ctx context.Context, q *dbgen.Queries, learner int64) (int64, error) {
	c, err := academic.Resolve(ctx, q, learner, academic.SelectionFrom(ctx))
	if errors.Is(err, academic.ErrChooseCurriculum) {
		return 0, nil
	}
	if err != nil {
		return 0, err
	}
	return c.Academic.CurriculumID, nil
}

// setup is the learner's own set-up and its subjects, if they have one.
func (h *Handler) setup(ctx context.Context, learnerID int64) (dbgen.LearnerSetupContextRow, bool, []dbgen.LearnerSetupSubjectsRow, error) {
	setup, err := h.q.LearnerSetupContext(ctx, learnerID)
	if errors.Is(err, pgx.ErrNoRows) {
		return setup, false, nil, nil
	}
	if err != nil {
		return setup, false, nil, fmt.Errorf("set-up: %w", err)
	}
	chosen, err := h.q.LearnerSetupSubjects(ctx, learnerID)
	if err != nil {
		return setup, false, nil, fmt.Errorf("set-up subjects: %w", err)
	}
	return setup, true, chosen, nil
}

// contextOf is the learner's context: their set-up's class first, then their classes' levels and schools.
func contextOf(classes []dbgen.LearnerSubjectClassesRow, setup dbgen.LearnerSetupContextRow, hasSetup bool) Context {
	c := Context{Ready: hasSetup || len(classes) > 0, Levels: []Level{}, Schools: []string{}}
	seenLevel, seenSchool := map[int64]bool{}, map[string]bool{}
	addLevel := func(l Level) {
		if !seenLevel[l.ID] {
			seenLevel[l.ID] = true
			c.Levels = append(c.Levels, l)
		}
	}
	if hasSetup {
		c.Curriculum, c.Country = setup.Curriculum, setup.Country
		addLevel(Level{ID: setup.LevelID, Name: setup.LevelName, Board: setup.Board})
	}
	for _, row := range classes {
		if c.Curriculum == "" {
			c.Curriculum, c.Country = row.Curriculum, row.Country
		}
		addLevel(Level{ID: row.LevelID, Name: row.LevelName, Board: row.Board})
		if row.School != "" && !seenSchool[row.School] {
			seenSchool[row.School] = true
			c.Schools = append(c.Schools, row.School)
		}
	}
	return c
}

// subjects lists the classes as subjects, then the set-up's subjects no class at its level covers.
func (l learning) subjects() []Subject {
	out := l.taught()
	covered := map[pair]bool{}
	for _, s := range out {
		if p, ok := s.pair(); ok {
			covered[p] = true
		}
	}
	for _, s := range l.own() {
		if p, _ := s.pair(); !covered[p] {
			out = append(out, s)
		}
	}
	return out
}

// taught lists the classes as subjects.
func (l learning) taught() []Subject {
	out := make([]Subject, 0, len(l.classes)+len(l.chosen))
	for _, row := range l.classes {
		class := row.ClassID
		s := Subject{Key: "class-" + strconv.FormatInt(class, 10), Name: row.SubjectName, Slug: slug(row.CurriculumSubject),
			Class: &class, Level: Level{ID: row.LevelID, Name: row.LevelName, Board: row.Board}, Topics: row.Topics,
			Kinds: map[string]int64{}, Lessons: row.Lessons, Done: row.Done}
		if row.SubjectID.Valid {
			subject := row.SubjectID.Int64
			s.Subject = &subject
		}
		out = append(out, s)
	}
	return out
}

// own lists the set-up's subjects.
func (l learning) own() []Subject {
	if !l.hasSetup {
		return nil
	}
	setup, out := l.setup, make([]Subject, 0, len(l.chosen))
	for _, row := range l.chosen {
		subject := row.ID
		out = append(out, Subject{Key: "subject-" + strconv.FormatInt(subject, 10), Name: row.Name, Slug: slug(row.Name),
			Subject: &subject, Level: Level{ID: setup.LevelID, Name: setup.LevelName, Board: setup.Board}, Topics: row.Topics,
			Kinds: map[string]int64{}})
	}
	return out
}

func totalsOf(subjects []Subject) Totals {
	t := Totals{Subjects: len(subjects)}
	for _, s := range subjects {
		t.Resources += s.Resources
		t.Lessons += s.Lessons
	}
	return t
}

// filter picks a subject's catalogue items: its curriculum subject at its class level. A class whose school
// subject maps to no curriculum subject has none.
func filter(s Subject) (library.Filter, bool) {
	if s.Subject == nil {
		return library.Filter{}, false
	}
	subject, level := *s.Subject, s.Level.ID
	return library.Filter{Subject: &subject, ClassLevel: &level}, true
}

// withResources is the subjects with how many catalogue items of each the learner may see, by content type. They are
// counted together: every learner opens this list, and a school opens it at once.
func (h *Handler) withResources(ctx context.Context, v library.Viewer, subjects []Subject) ([]Subject, error) {
	places := make([]library.SubjectOfClass, 0, len(subjects))
	for _, s := range subjects {
		if s.Subject != nil {
			places = append(places, library.SubjectOfClass{Level: s.Level.ID, Subject: *s.Subject})
		}
	}
	counted, err := h.catalogue.Counts(ctx, v, places)
	if err != nil {
		return nil, fmt.Errorf("count the subjects' resources: %w", err)
	}
	out := make([]Subject, len(subjects))
	for i, s := range subjects {
		s.Kinds, s.Resources = map[string]int64{}, 0
		if s.Subject != nil {
			for kind, n := range counted[library.SubjectOfClass{Level: s.Level.ID, Subject: *s.Subject}] {
				s.Kinds[kind] = n
				s.Resources += n
			}
		}
		out[i] = s
	}
	return out, nil
}

// withPractice is the subjects with the activities and exercises the learner may open in each.
func (h *Handler) withPractice(ctx context.Context, learnerID int64, subjects []Subject) ([]Subject, error) {
	schools := []int64{}
	if learnerscope.From(ctx) != learnerscope.Own {
		found, err := h.q.LearnerSchoolIDs(ctx, learnerID)
		if err != nil {
			return nil, fmt.Errorf("the learner's schools: %w", err)
		}
		schools = append(schools, found...)
	}
	levels, ids := []int64{}, []int64{}
	for _, s := range subjects {
		if p, ok := s.pair(); ok {
			levels, ids = append(levels, p.level), append(ids, p.subject)
		}
	}
	rows, err := h.q.LearnerSubjectPractice(ctx, dbgen.LearnerSubjectPracticeParams{LearnerID: learnerID, LevelIds: levels, SubjectIds: ids, Schools: schools})
	if err != nil {
		return nil, fmt.Errorf("count the subjects' practice: %w", err)
	}
	counted := make(map[pair]dbgen.LearnerSubjectPracticeRow, len(rows))
	for _, row := range rows {
		counted[pair{level: row.LevelID, subject: row.SubjectID}] = row
	}
	out := make([]Subject, len(subjects))
	for i, s := range subjects {
		if p, ok := s.pair(); ok {
			s.Activities, s.Exercises, s.LatestTopic = counted[p].Activities, counted[p].Exercises, counted[p].LatestTopic
		}
		out[i] = s
	}
	return out, nil
}

func kindsOf(items []library.Item) map[string]int64 {
	kinds := map[string]int64{}
	for _, it := range items {
		kinds[it.ContentType]++
	}
	return kinds
}

// nonSlug is a run of anything but lower-case letters and digits.
var nonSlug = regexp.MustCompile(`[^a-z0-9]+`)

// slug spells a subject's name as the past papers' addresses do: "Social Studies" is "social-studies".
func slug(name string) string {
	return strings.Trim(nonSlug.ReplaceAllString(strings.ToLower(name), "-"), "-")
}

func (h *Handler) page(ctx context.Context, user identity.User, v library.Viewer, s Subject) (Page, error) {
	topics, err := h.topics(ctx, s)
	if err != nil {
		return Page{}, err
	}
	if topics, err = h.withStarted(ctx, user.ID, topics); err != nil {
		return Page{}, err
	}
	lessons, err := h.lessons(ctx, user.ID, s)
	if err != nil {
		return Page{}, err
	}
	p := Page{Subject: s, Topics: topics, Lessons: lessons, Resources: []Resource{}, Activities: []activities.Summary{},
		Projects: []activities.ProjectSummary{}, Practicals: []activities.Summary{}, Exercises: []activities.ExerciseSummary{}}
	if s.Subject != nil {
		place := activities.Place{Learner: user.ID, ClassLevel: s.Level.ID, Subject: *s.Subject}
		if p.Activities, err = h.activities.ForSubject(ctx, place); err != nil {
			return Page{}, fmt.Errorf("activities: %w", err)
		}
		if p.Projects, err = h.activities.ProjectsFor(ctx, place); err != nil {
			return Page{}, fmt.Errorf("projects: %w", err)
		}
		if p.Practicals, err = h.activities.PracticalsFor(ctx, place); err != nil {
			return Page{}, fmt.Errorf("practicals: %w", err)
		}
		if p.Exercises, err = h.activities.ExercisesFor(ctx, place); err != nil {
			return Page{}, fmt.Errorf("exercises: %w", err)
		}
		if s.Class == nil && learnerscope.From(ctx) == learnerscope.Own {
			p = p.maplesOnly()
		}
	}
	f, ok := filter(s)
	if !ok {
		return p, nil
	}
	items, n, err := h.catalogue.List(ctx, v, f, httpx.Page{Number: 1, Limit: maxResources})
	if err != nil {
		return Page{}, fmt.Errorf("resources: %w", err)
	}
	p.Subject.Resources, p.Subject.Kinds = n, kindsOf(items)
	for _, it := range items {
		p.Resources = append(p.Resources, resourceOf(it))
	}
	return p, nil
}

// maplesOnly is the page without the practice the learner's school made.
func (p Page) maplesOnly() Page {
	p.Activities = made(p.Activities, func(a activities.Summary) string { return a.Origin })
	p.Projects = made(p.Projects, func(a activities.ProjectSummary) string { return a.Origin })
	p.Practicals = made(p.Practicals, func(a activities.Summary) string { return a.Origin })
	p.Exercises = made(p.Exercises, func(e activities.ExerciseSummary) string { return e.Origin })
	return p
}

// made keeps the rows Maple made.
func made[T any](rows []T, origin func(T) string) []T {
	out := make([]T, 0, len(rows))
	for _, row := range rows {
		if origin(row) == originMaple {
			out = append(out, row)
		}
	}
	return out
}

func resourceOf(it library.Item) Resource {
	return Resource{ID: it.ID, Title: it.Title, Description: it.Description, ContentType: it.ContentType, Topic: it.Topic,
		TopicName: it.TopicName, Duration: it.DurationSeconds, Cover: it.Cover, PublishedAt: it.PublishedAt}
}

func (h *Handler) topics(ctx context.Context, s Subject) ([]Topic, error) {
	out := []Topic{}
	if s.Subject == nil {
		return out, nil
	}
	rows, err := h.q.CourseTopics(ctx, dbgen.CourseTopicsParams{SubjectID: *s.Subject, ClassLevelID: s.Level.ID})
	if err != nil {
		return nil, fmt.Errorf("topics: %w", err)
	}
	for _, t := range rows {
		topic := Topic{ID: t.ID, Name: t.Name, Strand: t.Strand, SchoolChoice: t.ChoiceName}
		if t.Term.Valid {
			topic.Term = &t.Term.Int16
		}
		out = append(out, topic)
	}
	return out, nil
}

// withStarted is the topics, each saying whether the learner has handed in or tried work on it.
func (h *Handler) withStarted(ctx context.Context, learnerID int64, topics []Topic) ([]Topic, error) {
	ids := make([]int64, len(topics))
	for i, t := range topics {
		ids[i] = t.ID
	}
	started, err := h.q.TopicsStarted(ctx, dbgen.TopicsStartedParams{LearnerID: learnerID, TopicIds: ids})
	if err != nil {
		return nil, fmt.Errorf("topics started: %w", err)
	}
	set := setOf(started)
	out := make([]Topic, len(topics))
	for i, t := range topics {
		t.Started = set[t.ID]
		out[i] = t
	}
	return out, nil
}

func (h *Handler) lessons(ctx context.Context, learnerID int64, s Subject) ([]Lesson, error) {
	out := []Lesson{}
	if s.Class == nil {
		return out, nil
	}
	rows, err := h.q.CourseLessons(ctx, dbgen.CourseLessonsParams{LearnerID: learnerID, ClassID: *s.Class})
	if err != nil {
		return nil, fmt.Errorf("lessons: %w", err)
	}
	for _, l := range rows {
		lesson := Lesson{ID: l.ID, Title: l.Title, Seconds: l.Seconds, Done: course.LessonDone(l)}
		if l.TopicID.Valid {
			topic := l.TopicID.Int64
			lesson.Topic = &topic
		}
		out = append(out, lesson)
	}
	return out, nil
}

func learner(w http.ResponseWriter, r *http.Request) (identity.User, bool) {
	user := identity.UserFrom(r.Context())
	if user.Role != learnerRole {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "The Subject Library is for learners.")
		return user, false
	}
	return user, true
}

func notFound(w http.ResponseWriter) {
	httpx.WriteError(w, http.StatusNotFound, "not_found", "That subject isn't one of yours.")
}

func serverError(w http.ResponseWriter, action string, err error) {
	if errors.Is(err, academic.ErrNotYours) {
		academic.WriteError(w, err)
		return
	}
	if !errors.Is(err, context.Canceled) {
		slog.Error("subjects: "+action, "err", err)
	}
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}
