package assignmentfeedback

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/assignmentwork"
	"github.com/O-Mario88/maple-online-School/api/internal/peerreview"
	"github.com/O-Mario88/maple-online-School/api/internal/setpapers"
	"github.com/O-Mario88/maple-online-School/api/internal/workband"
	"github.com/O-Mario88/maple-online-School/api/internal/workrubric"
)

// independentSchool is where a teacher who isn't staff at the class's school teaches from.
const independentSchool = "Maple Online School"

type (
	// Feedback is a marked assignment as the learner reads it.
	Feedback struct {
		Ref          string     `json:"ref"`
		AssessmentID int64      `json:"assessment_id"`
		Title        string     `json:"title"`
		Subject      string     `json:"subject"`
		SubmittedAt  *time.Time `json:"submitted_at"`
		MarkedAt     time.Time  `json:"marked_at"`
		Score        float64    `json:"score"`
		MaxScore     float64    `json:"max_score"`
		Percent      int        `json:"percent"`
		Framework    string     `json:"framework"`
		Level        string     `json:"level"`
		// Bands are the levels a mark on this work can reach, highest first; empty where the curriculum reports none.
		Bands     []workband.Band `json:"bands"`
		Verdict   string          `json:"verdict"`
		Summary   string          `json:"summary"`
		Comment   string          `json:"comment"`
		Rubric    string          `json:"rubric"`
		Criteria  []Criterion     `json:"criteria"`
		Skills    []Skill         `json:"skills"`
		Teacher   Teacher         `json:"teacher"`
		Voice     *Voice          `json:"voice"`
		Video     *Video          `json:"video"`
		Pages     []Page          `json:"pages"`
		PDFPath   string          `json:"pdf_path"`
		NextSteps string          `json:"next_steps"`
		Practice  *Practice       `json:"practice"`
		ThreadID  *int64          `json:"thread_id"`
		// QuickComments are the short remarks the teacher picked, and ChangeReason why the mark changed; "" where it never did.
		QuickComments []string `json:"quick_comments"`
		ChangeReason  string   `json:"change_reason"`
		// Attempts are every time the learner handed the work in, the marked one last; LateSeconds is how late that one was.
		Attempts    []assignmentwork.Attempt `json:"attempts"`
		LateSeconds int64                    `json:"late_seconds"`
		// Thinking is the learner's own plan and look back; null for work that asks for no steps.
		Thinking *assignmentwork.Thinking `json:"thinking"`
		// ModelAnswer is the answer the teacher would give; "" where they wrote none, or someone can still hand the work in.
		ModelAnswer string `json:"model_answer"`
		// PeerReview is whether learners read each other's work, and PeerReviews what classmates said about this one.
		PeerReview  bool                  `json:"peer_review"`
		PeerReviews []peerreview.Received `json:"peer_reviews"`
	}
	// Skill is something the teacher saw the learner do.
	Skill struct {
		Label string `json:"label"`
		Icon  string `json:"icon"`
	}
	// Teacher is who marked the work. Handle is their public page, when they have one.
	Teacher struct {
		ID          int64  `json:"id"`
		Name        string `json:"name"`
		Role        string `json:"role"`
		CountryCode string `json:"country_code"`
		Verified    bool   `json:"verified"`
		Photo       string `json:"photo"`
		Handle      string `json:"handle"`
	}
	Voice struct {
		URL     string `json:"url"`
		Seconds int    `json:"seconds"`
	}
	Video struct {
		URL        string    `json:"url"`
		Seconds    int       `json:"seconds"`
		Title      string    `json:"title"`
		Text       string    `json:"text"`
		Frame      string    `json:"frame"`
		Chapters   []Chapter `json:"chapters"`
		Transcript []Line    `json:"transcript"`
	}
	Chapter struct {
		At    int    `json:"at"`
		Title string `json:"title"`
	}
	Line struct {
		At   int    `json:"at"`
		Text string `json:"text"`
	}
	Page struct {
		Image string `json:"image"`
		Note  string `json:"note"`
	}
	// Practice is a few questions on what the learner missed.
	Practice struct {
		Topic     string     `json:"topic"`
		Questions []Question `json:"questions"`
		Result    *Result    `json:"result"`
	}
	Question struct {
		Text        string   `json:"text"`
		Options     []string `json:"options"`
		Answer      int      `json:"answer"`
		Explanation string   `json:"explanation"`
		Group       string   `json:"group"`
	}
	// Result is the learner's last try at the practice.
	Result struct {
		Picks       []int32   `json:"picks"`
		Correct     int       `json:"correct"`
		Total       int       `json:"total"`
		CompletedAt time.Time `json:"completed_at"`
	}
)

