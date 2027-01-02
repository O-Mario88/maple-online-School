package subjects

// A learner's progress and portfolio (docs/curriculum-cbc.md, 7c; specification §36, §50–52). Four measures are kept
// apart and never added together: curriculum coverage (what of the topics' resources and lessons they opened or
// attended), learning activities (what they handed in), practice (how their exercises read) and competency achievement
// (the level a teacher last assessed each outcome at). Opening a book, watching a lesson or practising never counts as
// competency. Everything is worked out when asked from what earlier phases record, for the learner themself or, read-only, for
// their class teacher and verified parent (learnerview; Edwin, 17 Dec 2026).

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/activities"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/learnerview"
	"github.com/O-Mario88/maple-online-School/api/internal/library"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/studyrecs"
)

const (
	pathProgress  = "/api/v1/learner/progress/"
	pathPortfolio = "/api/v1/learner/portfolio/"
	// pathViewedProgress is a learner's progress as their class teacher or verified parent reads it.
	pathViewedProgress = "/api/v1/learners/{id}/progress/"
)

// progressInput is everything the learner's progress is worked out from.
type progressInput struct {
	subjects      []subjectInput
	activities    []dbgen.ProgressActivitiesRow
	assessments   map[int64]dbgen.ProgressAssessmentsRow   // by attempt
	verifications map[int64]dbgen.ProgressVerificationsRow // by attempt
	teams         map[int64]dbgen.ProgressTeamsRow         // by activity
	reviews       []dbgen.ProgressProjectReviewsRow        // newest first
	exercises     []dbgen.ProgressExercisesRow
	byOutcome     []dbgen.ExerciseOutcomeBestsRow // of the exercises whose questions practise outcomes of their own
	evidence      []dbgen.ProgressEvidenceRow     // newest first
	marked        map[int64]float64               // by topic, the latest assignment's mark where it speaks for the topic alone
	begun         map[int64]bool                  // the topics the learner has handed in or tried work on
	skills        []dbgen.ProgressSkillsRow
	transferred   map[int64]bool          // the outcomes shown again on unfamiliar work
	study         map[int64]studyrecs.Set // by outcome, what a teacher set and still stands
}

// subjectInput is one of the learner's subjects with its curriculum: the version it is measured against, its
// topics and their outcomes, its class's lessons, and (for coverage) the items on each topic they may see.
type subjectInput struct {
	Subject
	curriculum string
	version    int64 // the curriculum version it is measured against; 0 for none
	topics     []Topic
	toCome     map[int64]bool // the topics of a term that has not begun
	outcomes   []dbgen.CoverageOutcomesRow
	lessons    []Lesson
	items      map[int64][]string // by topic
	opened     map[string]bool
}

// pair is a class level and a curriculum subject: where an activity or exercise belongs.
type pair struct{ level, subject int64 }

// pair is the class level and curriculum subject this is; false when it maps to no curriculum subject.
func (s Subject) pair() (pair, bool) {
	if s.Subject == nil {
		return pair{}, false
	}
	return pair{s.Level.ID, *s.Subject}, true
}

func (h *Handler) progress(w http.ResponseWriter, r *http.Request) {
	if user, ok := learner(w, r); ok {
		h.serveProgress(w, r, learnerview.View{Learner: user})
	}
}

// viewedProgress is a learner's progress read by their class teacher or verified parent (learnerview).
func (h *Handler) viewedProgress(w http.ResponseWriter, r *http.Request) {
	if v, ok := learnerview.FromRequest(w, r, h.pool); ok {
		h.serveProgress(w, r, v)
	}
}

