package main

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

// The marking sample's follow-up plan in the database (markingplan.go has what is read and sent): the lesson, the pages
// and the practice it offers are stored as the practice school's own material on the activity's topic, and everything
// after that is done through Maple's API, by the teacher and by the learner. The squad and the independent task are
// the ones the activity page's seed already made.

const (
	// planBlobDir holds the plan's pages, apart from the course's files.
	planBlobDir   = "library/design-marking-plan/"
	planBookLines = "Total cost is everything spent: the goods and the transport."
	// planOutcome is the outcome the practice is on: profit as a percentage.
	planOutcome = 1
)

// storePlanResources stores the lesson, the pages and the practice the plan offers.
func (a *activityPageSeed) storePlanResources() error {
	return pgx.BeginFunc(a.s.ctx, a.s.pool, func(tx pgx.Tx) error {
		video, _ := a.marking.resource(planVideo)
		if _, err := a.storePlanItem(tx, video, "video", video.Minutes*60); err != nil {
			return err
		}
		if err := a.storePlanPages(tx); err != nil {
			return err
		}
		return a.storePlanExercise(tx)
	})
}

// storePlanItem stores a library item of the school's on the activity's topic. Its description is why it is offered.
func (a *activityPageSeed) storePlanItem(tx pgx.Tx, r planResource, contentType string, seconds int) (string, error) {
	return a.storeItem(tx, r, contentType, seconds, a.place.topics[0])
}

func (a *activityPageSeed) storeItem(tx pgx.Tx, r planResource, contentType string, seconds int, topic int64) (string, error) {
	var id string
	err := tx.QueryRow(a.s.ctx, `INSERT INTO resources_contentitem (id, title, description, content_type, owner_type, school_level,
		  visibility_scope, publication_status, moderation_status, rejection_reason, external_url, mime_type, vimeo_video_id,
		  vimeo_upload_status, language, version, is_featured, created_at, updated_at, published_at, uploaded_by_id,
		  owner_institution_id, class_level_id, subject_id, topic_id, duration_seconds)
		VALUES (gen_random_uuid(), $1, $2, $3, 'institution', '', 'institution', 'published', 'approved', '', '', '', '', 'none', 'en', 1, false,
		  now(), now(), now(), $4, $5, $6, $7, $8, $9)
		RETURNING id::text`, r.Title, r.Why, contentType, a.teacher, a.school, a.place.level, a.place.subject, topic, seconds).Scan(&id)
	if err != nil {
		return "", fmt.Errorf("%s: %w", r.Title, err)
	}
	return id, nil
}

// storePlanPages stores the book's pages, with a page that opens in the reader.
func (a *activityPageSeed) storePlanPages(tx pgx.Tx) error {
	book, _ := a.marking.resource(planBook)
	id, err := a.storePlanItem(tx, book, "textbook", book.Minutes*60)
	if err != nil {
		return err
	}
	data := samplePagePDF(book.Title, planBookLines, "Percentage profit = profit ÷ total cost × 100.")
	sum := sha256.Sum256(data)
	key := planBlobDir + hex.EncodeToString(sum[:16])
	if err := a.blobs.Put(a.s.ctx, key, data); err != nil {
		return fmt.Errorf("store %s: %w", book.Title, err)
	}
	if _, err := tx.Exec(a.s.ctx, `INSERT INTO library_files (item_id, content_type, size_bytes, sha256, storage_key, uploaded_by, file_name)
		VALUES ($1::uuid, 'application/pdf', $2, $3, $4, $5, $6)`, id, len(data), hex.EncodeToString(sum[:]), key, a.teacher, slugOf(book.Title)+".pdf"); err != nil {
		return fmt.Errorf("the file of %s: %w", book.Title, err)
	}
	return nil
}