// mark is a teacher's mark on a learner's work with everything sent with it.
type mark struct {
	brief, grade, assessment, teacher      int64
	submission                             int64
	ref, title, subject, track             string
	submittedAt                            *time.Time
	markedAt                               time.Time
	score, maxScore                        float64
	comment, summary, nextSteps            string
	scores                                 map[string]float64
	notes                                  map[string]string
	skills                                 []Skill
	name, country, school, handle, avatar  string
	verified                               bool
	voice, video, videoFrame               *string
	voiceSeconds, videoSeconds             int
	videoTitle, videoText, practiceSubject string
	chapters                               []Chapter
	transcript                             []Line
	practice                               []Question
	thread                                 *int64
	own                                    []workrubric.Line // the rubric the teacher wrote for the work
	paper                                  []setpapers.Line  // the lines of a past paper's result
	bands                                  []workband.Band   // what a mark on this work is called
	quick                                  []string
	reason                                 string // why the mark changed
	model                                  string // the answer the teacher would give
	attempts                               []assignmentwork.Attempt
}

// The mark on the learner's latest hand-in. The teacher is the one who set the work: only they can mark it.
const readMarkSQL = `
	SELECT g.id, a.id, b.ref_key, a.title, b.subject_name, COALESCE(cls.track, ''), s.submitted_at, g.graded_at,
	       g.score::float8, a.max_score::float8, COALESCE(g.teacher_feedback, ''), g.rubric_scores,
	       t.id, t.full_name, t.country_code, t.verified_at IS NOT NULL, COALESCE(cls.school, ''), COALESCE(sf.handle, ''),
	       COALESCE(sf.avatar_asset, t.photo_key, ''),
	       COALESCE(f.summary, ''), COALESCE(f.next_steps, ''), COALESCE(f.criterion_notes, '{}'), COALESCE(f.skills, '[]'),
	       f.voice_media::text, COALESCE(f.voice_seconds, 0), f.video_media::text, f.video_frame::text, COALESCE(f.video_seconds, 0),
	       COALESCE(f.video_title, ''), COALESCE(f.video_text, ''), COALESCE(f.video_chapters, '[]'), COALESCE(f.video_transcript, '[]'),
	       COALESCE(f.practice_topic, ''), COALESCE(f.practice, '[]'),
	       (SELECT m.id FROM msg_threads m WHERE m.kind = 'direct' AND m.staff_id = t.id AND m.student_id = b.learner_user_id), b.learner_user_id,
	       g.quick_comments, CASE WHEN g.version > 1 THEN g.change_reason ELSE '' END, s.id,
	       CASE WHEN COALESCE(a.due_at, now()) <= now() AND NOT EXISTS (
	                SELECT 1 FROM work_returns o JOIN assessments_submission os ON os.id = o.submission_id
	                WHERE os.assessment_id = a.id AND o.came_back_at IS NULL AND o.hand_in_by > now())
	            THEN a.model_answer ELSE '' END
	FROM learner_assignment_briefs b
	JOIN assessments_assessment a ON a.id = b.assessment_id
	JOIN accounts_user t ON t.id = a.created_by_id
	JOIN LATERAL (SELECT id, submitted_at FROM assessments_submission x
	              WHERE x.assessment_id = a.id AND x.student_id = b.learner_user_id ORDER BY x.id DESC LIMIT 1) s ON true
	JOIN grading_graderecord g ON g.submission_id = s.id
	LEFT JOIN grade_feedback f ON f.grade_id = g.id
	LEFT JOIN teacher_storefronts sf ON sf.user_id = t.id AND sf.published AND t.is_active
	LEFT JOIN LATERAL (
		SELECT tr.code AS track, (SELECT i.name FROM institutions_institution i
		                          JOIN institutions_institutionmembership im ON im.institution_id = i.id AND im.status = 'active'
		                          WHERE i.id = c.institution_id AND im.user_id = t.id LIMIT 1) AS school
		FROM assessment_classes ac
		LEFT JOIN teacher_class_spaces sp ON sp.id = ac.space_id
		JOIN classes_class c ON c.id = COALESCE(ac.class_id, sp.class_id)
		LEFT JOIN curriculum_classlevel l ON l.id = c.class_level_id
		LEFT JOIN curriculum_educationlevel el ON el.id = l.level_id
		LEFT JOIN curriculum_curriculumtrack tr ON tr.id = el.track_id
		WHERE ac.assessment_id = a.id
		ORDER BY EXISTS (SELECT 1 FROM classes_classenrollment e WHERE e.enrolled_class_id = c.id AND e.status = 'active' AND e.student_id = b.learner_user_id) DESC, ac.id
		LIMIT 1) cls ON true
	WHERE b.id = $1`

