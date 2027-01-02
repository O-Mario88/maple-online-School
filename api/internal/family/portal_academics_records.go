package family

import (
	"context"
	"errors"
	"fmt"
	"math"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/gradescale"
	"github.com/O-Mario88/maple-online-School/api/internal/learnerwork"
	"github.com/O-Mario88/maple-online-School/api/internal/schoolreportcards"
)

// A child's Academics page is built from their own records: work set for them, their marks with what the teacher wrote,
// their teachers' messages and the report cards their school published (audit findings F-015 and F-39). A part with no
// records is left empty.

const (
	academicNotes  = 2
	statusDueToday = "Due Today"
	statusUpcoming = "Upcoming"
	statusGraded   = "Graded"
	statusReady    = "Published"
	statusPending  = "Not published yet"
	noteRole       = "Teacher"
)

// childTerm is a term of the child's school, from its first day until the next term begins (or for good, for the last).
type childTerm struct {
	label  string
	year   int
	start  time.Time
	until  *time.Time
	active bool
}

func (t childTerm) holds(at time.Time) bool {
	return !at.Before(t.start) && (t.until == nil || at.Before(*t.until))
}

// subjectLook is the colour and icon the approved pages give a subject.
func subjectLook(subject string) (tone, icon string) {
	s := strings.ToLower(subject)
	for _, l := range []struct{ word, tone, icon string }{
		{"math", "blue", "calculator"}, {"english", "red", "book"}, {"literature", "red", "book"},
		{"social", "purple", "globe"}, {"geography", "purple", "globe"}, {"history", "purple", "globe"},
		{"science", "orange", "flask"}, {"physics", "orange", "flask"}, {"chemistry", "orange", "flask"}, {"biology", "orange", "flask"},
	} {
		if strings.Contains(s, l.word) {
			return l.tone, l.icon
		}
	}
	return "green", "book"
}

