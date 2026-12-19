package ops

// Module B, recommendations from risk: when a learner's risk is watch or worse, Maple matches what drives
// it to something a person can act on. Every match is deterministic and every suggestion waits for a
// person to accept or dismiss it; nobody is offered the same one twice.
//
//   - Their class teachers get a remedial set for each weak topic (vetted library items: published and
//     approved by moderation) and, at most once a month at each school, one check-in for that school's
//     biggest non-marks driver (attendance or missing work).
//   - Their confirmed parents get verified tutors for each weak subject, best reviewed first.

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"slices"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/tutoring"
)

const (
	roleTeacher = "teacher"
	roleParent  = "parent"
	// A driver counts as the reason for an intervention once it has at least half its weight.
	interventionShare = 0.5
)

type libraryItem struct {
	ID    string `json:"id"`
	Title string `json:"title"`
	Type  string `json:"type"`
}

type tutor struct {
	ID         int64   `json:"id"`
	Name       string  `json:"name"`
	PriceMinor int64   `json:"price_minor"`
	Currency   string  `json:"currency"`
	Minutes    int32   `json:"minutes"`
	Rating     float64 `json:"rating"`
	Reviews    int64   `json:"reviews"`
}

// suggestion is one recommendation for one person.
type suggestion struct {
	role, kind, key string
	user            int64
	payload         any
}

// intervention is the biggest non-marks driver worth a conversation, if any.
func intervention(d Drivers) (map[string]string, bool) {
	att := d.Attendance.Points / weightAttendance
	sub := d.Submissions.Points / weightSubmission
	switch {
	case att >= interventionShare && att >= sub:
		return map[string]string{
			"reason": "attendance",
			"detail": fmt.Sprintf("Absent %d and late %d of %d school days.", d.Attendance.Absent, d.Attendance.Late, d.Attendance.Days),
			"action": "Talk with the learner and their family about attendance.",
		}, true
	case sub >= interventionShare:
		return map[string]string{
			"reason": "submissions",
			"detail": fmt.Sprintf("%d of %d pieces of work missing and %d late.", d.Submissions.Missing, d.Submissions.Due, d.Submissions.Late),
			"action": "Check in with the learner about the missing work.",
		}, true
	}
	return nil, false
}

// suggestions are what a learner's risk leads to, for their class teachers and parents.
func suggestions(ctx context.Context, q *dbgen.Queries, school, student int64, risk Risk, asOf pgtype.Timestamptz) ([]suggestion, error) {
	teachers, err := q.ClassTeachers(ctx, dbgen.ClassTeachersParams{School: school, Student: student})
	if err != nil {
		return nil, fmt.Errorf("class teachers: %w", err)
	}
	parents, err := q.ApprovedParents(ctx, student)
	if err != nil {
		return nil, fmt.Errorf("parents: %w", err)
	}
	weak, err := q.WeakTopics(ctx, dbgen.WeakTopicsParams{Student: student, School: school, AsOf: asOf, PassMark: passMark})
	if err != nil {
		return nil, fmt.Errorf("weak topics: %w", err)
	}
	var out []suggestion
	forAll := func(users []int64, role, kind, key string, payload any) {
		for _, u := range users {
			out = append(out, suggestion{role: role, kind: kind, key: key, user: u, payload: payload})
		}
	}

	subjects := map[int64][]dbgen.WeakTopicsRow{}
	var subjectOrder []int64
	for _, w := range weak {
		if _, seen := subjects[w.SubjectID]; !seen {
			subjectOrder = append(subjectOrder, w.SubjectID)
		}
		subjects[w.SubjectID] = append(subjects[w.SubjectID], w)
		items, err := q.RemedialItems(ctx, dbgen.RemedialItemsParams{
			School: pgtype.Int8{Int64: school, Valid: true}, Topic: pgtype.Int8{Int64: w.TopicID, Valid: true},
			Subject: pgtype.Int8{Int64: w.SubjectID, Valid: true}, ClassLevel: pgtype.Int8{Int64: w.ClassLevelID, Valid: true},
		})
		if err != nil {
			return nil, fmt.Errorf("remedial items: %w", err)
		}
		if len(items) == 0 {
			continue
		}
		set := make([]libraryItem, 0, len(items))
		for _, it := range items {
			set = append(set, libraryItem{ID: uuidString(it.ID), Title: it.Title, Type: it.ContentType})
		}
		avg := math.Round(w.AvgPct)
		forAll(teachers, roleTeacher, "remedial_set", fmt.Sprintf("remedial:%d:%d", student, w.TopicID), map[string]any{
			"topic": w.TopicName, "subject": w.SubjectName, "average": avg, "tests": w.Tests, "items": set,
			"reason": fmt.Sprintf("Averaging %.0f%% on %s over %d marked tests.", avg, w.TopicName, w.Tests),
		})
	}
	// One check-in per learner per school a month, about that school's biggest driver.
	if why, ok := intervention(risk.Drivers); ok {
		forAll(teachers, roleTeacher, "intervention", fmt.Sprintf("intervention:%d:%d:%s", student, school, asOf.Time.Format("2006-01")), why)
	}
	for _, sid := range subjectOrder {
		topics := subjects[sid]
		found, err := q.SubjectTutors(ctx, topics[0].SubjectName)
		if err != nil {
			return nil, fmt.Errorf("tutors: %w", err)
		}
		if len(found) == 0 {
			continue
		}
		list := make([]tutor, 0, len(found))
		for _, t := range found {
			list = append(list, tutor{ID: t.UserID, Name: t.FullName, PriceMinor: t.PriceMinor, Currency: t.Currency, Minutes: t.SessionMinutes, Rating: t.Rating, Reviews: t.Reviews})
		}
		names := make([]string, 0, len(topics))
		for _, w := range topics {
			names = append(names, w.TopicName)
		}
		forAll(parents, roleParent, "marketplace_tutor", fmt.Sprintf("tutors:%d:%d", student, sid), map[string]any{
			"subject": topics[0].SubjectName, "topics": names, "tutors": list,
			"reason": fmt.Sprintf("Your child is finding %s hard at the moment.", topics[0].SubjectName),
		})
	}
	return out, nil
}