// storePlanExercise stores the practice as the school's exercise on the outcome the work was weakest on.
func (a *activityPageSeed) storePlanExercise(tx pgx.Tx) error {
	r, _ := a.marking.resource(planExercise)
	var outcome any
	if planOutcome < len(a.place.outcomes) {
		outcome = a.place.outcomes[planOutcome]
	}
	var id int64
	if err := tx.QueryRow(a.s.ctx, `INSERT INTO exercises (title, instructions, curriculum_version_id, class_level_id, subject_id, topic_id,
		  outcome_id, difficulty, origin, institution_id, status, published_at, created_by)
		SELECT $1, 'Answer every question, then check your work.', cv.id, l.id, $3, $4, $5, 'standard', 'school', $6, 'published', now(), $7
		FROM curriculum_classlevel l
		JOIN curriculum_curriculumversion cv ON cv.education_level_id = l.level_id AND cv.status IN ('approved', 'active')
		WHERE l.id = $2 ORDER BY (cv.status = 'active') DESC, cv.id DESC LIMIT 1
		RETURNING id`, r.Title, a.place.level, a.place.subject, a.place.topics[0], outcome, a.school, a.teacher).Scan(&id); err != nil {
		return fmt.Errorf("%s: %w", r.Title, err)
	}
	for i, q := range profitQuestions {
		if _, err := tx.Exec(a.s.ctx, `INSERT INTO exercise_questions (exercise_id, position, type, prompt, options, answer, unit, explanation)
			VALUES ($1, $2, $3, $4, $5, $6, '', $7)`, id, i+1, q.kind, q.prompt, q.options, q.answer, q.explanation); err != nil {
			return fmt.Errorf("question %d of %s: %w", i+1, r.Title, err)
		}
	}
	return nil
}

// markWorking has the teacher highlight the line where the percentage profit was worked out and write the sample's
// comment on it.
func (a *activityPageSeed) markWorking(work int64) error {
	view, err := a.p.call(a.teacher, http.MethodGet, fmt.Sprintf("/api/v1/activities/attempts/%d/", work), nil, 0, http.StatusOK)
	if err != nil {
		return err
	}
	line, err := workingLine(view, a.marking.Submission.Working.Lines[0].Text)
	if err != nil {
		return err
	}
	at := fmt.Sprintf("/api/v1/activities/attempts/%d/working/", work)
	if _, err := a.p.call(a.teacher, http.MethodPut, at, map[string]any{"part": line["part"], "line": line["line"], "highlighted": true, "mark": nil}, 0, http.StatusOK); err != nil {
		return fmt.Errorf("highlight the working: %w", err)
	}
	for _, text := range a.marking.Submission.Working.Lines[0].Comments {
		if _, err := a.p.call(a.teacher, http.MethodPost, at+"comments/", map[string]any{"part": line["part"], "line": line["line"], "text": text}, 0, http.StatusCreated); err != nil {
			return fmt.Errorf("comment on the working: %w", err)
		}
	}
	return nil
}

// workingLine is the line of a learner's working that holds text.
func workingLine(view map[string]any, text string) (map[string]any, error) {
	for _, l := range anyList(view["working"]) {
		line, _ := l.(map[string]any)
		if strings.Contains(asString(line["text"]), text) {
			return line, nil
		}
	}
	return nil, fmt.Errorf("no line of the working holds %q", text)
}

// planOffers reads what the server offers for the work's gap, by the sample's kinds, and confirms each is the sample's.
func (a *activityPageSeed) planOffers(work int64) (map[string]string, error) {
	view, err := a.p.call(a.teacher, http.MethodGet, fmt.Sprintf("/api/v1/activities/attempts/%d/follow-up-plan/", work), nil, 0, http.StatusOK)
	if err != nil {
		return nil, err
	}
	names := map[string]string{"video": planVideo, "book": planBook, "exercise": planExercise, "squad": planSquad, "task": planTask}
	refs := map[string]string{}
	var wrong []string
	for _, c := range anyList(view["candidates"]) {
		got, _ := c.(map[string]any)
		kind := names[asString(got["kind"])]
		want, _ := a.marking.resource(kind)
		if kind == planSquad {
			// The sample writes the kind into the squad's name; the squad has the name the learner's page gives it.
			want.Title = a.sample.Squad.Name
		}
		if got["title"] != want.Title || asInt(got["minutes"]) != want.Minutes || refs[kind] != "" {
			wrong = append(wrong, fmt.Sprintf("a %v called %v of %v minutes is offered, want %s of %d", got["kind"], got["title"], got["minutes"], want.Title, want.Minutes))
			continue
		}
		refs[kind] = asString(got["ref"])
	}
	for _, kind := range names {
		if refs[kind] == "" {
			wrong = append(wrong, "no "+kind+" is offered")
		}
	}
	if len(wrong) > 0 {
		slices.Sort(wrong)
		return nil, errors.New("the follow-up plan does not offer what the sample does: " + strings.Join(wrong, "; "))
	}
	return refs, nil
}