func (h *Handler) serveProgress(w http.ResponseWriter, r *http.Request, v learnerview.View) {
	user := v.Learner
	lib, viewer, err := h.build(r.Context(), user, false)
	if err != nil {
		serverError(w, "progress", err)
		return
	}
	in, err := h.gather(r.Context(), user, viewer, readable(v, lib.Subjects), true)
	if err != nil {
		serverError(w, "progress", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, overviewOf(lib.Context, in))
}

func (h *Handler) subjectProgress(w http.ResponseWriter, r *http.Request) {
	if user, ok := learner(w, r); ok {
		h.serveSubjectProgress(w, r, learnerview.View{Learner: user})
	}
}

// viewedSubjectProgress is one of a learner's subjects read by their class teacher or verified parent.
func (h *Handler) viewedSubjectProgress(w http.ResponseWriter, r *http.Request) {
	if v, ok := learnerview.FromRequest(w, r, h.pool); ok {
		h.serveSubjectProgress(w, r, v)
	}
}

// readable are the learner's subjects the reader may read: all of them for the learner and their parent, only those
// of the classes they teach the learner for a teacher (Edwin, 17 Dec 2026).
func readable(v learnerview.View, subjects []Subject) []Subject {
	if v.TaughtBy == 0 {
		return subjects
	}
	out := []Subject{}
	for _, s := range subjects {
		if s.Class != nil && v.Teaches(*s.Class) {
			out = append(out, s)
		}
	}
	return out
}

func (h *Handler) serveSubjectProgress(w http.ResponseWriter, r *http.Request, v learnerview.View) {
	user := v.Learner
	viewer, s, ok := h.subjectOf(w, r, user)
	if !ok {
		return
	}
	if len(readable(v, []Subject{s})) == 0 {
		notFound(w)
		return
	}
	in, err := h.gather(r.Context(), user, viewer, []Subject{s}, true)
	if err != nil {
		serverError(w, "subject progress", err)
		return
	}
	page := subjectPageOf(in, in.subjects[0])
	if page.Constructs, err = h.constructRecord(r.Context(), user.ID, in.subjects[0]); err != nil {
		serverError(w, "subject progress", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, page)
}

// constructRecord is the learner's construct record in an Advanced Secondary subject (docs/curriculum-ncdc.md,
// N5d): nil where the subject is not assessed by constructs on its curriculum version.
func (h *Handler) constructRecord(ctx context.Context, learnerID int64, s subjectInput) (*activities.ConstructRecord, error) {
	if s.Subject.Subject == nil || s.version == 0 {
		return nil, nil
	}
	records, err := activities.ConstructRecords(ctx, h.q, s.version, *s.Subject.Subject, []int64{learnerID})
	if err != nil {
		return nil, err
	}
	record, ok := records[learnerID]
	if !ok {
		return nil, nil
	}
	return &record, nil
}

func (h *Handler) portfolio(w http.ResponseWriter, r *http.Request) {
	user, ok := learner(w, r)
	if !ok {
		return
	}
	lib, viewer, err := h.build(r.Context(), user, false)
	if err != nil {
		serverError(w, "portfolio", err)
		return
	}
	in, err := h.gather(r.Context(), user, viewer, lib.Subjects, false)
	if err != nil {
		serverError(w, "portfolio", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, portfolioOf(in))
}

// gather reads the learner's progress for the subjects; with coverage, also what of each topic they opened.
func (h *Handler) gather(ctx context.Context, user identity.User, v library.Viewer, subjects []Subject, coverage bool) (progressInput, error) {
	in := progressInput{subjects: make([]subjectInput, 0, len(subjects))}
	versions := map[int64]*dbgen.ProgressVersionRow{}
	for _, s := range subjects {
		si, err := h.curriculumOf(ctx, user.ID, s, versions, coverage)
		if err != nil {
			return in, err
		}
		in.subjects = append(in.subjects, si)
	}
	if err := h.gatherWork(ctx, user.ID, &in); err != nil {
		return in, err
	}
	var err error
	if in.study, err = studyrecs.SetFor(ctx, h.pool, user.ID); err != nil {
		return in, fmt.Errorf("study set: %w", err)
	}
	if coverage {
		if err := h.gatherCoverage(ctx, user.ID, v, &in); err != nil {
			return in, err
		}
	}
	return in, nil
}

// curriculumOf is a subject's curriculum version, topics and outcomes, and with lessons its class's lessons.
func (h *Handler) curriculumOf(ctx context.Context, learnerID int64, s Subject, versions map[int64]*dbgen.ProgressVersionRow, lessons bool) (subjectInput, error) {
	si := subjectInput{Subject: s, topics: []Topic{}, outcomes: []dbgen.CoverageOutcomesRow{}, lessons: []Lesson{},
		items: map[int64][]string{}, opened: map[string]bool{}}
	var err error
	if si.topics, err = h.topics(ctx, s); err != nil {
		return si, err
	}
	if lessons {
		if si.lessons, err = h.lessons(ctx, learnerID, s); err != nil {
			return si, err
		}
	}
	if s.Subject == nil {
		return si, nil
	}
	version, seen := versions[s.Level.ID]
	if !seen {
		row, err := h.q.ProgressVersion(ctx, s.Level.ID)
		switch {
		case errors.Is(err, pgx.ErrNoRows):
		case err != nil:
			return si, fmt.Errorf("curriculum version: %w", err)
		default:
			version = &row
		}
		versions[s.Level.ID] = version
	}
	if version == nil {
		return si, nil
	}
	si.curriculum, si.version = version.CurriculumName, version.ID
	si.outcomes, err = h.q.CoverageOutcomes(ctx, dbgen.CoverageOutcomesParams{ClassLevelID: s.Level.ID, VersionID: version.ID,
		SubjectID: pgtype.Int8{Int64: *s.Subject, Valid: true}})
	if err != nil {
		return si, fmt.Errorf("outcomes: %w", err)
	}
	today := time.Now().In(digestZone)
	toCome, err := h.q.ProgressTopicsToCome(ctx, dbgen.ProgressTopicsToComeParams{ClassLevelID: s.Level.ID, SubjectID: *s.Subject,
		Today: pgtype.Date{Time: today, Valid: true}})
	if err != nil {
		return si, fmt.Errorf("topics of a term to come: %w", err)
	}
	si.toCome = setOf(toCome)
	return si, nil
}

func setOf(ids []int64) map[int64]bool {
	out := make(map[int64]bool, len(ids))
	for _, id := range ids {
		out[id] = true
	}
	return out
}

// gatherWork reads the learner's activities, assessments, projects, exercises, evidence and the skills involved.
func (h *Handler) gatherWork(ctx context.Context, learnerID int64, in *progressInput) error {
	levels, subjects := []int64{}, []int64{}
	seen := map[pair]bool{}
	for _, s := range in.subjects {
		if p, ok := s.pair(); ok && !seen[p] {
			seen[p] = true
			levels, subjects = append(levels, p.level), append(subjects, p.subject)
		}
	}
	schools, err := h.q.LearnerSchoolIDs(ctx, learnerID)
	if err != nil {
		return fmt.Errorf("schools: %w", err)
	}
	if in.activities, err = h.q.ProgressActivities(ctx, dbgen.ProgressActivitiesParams{LevelIds: levels, SubjectIds: subjects,
		LearnerID: learnerID, Schools: schools}); err != nil {
		return fmt.Errorf("activities: %w", err)
	}
	if in.exercises, err = h.q.ProgressExercises(ctx, dbgen.ProgressExercisesParams{LearnerID: learnerID, LevelIds: levels,
		SubjectIds: subjects, Schools: schools}); err != nil {
		return fmt.Errorf("exercises: %w", err)
	}
	ids := make([]int64, len(in.exercises))
	for i, e := range in.exercises {
		ids[i] = e.ID
	}
	if in.byOutcome, err = h.q.ExerciseOutcomeBests(ctx, dbgen.ExerciseOutcomeBestsParams{ExerciseIds: ids, LearnerIds: []int64{learnerID}}); err != nil {
		return fmt.Errorf("exercises by outcome: %w", err)
	}
	if err := h.gatherAssessments(ctx, in); err != nil {
		return err
	}
	if err := h.gatherProjects(ctx, learnerID, in); err != nil {
		return err
	}
	if in.evidence, err = h.q.ProgressEvidence(ctx, learnerID); err != nil {
		return fmt.Errorf("evidence: %w", err)
	}
	marked, err := h.q.ProgressMarkedTopics(ctx, learnerID)
	if err != nil {
		return fmt.Errorf("marked assignments: %w", err)
	}
	in.marked = map[int64]float64{}
	for _, m := range marked {
		in.marked[m.TopicID] = m.Percent
	}
	topics := []int64{}
	for _, s := range in.subjects {
		for _, t := range s.topics {
			topics = append(topics, t.ID)
		}
	}
	begun, err := h.q.TopicsStarted(ctx, dbgen.TopicsStartedParams{LearnerID: learnerID, TopicIds: topics})
	if err != nil {
		return fmt.Errorf("topics started: %w", err)
	}
	in.begun = setOf(begun)
	transferred, err := h.q.ProgressTransferred(ctx, learnerID)
	if err != nil {
		return fmt.Errorf("outcomes shown on unfamiliar work: %w", err)
	}
	in.transferred = setOf(transferred)
	if in.skills, err = h.q.ProgressSkills(ctx, skillIDs(in.activities)); err != nil {
		return fmt.Errorf("skills: %w", err)
	}
	return nil
}

// gatherAssessments reads the latest assessment of each attempt and how each practical was verified.
func (h *Handler) gatherAssessments(ctx context.Context, in *progressInput) error {
	attempts := []int64{}
	for _, a := range in.activities {
		if a.AttemptID != 0 {
			attempts = append(attempts, a.AttemptID)
		}
	}
	in.assessments, in.verifications = map[int64]dbgen.ProgressAssessmentsRow{}, map[int64]dbgen.ProgressVerificationsRow{}
	assessed, err := h.q.ProgressAssessments(ctx, attempts)
	if err != nil {
		return fmt.Errorf("assessments: %w", err)
	}
	for _, a := range assessed {
		in.assessments[a.AttemptID] = a
	}
	verified, err := h.q.ProgressVerifications(ctx, attempts)
	if err != nil {
		return fmt.Errorf("verifications: %w", err)
	}
	for _, v := range verified {
		in.verifications[v.AttemptID] = v
	}
	return nil
}

func (h *Handler) gatherProjects(ctx context.Context, learnerID int64, in *progressInput) error {
	teams, err := h.q.ProgressTeams(ctx, learnerID)
	if err != nil {
		return fmt.Errorf("teams: %w", err)
	}
	in.teams = map[int64]dbgen.ProgressTeamsRow{}
	for _, t := range teams {
		in.teams[t.ActivityID] = t
	}
	if in.reviews, err = h.q.ProgressProjectReviews(ctx, learnerID); err != nil {
		return fmt.Errorf("project reviews: %w", err)
	}
	return nil
}

// gatherCoverage finds the catalogue items on each topic the learner may see and which of them they opened.
func (h *Handler) gatherCoverage(ctx context.Context, learnerID int64, v library.Viewer, in *progressInput) error {
	topics := []int64{}
	for _, s := range in.subjects {
		for _, t := range s.topics {
			topics = append(topics, t.ID)
		}
	}
	placed, err := h.q.ProgressPlacements(ctx, topics)
	if err != nil {
		return fmt.Errorf("placements: %w", err)
	}
	visible, err := h.visibleItems(ctx, v, placed)
	if err != nil {
		return err
	}
	ids := make([]string, 0, len(visible))
	for id := range visible {
		ids = append(ids, id)
	}
	opened, err := h.q.ProgressOpened(ctx, dbgen.ProgressOpenedParams{LearnerID: learnerID, ItemIds: ids})
	if err != nil {
		return fmt.Errorf("opened: %w", err)
	}
	byTopic := map[int64][]string{}
	for _, p := range placed {
		if visible[p.ItemID] {
			byTopic[p.TopicID] = append(byTopic[p.TopicID], p.ItemID)
		}
	}
	for i := range in.subjects {
		for _, t := range in.subjects[i].topics {
			in.subjects[i].items[t.ID] = byTopic[t.ID]
		}
		for _, id := range opened {
			in.subjects[i].opened[id] = true
		}
	}
	return nil
}

// visibleItems is which of the placed items the learner may see, asked of the library maxResources at a time.
func (h *Handler) visibleItems(ctx context.Context, v library.Viewer, placed []dbgen.ProgressPlacementsRow) (map[string]bool, error) {
	ids, seen := []string{}, map[string]bool{}
	for _, p := range placed {
		if !seen[p.ItemID] {
			seen[p.ItemID] = true
			ids = append(ids, p.ItemID)
		}
	}
	visible := map[string]bool{}
	for start := 0; start < len(ids); start += maxResources {
		batch := ids[start:min(start+maxResources, len(ids))]
		items, _, err := h.catalogue.List(ctx, v, library.Filter{IDs: batch}, httpx.Page{Number: 1, Limit: maxResources})
		if err != nil {
			return nil, fmt.Errorf("visible items: %w", err)
		}
		for _, it := range items {
			visible[it.ID] = true
		}
	}
	return visible, nil
}

func skillIDs(rows []dbgen.ProgressActivitiesRow) []int64 {
	ids, seen := []int64{}, map[int64]bool{}
	for _, a := range rows {
		for _, id := range a.SkillIds {
			if !seen[id] {
				seen[id] = true
				ids = append(ids, id)
			}
		}
	}
	return ids
}
