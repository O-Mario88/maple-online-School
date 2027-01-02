package main

import (
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
)

// The live classes the samples' squads came from, or are ready to come from: each is held, over, and attended by the class's
// own learners, as Maple's register keeps it. The page then works the squads out from who came.

// classOffer is a live class of the teacher's Study Squads sample whose squads wait to be opened.
type classOffer struct {
	Title     string   `json:"title"`
	Topic     string   `json:"topic"`
	Questions []string `json:"questions"`
	Groups    [][]struct {
		Name string `json:"name"`
	} `json:"groups"`
}

// came is everyone in the offer's squads, by full name. The sample's own learner is in the class under the name of the
// learner who signs in.
func (o classOffer) came(sampleLearner, signsIn string) []string {
	var out []string
	for _, g := range o.Groups {
		for _, l := range g {
			if l.Name == sampleLearner {
				l.Name = signsIn
			}
			out = append(out, l.Name)
		}
	}
	return out
}

// squadCameFrom is the live class a squad of the learner's sample was made from.
type squadCameFrom struct {
	Title    string `json:"title"`
	Question string `json:"question"`
}

const (
	squadClassMinutes = 40
	squadClassHour    = 10
)

// lastClassTime is the latest 10 o'clock, school time, from which a class is already over.
func lastClassTime(now time.Time, zone *time.Location) time.Time {
	now = now.In(zone)
	at := time.Date(now.Year(), now.Month(), now.Day(), squadClassHour, 0, 0, 0, zone)
	if at.Add(squadClassMinutes * time.Minute).After(now) {
		return at.AddDate(0, 0, -1)
	}
	return at
}

type heldClass struct {
	class     int64
	title     string
	topic     *int64
	at        time.Time
	questions []string
	recorded  bool
}

// storeSquadsClass stores a live class that is over, with the questions put to it, and returns its session.
func storeSquadsClass(s *seeder, tx pgx.Tx, c heldClass) (int64, error) {
	var lesson, session int64
	if err := tx.QueryRow(s.ctx, `INSERT INTO lessons_lesson (title, access_mode, scheduled_at, published_at, created_at, parent_class_id, topic_id)
		VALUES ($1, 'published', $2, $2, $2, $3, $4) RETURNING id`, c.title, c.at, c.class, c.topic).Scan(&lesson); err != nil {
		return 0, fmt.Errorf("the lesson %s: %w", c.title, err)
	}
	end := c.at.Add(squadClassMinutes * time.Minute)
	if err := tx.QueryRow(s.ctx, `INSERT INTO live_sessions_livesession (meeting_link, provider, scheduled_start, duration_minutes, capacity,
		  enrolled_count, status, artifact_sync_status, lesson_id, ended_at)
		VALUES ($1, $2, $3, $4, $5, 0, 'completed', 'none', $6, $7) RETURNING id`,
		fmt.Sprintf("https://meet.maple.test/squads-%d", lesson), liveProvider, c.at, squadClassMinutes, hubCapacity, lesson, end).Scan(&session); err != nil {
		return 0, fmt.Errorf("the live class %s: %w", c.title, err)
	}
	for i, q := range c.questions {
		asked := c.at.Add(time.Duration(10+10*i) * time.Minute)
		if _, err := tx.Exec(s.ctx, `INSERT INTO live_class_questions (session_id, kind, question, opened_at, closed_at, created_at)
			VALUES ($1, 'exit', $2, $3, $4, $3)`, session, q, asked, asked.Add(5*time.Minute)); err != nil {
			return 0, fmt.Errorf("the question %q: %w", q, err)
		}
	}
	if c.recorded {
		if _, err := tx.Exec(s.ctx, `INSERT INTO lessons_lessonrecording (url, duration, created_at, lesson_id) VALUES ($1, $2, $3, $4)`,
			fmt.Sprintf("%slesson-%d.mp4", sampleRecordings, lesson), squadClassMinutes*60, end, lesson); err != nil {
			return 0, fmt.Errorf("the recording of %s: %w", c.title, err)
		}
	}
	return session, nil
}

// classOffers stores the classes whose squads the sample's teacher has still to open.
func (a *activityPageSeed) classOffers(days sampleDays) error {
	open, err := a.sampleOpenLearner()
	if err != nil {
		return err
	}
	for _, o := range a.squads.Offers {
		place, err := a.squadPlaceOf(o.Topic)
		if err != nil {
			return err
		}
		at := lastClassTime(time.Now(), days.zone)
		if err := pgx.BeginFunc(a.s.ctx, a.s.pool, func(tx pgx.Tx) error {
			session, err := storeSquadsClass(a.s, tx, heldClass{class: a.class, title: o.Title, topic: &place.topics[0], at: at, questions: o.Questions})
			if err != nil {
				return err
			}
			names := o.came(open, a.marked.name)
			tag, err := tx.Exec(a.s.ctx, `INSERT INTO live_class_register (session_id, student_id, joined_at, left_at)
				SELECT $1, u.id, $3::timestamptz, $4::timestamptz FROM classes_classenrollment e JOIN accounts_user u ON u.id = e.student_id
				 WHERE e.enrolled_class_id = $2 AND e.status = 'active' AND u.full_name = ANY($5)`, session, a.class, at, at.Add(squadClassMinutes*time.Minute), names)
			if err != nil {
				return fmt.Errorf("who came to %s: %w", o.Title, err)
			}
			if int(tag.RowsAffected()) != len(names) {
				return fmt.Errorf("%s was attended by %d of the class, the sample's %d", o.Title, tag.RowsAffected(), len(names))
			}
			return nil
		}); err != nil {
			return err
		}
	}
	return nil
}

// squadPlaceOf is the syllabus topic the sample's squads of this topic study.
func (a *activityPageSeed) squadPlaceOf(topic string) (activityPlace, error) {
	for squad, on := range squadTopics {
		if on.topic == topic {
			return a.squadPlace(squad)
		}
	}
	return activityPlace{}, fmt.Errorf("no squad of the sample studies %s", topic)
}

// squadFromClass stores the live class a squad of the learner's sample was made from, with its recording.
func (s *seeder) squadFromClass(tx pgx.Tx, squad, class int64, from squadCameFrom) error {
	var has bool
	if err := tx.QueryRow(s.ctx, `SELECT session_id IS NOT NULL FROM study_squads WHERE id = $1`, squad).Scan(&has); err != nil || has {
		return err
	}
	zone, err := time.LoadLocation(sampleZone)
	if err != nil {
		return fmt.Errorf("the sample's time zone: %w", err)
	}
	session, err := storeSquadsClass(s, tx, heldClass{class: class, title: from.Title, at: lastClassTime(time.Now(), zone), questions: []string{from.Question}, recorded: true})
	if err != nil {
		return err
	}
	if _, err := tx.Exec(s.ctx, `INSERT INTO live_class_register (session_id, student_id, joined_at)
		SELECT $1, m.user_id, x.scheduled_start FROM study_squad_members m JOIN live_sessions_livesession x ON x.id = $1 WHERE m.squad_id = $2`, session, squad); err != nil {
		return fmt.Errorf("who came to %s: %w", from.Title, err)
	}
	if _, err := tx.Exec(s.ctx, `UPDATE study_squads SET session_id = $2 WHERE id = $1`, squad, session); err != nil {
		return fmt.Errorf("the class of the squad: %w", err)
	}
	return nil
}