// recommend stores what a learner's risk leads to and says how many suggestions were new.
func recommend(ctx context.Context, q *dbgen.Queries, school, student int64, risk Risk, asOf pgtype.Timestamptz) (int, error) {
	list, err := suggestions(ctx, q, school, student, risk, asOf)
	if err != nil {
		return 0, err
	}
	added := 0
	for _, s := range list {
		payload, err := json.Marshal(s.payload)
		if err != nil {
			return added, fmt.Errorf("recommendation payload: %w", err)
		}
		n, err := q.AddRecommendation(ctx, dbgen.AddRecommendationParams{
			TenantID: school, TargetRole: s.role, TargetUserID: s.user, RecType: s.kind, PayloadJson: payload,
			StudentID: pgtype.Int8{Int64: student, Valid: true}, DedupeKey: s.key,
		})
		if err != nil {
			return added, fmt.Errorf("add recommendation: %w", err)
		}
		added += int(n)
	}
	return added, nil
}

func uuidString(u pgtype.UUID) string {
	b := u.Bytes
	return fmt.Sprintf("%x-%x-%x-%x-%x", b[0:4], b[4:6], b[6:8], b[8:10], b[10:16])
}

// Recommendation is a suggestion for the viewer, with the learner's current risk.
type Recommendation struct {
	ID        int64           `json:"id"`
	School    Person          `json:"school"`
	Student   Person          `json:"student"`
	Type      string          `json:"type"`
	Payload   json.RawMessage `json:"payload"`
	Status    string          `json:"status"`
	Risk      RiskBrief       `json:"risk"`
	CreatedAt string          `json:"created_at"`
}

type RiskBrief struct {
	Score int16  `json:"score"`
	Tier  string `json:"tier"`
}

// Recommendations are the viewer's own suggestions in a status.
func (s *PostgresStore) Recommendations(ctx context.Context, viewer int64, status string) ([]Recommendation, error) {
	rows, err := dbgen.New(s.pool).RecommendationsFor(ctx, dbgen.RecommendationsForParams{Viewer: viewer, Status: status})
	if err != nil {
		return nil, fmt.Errorf("recommendations: %w", err)
	}
	out := make([]Recommendation, 0, len(rows))
	for _, r := range rows {
		out = append(out, Recommendation{
			ID: r.ID, School: Person{ID: r.TenantID, Name: r.SchoolName}, Student: Person{ID: r.StudentID, Name: r.StudentName},
			Type: r.RecType, Payload: r.PayloadJson, Status: r.Status, Risk: RiskBrief{Score: r.RiskScore, Tier: r.RiskTier},
			CreatedAt: r.CreatedAt.Time.UTC().Format("2006-01-02T15:04:05Z"),
		})
	}
	return out, nil
}

var (
	// errChooseTutor is accepting tutors without choosing one of those suggested.
	errChooseTutor = errors.New("choose a suggested tutor")
	// errNotInClass is a remedial set for a learner no longer in one of the teacher's classes.
	errNotInClass = errors.New("learner not in your class")
)