// childTerms are the terms of the child's school that have begun, newest first.
func (s *PostgresStore) childTerms(ctx context.Context, learner int64) ([]childTerm, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT t.name, `+schoolreportcards.TermYear+`, t.start_date::timestamp AT TIME ZONE 'Africa/Kampala',
		       lead(t.start_date) OVER (ORDER BY t.start_date, t.id)::timestamp AT TIME ZONE 'Africa/Kampala', t.is_active
		  FROM scheduling_academicterm t
		 WHERE t.start_date <= current_date AND t.institution_id = (
		       SELECT COALESCE(sp.default_institution_id, (SELECT m.institution_id FROM institutions_institutionmembership m
		               WHERE m.user_id = sp.user_id AND m.role = 'student' AND m.status = 'active' ORDER BY m.id DESC LIMIT 1))
		         FROM accounts_studentprofile sp WHERE sp.user_id = $1)
		 ORDER BY t.start_date DESC, t.id DESC`, learner)
	if err != nil {
		return nil, fmt.Errorf("load the child's terms: %w", err)
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (childTerm, error) {
		var t childTerm
		err := row.Scan(&t.label, &t.year, &t.start, &t.until, &t.active)
		t.label = termLabel(t.label)
		return t, err
	})
}

// termNamed is the index of the term asked for, else of the active one, else of the newest; -1 with no terms.
func termNamed(terms []childTerm, label string) int {
	active := -1
	for i, t := range terms {
		if label != "" && t.label == label {
			return i
		}
		if t.active && active < 0 {
			active = i
		}
	}
	if active < 0 && len(terms) > 0 {
		return 0
	}
	return active
}

// workNotes is what the child's work list doesn't carry: who set it, what they asked for and what they said on marking it.
type workNotes struct {
	teacher, instructions, comment string
	voice, paper                   *string
	voiceSeconds                   int
}

func (s *PostgresStore) notesOn(ctx context.Context, learner int64, work []learnerwork.Work) (map[int64]workNotes, error) {
	ids := make([]int64, len(work))
	for i, w := range work {
		ids[i] = w.ID
	}
	rows, err := s.pool.Query(ctx, `
		SELECT a.id, t.full_name, CASE WHEN work_unopened(a.id, ARRAY[$1::bigint]) THEN 'This is timed work. It opens when your child presses Start.' ELSE COALESCE(a.instructions, '') END, COALESCE(NULLIF(g.teacher_feedback, ''), f.summary, ''),
		       f.voice_media::text, COALESCE(f.voice_seconds, 0),
		       (SELECT p.media_id::text FROM grade_feedback_pages p WHERE p.grade_id = g.id ORDER BY p.position LIMIT 1)
		  FROM assessments_assessment a
		  JOIN accounts_user t ON t.id = a.created_by_id
		  LEFT JOIN LATERAL (SELECT id FROM assessments_submission WHERE assessment_id = a.id AND student_id = $1 ORDER BY id DESC LIMIT 1) sub ON true
		  LEFT JOIN grading_graderecord g ON g.submission_id = sub.id
		  LEFT JOIN grade_feedback f ON f.grade_id = g.id
		 WHERE a.id = ANY($2)`, learner, ids)
	if err != nil {
		return nil, fmt.Errorf("load the teachers' notes on the work: %w", err)
	}
	defer rows.Close()
	out := map[int64]workNotes{}
	for rows.Next() {
		var id int64
		var n workNotes
		if err := rows.Scan(&id, &n.teacher, &n.instructions, &n.comment, &n.voice, &n.voiceSeconds, &n.paper); err != nil {
			return nil, fmt.Errorf("load the teachers' notes on the work: %w", err)
		}
		out[id] = n
	}
	return out, rows.Err()
}

// gradeOf is how a mark out of 100 reads for the child: on the grading scale their school has in use for their
// class's level, else on Maple's own scale for the level. The child's class is one at the school they are a learner
// of where they have one, so a class they join elsewhere later does not take their school's scale away.
func (s *PostgresStore) gradeOf(ctx context.Context, learner int64) (func(pct float64) string, error) {
	var (
		class   *int64
		primary bool
	)
	err := s.pool.QueryRow(ctx, `SELECT c.id, COALESCE(el.name ILIKE 'primary%', false) FROM classes_classenrollment e
		JOIN classes_class c ON c.id = e.enrolled_class_id
		LEFT JOIN curriculum_classlevel l ON l.id = c.class_level_id
		LEFT JOIN curriculum_educationlevel el ON el.id = l.level_id
		WHERE e.student_id = $1 AND e.status = 'active'
		ORDER BY EXISTS (SELECT 1 FROM institutions_institutionmembership m WHERE m.user_id = e.student_id
			AND m.institution_id = c.institution_id AND m.status = 'active' AND m.role = 'student') DESC, e.id DESC
		LIMIT 1`, learner).Scan(&class, &primary)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return nil, fmt.Errorf("the child's class: %w", err)
	}
	maples := func(pct float64) string {
		letter, _ := schoolreportcards.Grade(pct, primary)
		return letter
	}
	if class == nil {
		return maples, nil
	}
	own, found, err := gradescale.ForClass(ctx, s.pool, *class)
	if err != nil {
		return nil, err
	}
	if !found {
		return maples, nil
	}
	return func(pct float64) string { return own.Of(pct).Letter }, nil
}

func (s *PostgresStore) fileLink(id *string) string {
	if id == nil || s.photos == nil {
		return ""
	}
	return s.photos.File(*id)
}

// academicsFromRecords fills resp for the child from their own records, for the term asked for.
func (s *PostgresStore) academicsFromRecords(ctx context.Context, parent int64, child PortalChild, label string, resp ParentAcademicsResponse) (ParentAcademicsResponse, error) {
	learner, now := *child.StudentUserID, time.Now()
	terms, err := s.childTerms(ctx, learner)
	if err != nil {
		return resp, err
	}
	resp.Term, resp.AvailableTerms = "", []string{}
	for _, t := range terms {
		resp.AvailableTerms = append(resp.AvailableTerms, t.label)
	}
	term, before := childTerm{}, childTerm{}
	open := true // work still to do belongs to the term running now
	at := termNamed(terms, label)
	if at >= 0 {
		term, open = terms[at], terms[at].holds(now)
		resp.Term = term.label
	}
	if at >= 0 && at+1 < len(terms) {
		before = terms[at+1]
	}

	work, notes, err := s.childWork(ctx, learner)
	if err != nil {
		return resp, err
	}
	grade, err := s.gradeOf(ctx, learner)
	if err != nil {
		return resp, err
	}
	marked := markedIn(work, term)
	resp.Subjects = subjectScores(marked, markedIn(work, before), before.label != "")
	if open {
		resp.Homework = homeworkFrom(work, notes, now)
	}
	resp.Grades = s.gradesFrom(marked, notes, grade)
	if len(resp.Grades) > 0 {
		resp.Feedback = feedbackOn(latestWithWords(resp.Grades))
	}
	if resp.TeacherNotes, err = s.teacherNotes(ctx, parent, learner, child.Name); err != nil {
		return resp, err
	}
	return resp, s.addIssuedCards(ctx, learner, term, &resp)
}

// markedIn is the work marked in the term, newest first; all of it when the child's school keeps no terms.
func markedIn(work []learnerwork.Work, term childTerm) []learnerwork.Work {
	out := []learnerwork.Work{}
	for _, w := range work {
		if w.State == "graded" && w.Score != nil && w.MarkedAt != nil && w.MaxScore > 0 && (term.label == "" || term.holds(*w.MarkedAt)) {
			out = append(out, w)
		}
	}
	sort.SliceStable(out, func(i, j int) bool { return out[i].MarkedAt.After(*out[j].MarkedAt) })
	return out
}

func percentOf(got, max float64) int { return int(math.Round(got * 100 / max)) }

// subjectPercents is each subject's marks as a percentage of what the marked work was out of.
func subjectPercents(marked []learnerwork.Work) map[string]int {
	got, max := map[string]float64{}, map[string]float64{}
	for _, w := range marked {
		if w.Subject != "" {
			got[w.Subject] += *w.Score
			max[w.Subject] += w.MaxScore
		}
	}
	out := map[string]int{}
	for name := range got {
		out[name] = percentOf(got[name], max[name])
	}
	return out
}

// subjectScores is each subject's percentage, with its change since the term before where that term has marks too.
func subjectScores(now, before []learnerwork.Work, hasBefore bool) []AcademicSubjectScore {
	scores, earlier := subjectPercents(now), map[string]int{}
	if hasBefore {
		earlier = subjectPercents(before)
	}
	out := []AcademicSubjectScore{}
	for name, score := range scores {
		row := AcademicSubjectScore{Subject: name, Score: score}
		row.Tone, row.Icon = subjectLook(name)
		if was, ok := earlier[name]; ok {
			change := score - was
			row.Delta = &change
		}
		out = append(out, row)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Subject < out[j].Subject })
	return out
}

func sameDay(a, b time.Time) bool {
	return a.Format(time.DateOnly) == b.Format(time.DateOnly)
}

// dueLabels says when work is due as the page writes it: Today, Tomorrow, "Wed, 29 Oct" within the week, else "31 Oct".
func dueLabels(at, now time.Time) (due, date string) {
	at, now = at.In(kampala), now.In(kampala)
	date = at.Format("2 Jan")
	switch {
	case sameDay(at, now):
		return "Today", "Today"
	case sameDay(at, now.AddDate(0, 0, 1)):
		return "Tomorrow", date
	case at.Before(now.AddDate(0, 0, 7)):
		return at.Format("Mon, 2 Jan"), date
	}
	return date, date
}

// stillToDo is the work the child has yet to hand in whose due time hasn't passed.
func stillToDo(work []learnerwork.Work, now time.Time) []learnerwork.Work {
	out := []learnerwork.Work{}
	for _, w := range work {
		if w.DueAt != nil && w.DueAt.After(now) && (w.State == "due" || w.State == "draft") {
			out = append(out, w)
		}
	}
	return out
}

// openHomework counts the homework the child's Academics page opens on: none while no term of their school runs.
func (s *PostgresStore) openHomework(ctx context.Context, learner int64) (int64, error) {
	now := time.Now()
	terms, err := s.childTerms(ctx, learner)
	if err != nil {
		return 0, err
	}
	if at := termNamed(terms, ""); at >= 0 && !terms[at].holds(now) {
		return 0, nil
	}
	work, _, err := s.childWork(ctx, learner)
	if err != nil {
		return 0, err
	}
	return int64(len(stillToDo(work, now))), nil
}

// homeworkFrom is the work the child still has to hand in, soonest first.
func homeworkFrom(work []learnerwork.Work, notes map[int64]workNotes, now time.Time) []AcademicHomework {
	due := stillToDo(work, now)
	sort.SliceStable(due, func(i, j int) bool { return due[i].DueAt.Before(*due[j].DueAt) })
	out := []AcademicHomework{}
	for _, w := range due {
		h := AcademicHomework{ID: w.ID, Title: w.Title, Topic: topicOf(w), Subject: w.Subject, Status: statusUpcoming,
			Teacher: notes[w.ID].teacher, Instructions: notes[w.ID].instructions}
		h.Due, h.Date = dueLabels(*w.DueAt, now)
		h.Tone, h.Icon = subjectLook(w.Subject)
		if h.Date == "Today" {
			h.Status = statusDueToday
		}
		out = append(out, h)
	}
	return out
}

// topicOf is the work's topic, or its subject when the teacher named no topic.
func topicOf(w learnerwork.Work) string {
	if w.Topic != nil && *w.Topic != "" {
		return *w.Topic
	}
	return w.Subject
}

func (s *PostgresStore) gradesFrom(marked []learnerwork.Work, notes map[int64]workNotes, grade func(pct float64) string) []AcademicGrade {
	out := []AcademicGrade{}
	for _, w := range marked {
		n := notes[w.ID]
		letter := grade(*w.Score * 100 / w.MaxScore)
		g := AcademicGrade{ID: w.ID, Assessment: w.Title, Title: w.Title, Topic: topicOf(w), Subject: w.Subject,
			Score: percentOf(*w.Score, w.MaxScore), Grade: letter, Date: w.MarkedAt.In(kampala).Format("2 Jan"),
			Teacher: n.teacher, Comment: n.comment, Paper: s.fileLink(n.paper), Voice: s.fileLink(n.voice)}
		g.Tone, g.Icon = subjectLook(w.Subject)
		if g.Voice != "" {
			g.VoiceSeconds = n.voiceSeconds
		}
		out = append(out, g)
	}
	return out
}

// latestWithWords is the newest mark the teacher sent something back with, else the newest mark.
func latestWithWords(grades []AcademicGrade) AcademicGrade {
	for _, g := range grades {
		if g.Comment != "" || g.Voice != "" || g.Paper != "" {
			return g
		}
	}
	return grades[0]
}

func feedbackOn(g AcademicGrade) AcademicFeedback {
	f := AcademicFeedback{GradeID: g.ID, Title: g.Assessment, Topic: g.Topic, Status: statusGraded, Score: strconv.Itoa(g.Score) + "%",
		Date: g.Date, Text: g.Comment, Paper: g.Paper, Voice: g.Voice, VoiceSeconds: g.VoiceSeconds}
	if g.VoiceSeconds > 0 {
		f.Duration = fmt.Sprintf("%d:%02d", g.VoiceSeconds/60, g.VoiceSeconds%60)
	}
	return f
}

// teacherNotes is the last thing each teacher wrote to the child, to the parent, or in the school's academic
// conversations about the child, which their parents take part in; newest first. The conversations on the parent's
// Messages page that are kept as the parent's own (parent_message_threads) name their child by first name, and their
// notes have ids below 0, so no two notes share one.
func (s *PostgresStore) teacherNotes(ctx context.Context, parent, learner int64, child string) ([]AcademicTeacherNote, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT x.id, x.staff_id, x.full_name, x.body, x.created_at, '' AS subject, '' AS photo, '' AS written, '' AS voice FROM (
		  SELECT DISTINCT ON (t.staff_id) m.id, t.staff_id, u.full_name, m.body, m.created_at
		    FROM msg_threads t
		    JOIN msg_messages m ON m.thread_id = t.id AND m.author_id = t.staff_id
		    JOIN accounts_user u ON u.id = t.staff_id
		   WHERE (t.kind = 'direct' AND t.student_id IN ($1, $2)) OR (t.kind = 'school' AND t.category = 'academic' AND t.student_id = $2)
		   ORDER BY t.staff_id, m.created_at DESC, m.id DESC) x
		UNION ALL
		SELECT -y.id, 0, y.name, y.body, y.created_at, y.subject, y.avatar_asset, y.time_label, y.voice_duration FROM (
		  SELECT DISTINCT ON (t.id) m.id, t.name, m.body, m.created_at, t.subject, t.avatar_asset, m.time_label, m.voice_duration
		    FROM parent_message_threads t
		    JOIN parent_chat_messages m ON m.thread_id = t.id AND m.sender_side = 'teacher' AND m.body <> ''
		   WHERE t.parent_user_id = $1 AND t.kind = 'teacher' AND split_part($4::text, ' ', 1) <> ''
		     AND lower(split_part(t.child_label, ' ', 1)) = lower(split_part($4::text, ' ', 1))
		   ORDER BY t.id, m.sort_order DESC, m.id DESC) y
		 ORDER BY 5 DESC, 1 DESC LIMIT $3`, parent, learner, academicNotes, child)
	if err != nil {
		return nil, fmt.Errorf("load the teachers' messages: %w", err)
	}
	staff := []int64{}
	notes, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (AcademicTeacherNote, error) {
		n := AcademicTeacherNote{Role: noteRole}
		var by int64
		var at time.Time
		var subject, photo, written string
		err := row.Scan(&n.ID, &by, &n.Teacher, &n.Text, &at, &subject, &photo, &written, &n.Duration)
		n.Date = timeLabel(at, time.Now())
		if written != "" {
			n.Date = written
		}
		if subject != "" {
			n.Role = subject + " " + noteRole
		}
		if photo != "" {
			n.Avatar = assetPath(photo)
		}
		staff = append(staff, by)
		return n, err
	})
	if err != nil {
		return nil, fmt.Errorf("load the teachers' messages: %w", err)
	}
	photos, err := s.photosOf(ctx, staff...)
	if err != nil {
		return nil, err
	}
	out := make([]AcademicTeacherNote, len(notes))
	for i, n := range notes {
		if n.Avatar == "" {
			n.Avatar = photos[staff[i]]
		}
		out[i] = n
	}
	return out, nil
}

