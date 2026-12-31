package activities

import (
	"context"
	"fmt"
	"slices"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// Questions a teacher types are an exercise, and it has a place: after a lesson, where the lesson page shows it once the
// video is over, or at the end of its sub-topic (Edwin, 31 December 2026).

// ExercisePlaces is where an exercise of one class level and subject can go, with how many published exercises each place
// has, so the teacher sees which lessons and sub-topics still have none.
type ExercisePlaces struct {
	Lessons []LessonPlace `json:"lessons"`
	Topics  []TopicPlace  `json:"topics"`
}

// LessonPlace is a lesson the teacher may put an exercise after.
type LessonPlace struct {
	ID         int64     `json:"id"`
	Title      string    `json:"title"`
	ClassTitle string    `json:"class_title"`
	SchoolID   int64     `json:"school_id"`
	TopicID    *int64    `json:"topic_id"`
	At         time.Time `json:"at"`
	// Recorded is whether the lesson has its video.
	Recorded  bool  `json:"recorded"`
	Exercises int64 `json:"exercises"`
}

// TopicPlace is the end of one sub-topic.
type TopicPlace struct {
	ID        int64 `json:"id"`
	Exercises int64 `json:"exercises"`
}

// checkLesson refuses an exercise placed after a lesson that isn't the author's to add to, or isn't the exercise's level
// and subject.
func checkLesson(ctx context.Context, q *dbgen.Queries, user identity.User, in ExerciseInput, who owner) error {
	if in.LessonID == nil {
		return nil
	}
	if who.origin != "school" {
		return bad("Maple's own exercises go at the end of a sub-topic, not after a school's lesson.")
	}
	leads, err := ledSchools(ctx, q, user.ID)
	if err != nil {
		return err
	}
	ok, err := q.MayPlaceExerciseAfter(ctx, dbgen.MayPlaceExerciseAfterParams{LessonID: *in.LessonID, School: who.school,
		ClassLevelID: in.ClassLevelID, SubjectID: in.SubjectID, LeadsIt: slices.Contains(leads, who.school), Person: user.ID})
	if err != nil {
		return fmt.Errorf("may place after the lesson: %w", err)
	}
	if !ok {
		return bad("Choose a lesson you teach in the exercise's class and subject.")
	}
	return nil
}

func (s *store) exercisePlaces(ctx context.Context, user identity.User, level, subject int64) (ExercisePlaces, error) {
	q := dbgen.New(s.pool)
	out := ExercisePlaces{Lessons: []LessonPlace{}, Topics: []TopicPlace{}}
	schools, leads, err := teachesAndLeads(ctx, q, user.ID)
	if err != nil {
		return out, err
	}
	if len(schools) == 0 && user.Role != platformAdminRole {
		return out, errForbidden
	}
	lessons, err := q.ExerciseLessonPlaces(ctx, dbgen.ExerciseLessonPlacesParams{ClassLevelID: level, SubjectID: subject, Leads: leads, Person: user.ID})
	if err != nil {
		return out, fmt.Errorf("lessons for an exercise: %w", err)
	}
	for _, l := range lessons {
		out.Lessons = append(out.Lessons, LessonPlace{ID: l.ID, Title: l.Title, ClassTitle: l.ClassTitle, SchoolID: l.InstitutionID,
			TopicID: int8Ptr(l.TopicID), At: l.ScheduledAt.Time, Recorded: l.Recorded, Exercises: l.Exercises})
	}
	topics, err := q.ExerciseTopicPlaces(ctx, dbgen.ExerciseTopicPlacesParams{Schools: schools, ClassLevelID: level, SubjectID: subject})
	if err != nil {
		return out, fmt.Errorf("sub-topics for an exercise: %w", err)
	}
	for _, t := range topics {
		out.Topics = append(out.Topics, TopicPlace{ID: t.ID, Exercises: t.Exercises})
	}
	return out, nil
}