func readMark(ctx context.Context, pool *pgxpool.Pool, brief int64) (mark, error) {
	m := mark{brief: brief}
	var learner int64
	var scores, notes, skills, chapters, transcript, practice, quick []byte
	if err := pool.QueryRow(ctx, readMarkSQL, brief).Scan(&m.grade, &m.assessment, &m.ref, &m.title, &m.subject, &m.track, &m.submittedAt, &m.markedAt,
		&m.score, &m.maxScore, &m.comment, &scores,
		&m.teacher, &m.name, &m.country, &m.verified, &m.school, &m.handle, &m.avatar,
		&m.summary, &m.nextSteps, &notes, &skills,
		&m.voice, &m.voiceSeconds, &m.video, &m.videoFrame, &m.videoSeconds,
		&m.videoTitle, &m.videoText, &chapters, &transcript, &m.practiceSubject, &practice, &m.thread, &learner,
		&quick, &m.reason, &m.submission, &m.model); err != nil {
		return m, fmt.Errorf("read the mark: %w", err)
	}
	for _, part := range []struct {
		raw  []byte
		into any
	}{{scores, &m.scores}, {notes, &m.notes}, {skills, &m.skills}, {chapters, &m.chapters}, {transcript, &m.transcript}, {practice, &m.practice}, {quick, &m.quick}} {
		if err := json.Unmarshal(part.raw, part.into); err != nil {
			return m, fmt.Errorf("read what the teacher sent: %w", err)
		}
	}
	var err error
	if m.own, err = workrubric.Of(ctx, pool, m.assessment); err != nil {
		return m, err
	}
	if m.bands, err = workband.ForWork(ctx, pool, m.assessment, learner); err != nil {
		return m, err
	}
	attempts, err := assignmentwork.Attempts(ctx, pool, m.assessment, learner, assignmentwork.LearnerAttemptPath(m.ref))
	if err != nil {
		return m, err
	}
	m.attempts = attempts[m.submission]
	m.paper, err = setpapers.Lines(ctx, pool, m.assessment)
	return m, err
}

// frameworks are how each curriculum that reports by expectation names itself; others have no such level.
var frameworks = map[string]string{"UG_CBC": "CBC", "KE_KICD_CBE": "CBE"}