// schedulePlan has the teacher schedule the sample's plan and give each item its own day.
func (a *activityPageSeed) schedulePlan(work int64) error {
	refs, err := a.planOffers(work)
	if err != nil {
		return err
	}
	now := time.Now()
	body, err := a.marking.planBody(refs, a.marked.name, a.sample.markedLearner(), now)
	if err != nil {
		return err
	}
	view, err := a.p.call(a.teacher, http.MethodPost, fmt.Sprintf("/api/v1/activities/attempts/%d/follow-up-plan/schedule/", work), body, 0, http.StatusCreated)
	if err != nil {
		return fmt.Errorf("schedule the follow-up plan: %w", err)
	}
	plan, _ := view["follow_up_plan"].(map[string]any)
	days, err := a.marking.planStandings(now)
	if err != nil {
		return err
	}
	for _, kind := range []string{planVideo, planSquad} {
		if days[kind].on == body["due_on"] {
			continue
		}
		if _, err := a.p.call(a.teacher, http.MethodPost, fmt.Sprintf("/api/v1/activities/follow-up-plans/%d/reschedule/", asInt(plan["id"])),
			map[string]any{"ref": refs[kind], "on": days[kind].on}, 0, http.StatusOK); err != nil {
			return fmt.Errorf("give the %s its day: %w", kind, err)
		}
	}
	return nil
}

// startPlan has the learner watch the plan's lesson and say so.
func (a *activityPageSeed) startPlan(work int64) error {
	video, _ := a.marking.resource(planVideo)
	set, err := a.s.scalar(`SELECT r.id FROM study_recommendations r JOIN activity_follow_up_plans p ON p.id = r.follow_up_plan_id
		WHERE p.source_attempt_id = $1 AND r.resource_title = $2 AND r.status = 'active'`, work, video.Title)
	if err != nil {
		return fmt.Errorf("the study set from %s: %w", video.Title, err)
	}
	for _, kind := range []string{"opened", "finished"} {
		if _, err := a.p.call(a.marked.id, http.MethodPost, fmt.Sprintf("/api/v1/learner/study-recommendations/%d/events/", set),
			map[string]any{"event_id": fmt.Sprintf("design-plan-%d-%s", set, kind), "kind": kind, "note": ""}, 0, http.StatusCreated); err != nil {
			return fmt.Errorf("%s %s %s: %w", a.marked.name, kind, video.Title, err)
		}
	}
	return nil
}

// checkPlan reads the work back as its teacher and confirms the plan, the marks on the working and the history are the
// sample's.
func (a *activityPageSeed) checkPlan(work int64) error {
	view, err := a.p.call(a.teacher, http.MethodGet, fmt.Sprintf("/api/v1/activities/attempts/%d/", work), nil, 0, http.StatusOK)
	if err != nil {
		return err
	}
	want, err := a.marking.planStandings(time.Now())
	if err != nil {
		return err
	}
	names := map[string]string{"video": planVideo, "exercise": planExercise, "squad": planSquad, "task": planTask, "retention": planRetention}
	var wrong []string
	plan, _ := view["follow_up_plan"].(map[string]any)
	for _, i := range anyList(plan["items"]) {
		it, _ := i.(map[string]any)
		kind := names[asString(it["kind"])]
		if got := (planStanding{asString(it["on"]), asString(it["status"])}); got != want[kind] {
			wrong = append(wrong, fmt.Sprintf("the plan's %v stands %+v, want %+v", it["kind"], got, want[kind]))
		}
		delete(want, kind)
	}
	for kind := range want {
		wrong = append(wrong, "the plan has no "+kind)
	}
	line, err := workingLine(view, a.marking.Submission.Working.Lines[0].Text)
	if err != nil {
		return err
	}
	if comments := anyList(line["comments"]); line["highlighted"] != true || len(comments) != len(a.marking.Submission.Working.Lines[0].Comments) {
		wrong = append(wrong, fmt.Sprintf("the line of working is highlighted %v with %d comments", line["highlighted"], len(comments)))
	}
	var kinds []string
	for _, e := range anyList(view["history"]) {
		event, _ := e.(map[string]any)
		kinds = append(kinds, asString(event["kind"]))
	}
	if told := []string{"submitted", "second_part", "assessed", "plan_scheduled", "study_done"}; !slices.Equal(kinds, told) {
		wrong = append(wrong, fmt.Sprintf("the history tells %v, want %v", kinds, told))
	}
	if len(wrong) > 0 {
		return errors.New("the marking sample's follow-up plan is not as planned: " + strings.Join(wrong, "; "))
	}
	return nil
}