// Accept acts on one of the viewer's own pending suggestions and records what it did: a remedial set
// becomes the learner's assigned reading, a check-in is marked done, and tutors book the chosen one
// (tutor) for the learner, paid from the viewer's wallet. If acting fails, nothing changes.
// A tutor booked from a suggestion is paid by the viewer by mobile money or card: the payment goes to its
// provider once the acceptance is saved, and the tutor is asked for a time when it is confirmed.
func (s *PostgresStore) Accept(ctx context.Context, viewer, id, chosenTutor int64, pay tutoring.Pay) (map[string]any, error) {
	var booking int64
	var outcome map[string]any
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		rec, err := q.PendingRecommendation(ctx, dbgen.PendingRecommendationParams{ID: id, Viewer: viewer})
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		}
		if err != nil {
			return fmt.Errorf("load recommendation: %w", err)
		}
		switch rec.RecType {
		case "remedial_set":
			outcome, err = assignSet(ctx, q, viewer, rec)
		case "marketplace_tutor":
			outcome, err = bookTutor(ctx, q, viewer, rec, chosenTutor, pay)
			if err == nil {
				booking, _ = outcome["booking"].(int64)
			}
		default:
			outcome = map[string]any{"done": true}
		}
		if err != nil {
			return err
		}
		body, err := json.Marshal(outcome)
		if err != nil {
			return fmt.Errorf("outcome: %w", err)
		}
		if _, err := q.DecideRecommendation(ctx, dbgen.DecideRecommendationParams{Status: "accepted", Outcome: body, ID: id, Viewer: viewer}); err != nil {
			return fmt.Errorf("accept recommendation: %w", err)
		}
		return nil
	})
	if err != nil || booking == 0 || s.charger == nil {
		return outcome, err
	}
	return outcome, s.charger.StartCharge(ctx, booking)
}

// assignSet makes a remedial set the learner's assigned reading from their teacher, and tells the learner
// what to practise (only that: never their marks or risk).
func assignSet(ctx context.Context, q *dbgen.Queries, teacher int64, rec dbgen.PendingRecommendationRow) (map[string]any, error) {
	var p struct {
		Topic string        `json:"topic"`
		Items []libraryItem `json:"items"`
	}
	if err := json.Unmarshal(rec.PayloadJson, &p); err != nil {
		return nil, fmt.Errorf("remedial set: %w", err)
	}
	class, err := q.TeacherClassWith(ctx, dbgen.TeacherClassWithParams{Student: rec.StudentID, Teacher: teacher, School: rec.TenantID})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, errNotInClass
	}
	if err != nil {
		return nil, fmt.Errorf("teacher's class: %w", err)
	}
	titles := make([]string, 0, len(p.Items))
	for _, it := range p.Items {
		var item pgtype.UUID
		if err := item.Scan(it.ID); err != nil {
			return nil, fmt.Errorf("library item %q: %w", it.ID, err)
		}
		note := "Practice for " + p.Topic
		assignment, err := q.AssignStudyItem(ctx, dbgen.AssignStudyItemParams{
			Note: note, Teacher: pgtype.Int8{Int64: teacher, Valid: true}, ItemID: item,
			Student: rec.StudentID, ClassID: pgtype.Int8{Int64: class, Valid: true},
		})
		if err != nil {
			return nil, fmt.Errorf("assign %s: %w", it.Title, err)
		}
		if err := q.RecordStudyAttribution(ctx, dbgen.RecordStudyAttributionParams{
			AssignmentID: assignment, Teacher: teacher, ClassID: pgtype.Int8{Int64: class, Valid: true}, Note: note,
		}); err != nil {
			return nil, fmt.Errorf("credit %s: %w", it.Title, err)
		}
		titles = append(titles, it.Title)
	}
	if err := inbox.Notify(ctx, q, rec.StudentID, inbox.Note{
		Kind: "reading", Title: "Practice set: " + p.Topic, Link: "/learn/library",
		Body: fmt.Sprintf("Your teacher set you practice for %s: %s. It's in your library.", p.Topic, strings.Join(titles, ", ")),
	}); err != nil {
		return nil, err
	}
	return map[string]any{"assigned": len(titles), "class": class}, nil
}

// bookTutor books the chosen tutor (one the suggestion lists) for the learner, paid by the viewer.
func bookTutor(ctx context.Context, q *dbgen.Queries, payer int64, rec dbgen.PendingRecommendationRow, chosen int64, pay tutoring.Pay) (map[string]any, error) {
	var p struct {
		Tutors []tutor `json:"tutors"`
	}
	if err := json.Unmarshal(rec.PayloadJson, &p); err != nil {
		return nil, fmt.Errorf("tutors: %w", err)
	}
	if !slices.ContainsFunc(p.Tutors, func(t tutor) bool { return t.ID == chosen }) {
		return nil, errChooseTutor
	}
	booking, err := tutoring.RequestSession(ctx, q, tutoring.SessionRequest{
		Payer: payer, Learner: rec.StudentID, Tutor: chosen, Key: fmt.Sprintf("rec-%d", rec.ID), Pay: pay,
	})
	if err != nil {
		return nil, err
	}
	return map[string]any{"booking": booking, "tutor": chosen}, nil
}

// Dismiss declines one of the viewer's own pending suggestions; it is never offered again.
func (s *PostgresStore) Dismiss(ctx context.Context, viewer, id int64) error {
	n, err := dbgen.New(s.pool).DecideRecommendation(ctx, dbgen.DecideRecommendationParams{Status: "dismissed", ID: id, Viewer: viewer})
	if err != nil {
		return fmt.Errorf("dismiss recommendation: %w", err)
	}
	if n == 0 {
		return ErrNotFound
	}
	return nil
}