func (m mark) feedback() Feedback {
	percent := 0
	if m.maxScore > 0 {
		percent = int(math.Round(100 * m.score / m.maxScore))
	}
	rubric, criteria := criteriaOf(m.scores, m.notes, m.maxScore, m.own)
	if len(m.paper) > 0 {
		rubric, criteria = rubricPaper, questionsOf(m.paper, m.scores)
	}
	band := workband.Band{}
	if m.maxScore > 0 {
		band = workband.For(m.bands, 100*m.score/m.maxScore)
	}
	framework, level, bands := frameworks[m.track], band.Level, append([]workband.Band{}, m.bands...)
	if framework == "" {
		level, bands = "", []workband.Band{}
	}
	school := m.school
	if school == "" {
		school = independentSchool
	}
	role := "Teacher · " + school
	if m.subject != "" {
		role = m.subject + " " + role
	}
	photo := ""
	if m.avatar != "" {
		photo = "/api/v1/site/assets/" + m.avatar
	}
	out := Feedback{Ref: m.ref, AssessmentID: m.assessment, Title: m.title, Subject: m.subject, SubmittedAt: m.submittedAt, MarkedAt: m.markedAt,
		Score: m.score, MaxScore: m.maxScore, Percent: percent, Framework: framework, Level: level, Bands: bands, Verdict: band.Verdict, Summary: m.summary, Comment: m.comment,
		Rubric: rubric, Criteria: criteria, Skills: m.skills, NextSteps: m.nextSteps, ModelAnswer: m.model, ThreadID: m.thread, Pages: []Page{},
		QuickComments: append([]string{}, m.quick...), ChangeReason: m.reason, Attempts: append([]assignmentwork.Attempt{}, m.attempts...),
		Teacher: Teacher{ID: m.teacher, Name: m.name, Role: role, CountryCode: m.country, Verified: m.verified, Photo: photo, Handle: m.handle}}
	if out.Summary == "" {
		out.Summary = summaryOf(criteria)
	}
	if n := len(m.attempts); n > 0 {
		out.LateSeconds = m.attempts[n-1].LateSeconds
	}
	if len(m.practice) > 0 {
		out.Practice = &Practice{Topic: m.practiceSubject, Questions: m.practice}
	}
	return out
}

// readPages is the pages the teacher wrote on, each with its stored file's id.
func readPages(ctx context.Context, pool *pgxpool.Pool, grade int64) ([]Page, error) {
	rows, err := pool.Query(ctx, `SELECT media_id::text, note FROM grade_feedback_pages WHERE grade_id = $1 ORDER BY position`, grade)
	if err != nil {
		return nil, fmt.Errorf("the pages: %w", err)
	}
	pages, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (Page, error) {
		var p Page
		err := row.Scan(&p.Image, &p.Note)
		return p, err
	})
	if err != nil {
		return nil, fmt.Errorf("read the pages: %w", err)
	}
	return pages, nil
}

func pageKeys(ctx context.Context, pool *pgxpool.Pool, grade int64) ([]string, error) {
	rows, err := pool.Query(ctx, `SELECT f.storage_key FROM grade_feedback_pages p JOIN media_files f ON f.id = p.media_id WHERE p.grade_id = $1 ORDER BY p.position`, grade)
	if err != nil {
		return nil, fmt.Errorf("the pages' files: %w", err)
	}
	keys, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return nil, fmt.Errorf("read the pages' files: %w", err)
	}
	return keys, nil
}

func keepPractice(ctx context.Context, pool *pgxpool.Pool, grade int64, questions []Question, picks []int32) (Result, error) {
	r := Result{Picks: picks, Correct: correctOf(questions, picks), Total: len(questions)}
	err := pool.QueryRow(ctx, `INSERT INTO grade_practice_results (grade_id, picks, correct) VALUES ($1, $2, $3)
		ON CONFLICT (grade_id) DO UPDATE SET picks = EXCLUDED.picks, correct = EXCLUDED.correct, completed_at = now()
		RETURNING completed_at`, grade, r.Picks, r.Correct).Scan(&r.CompletedAt)
	if err != nil {
		return r, fmt.Errorf("store the practice: %w", err)
	}
	return r, nil
}

// readPractice is the learner's last try, or nil. A try at an earlier set of questions doesn't count for this one.
func readPractice(ctx context.Context, pool *pgxpool.Pool, grade int64, questions int) (*Result, error) {
	r := Result{Total: questions}
	err := pool.QueryRow(ctx, `SELECT picks, correct, completed_at FROM grade_practice_results WHERE grade_id = $1 AND cardinality(picks) = $2`,
		grade, questions).Scan(&r.Picks, &r.Correct, &r.CompletedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("the last practice: %w", err)
	}
	return &r, nil
}

// outcomesOf are the learning outcomes the work is on.
func outcomesOf(ctx context.Context, pool *pgxpool.Pool, assessment int64) ([]int64, error) {
	rows, err := pool.Query(ctx, `SELECT competency_id FROM assessment_outcomes WHERE assessment_id = $1`, assessment)
	if err != nil {
		return nil, fmt.Errorf("the work's outcomes: %w", err)
	}
	out, err := pgx.CollectRows(rows, pgx.RowTo[int64])
	if err != nil {
		return nil, fmt.Errorf("the work's outcomes: %w", err)
	}
	return out, nil
}