// addIssuedCards adds the report cards the child's schools published: the term's own, and the others as past ones.
func (s *PostgresStore) addIssuedCards(ctx context.Context, learner int64, term childTerm, resp *ParentAcademicsResponse) error {
	resp.ReportCard = AcademicReportCard{Title: "Term Report Card", Status: statusPending}
	if term.label != "" {
		resp.ReportCard.Title = term.label + " Report Card"
		resp.ReportCard.Year = academicYear(term.year)
	}
	rows, err := s.pool.Query(ctx, `
		SELECT r.id, t.name, COALESCE((r.passport::jsonb->>'year')::int, `+schoolreportcards.TermYear+`), COALESCE(r.published_at, r.generated_at)
		  FROM grading_reportcard r JOIN scheduling_academicterm t ON t.id = r.term_id
		 WHERE r.student_id = $1 AND r.is_published ORDER BY t.start_date DESC, r.id DESC`, learner)
	if err != nil {
		return fmt.Errorf("load published report cards: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		var id int64
		var name string
		var year int
		var at time.Time
		if err := rows.Scan(&id, &name, &year, &at); err != nil {
			return fmt.Errorf("load published report cards: %w", err)
		}
		name = termLabel(name)
		if name == term.label && resp.ReportCard.ID == 0 {
			resp.ReportCard = AcademicReportCard{ID: id, Title: name + " Report Card", Year: academicYear(year), Status: statusReady,
				Date: at.In(kampala).Format("2 Jan 2006"), File: schoolreportcards.FamilyPath(id)}
			continue
		}
		resp.PastReports = append(resp.PastReports, AcademicPastReport{ID: id, Term: name, File: schoolreportcards.FamilyPath(id)})
	}
	return rows.Err()
}

func academicYear(year int) string { return "Academic Year " + strconv.Itoa(year) }
