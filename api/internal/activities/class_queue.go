package activities

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// Where a learner's work on an activity stands, as the teacher's marking workspace lists it (Edwin's design of 24
// December 2026). The server works it out on every read, so no screen guesses it.
const (
	// StandingNotHandedIn is nothing handed in, with no due date or one still to come; a draft counts as nothing.
	StandingNotHandedIn = "not_handed_in"
	// StandingMissing is nothing handed in once the due date has passed.
	StandingMissing = "missing"
	// StandingAwaiting is work handed in for the first time and not yet marked.
	StandingAwaiting = "awaiting"
	// StandingResubmitted is work handed in again after it was returned.
	StandingResubmitted = "resubmitted"
	// StandingReturned is work returned for improvement and not yet handed in again.
	StandingReturned = "returned"
	// StandingAssessed is assessed work.
	StandingAssessed = "assessed"
	// StandingFollowUp is assessed work with a follow-up that has opened and the learner still owes.
	StandingFollowUp = "follow_up"
	// StandingSuggested is work to mark with a suggestion ready beside it.
	StandingSuggested = "ai_ready"
)

// Standing reads where work stands from its stored status. status is "" where nothing is handed in; submissions
// counts hand-ins; overdue says the activity's due date has passed; owed says a follow-up of the work has opened and
// is neither done nor cancelled.
func Standing(status string, submissions int32, overdue, owed bool) string {
	switch status {
	case "submitted":
		if submissions > 1 {
			return StandingResubmitted
		}
		return StandingAwaiting
	case "returned":
		return StandingReturned
	case "assessed":
		if owed {
			return StandingFollowUp
		}
		return StandingAssessed
	}
	if overdue {
		return StandingMissing
	}
	return StandingNotHandedIn
}

// QueueRow is one learner of the class in an activity's queue. Stream is the learner's stream at the activity's level
// in their school, or "" for a learner in none. AttemptID and SubmittedAt are null until work is
// handed in; Score is the marks the standing assessment gives and Max what the activity is marked out of, each null
// where there are no marks to show.
type QueueRow struct {
	Learner     int64      `json:"learner"`
	Name        string     `json:"name"`
	Photo       string     `json:"photo"`
	ClassID     int64      `json:"class_id"`
	ClassName   string     `json:"class_name"`
	Stream      string     `json:"stream"`
	Status      string     `json:"status"`
	AttemptID   *int64     `json:"attempt_id"`
	Submissions int32      `json:"submissions"`
	SubmittedAt *time.Time `json:"submitted_at"`
	Score       *int32     `json:"score"`
	Max         *int32     `json:"max"`
}

// ClassQueue is an activity with the learners it is set for, as its teachers read them.
type ClassQueue struct {
	Activity Activity   `json:"activity"`
	Results  []QueueRow `json:"results"`
	// Assistant says whether a marking suggestion can be asked for.
	Assistant bool `json:"assistant"`
}

// classQueue lists the learners of the teacher's schools who have a place today in a class of the activity's level
// and subject, each with where their work stands: every class for the teacher who made the activity and a school's
// leaders, else the classes the teacher takes. A project's is its creator's.
func (s *store) classQueue(ctx context.Context, user identity.User, id int64, now time.Time) (ClassQueue, error) {
	q := dbgen.New(s.pool)
	a, err := loadActivity(ctx, q, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return ClassQueue{}, errNotFound
	}
	if err != nil {
		return ClassQueue{}, err
	}
	schools, leads, err := teachesAndLeads(ctx, q, user.ID)
	if err != nil {
		return ClassQueue{}, err
	}
	made := false
	if a.Kind == KindProject || a.Origin != "maple" {
		ok, err := mayManageActivity(ctx, q, user, id, a.Origin)
		if err != nil {
			return ClassQueue{}, err
		}
		if !ok || a.SchoolID == nil {
			return ClassQueue{}, errNotFound
		}
		schools = []int64{*a.SchoolID}
		author, err := q.ActivityAuthor(ctx, id)
		if err != nil {
			return ClassQueue{}, fmt.Errorf("who made the activity: %w", err)
		}
		made = author.Valid && author.Int64 == user.ID
	}
	if len(schools) == 0 {
		return ClassQueue{}, errNotFound
	}
	rows, err := q.ActivityClassQueue(ctx, dbgen.ActivityClassQueueParams{Activity: id, Schools: schools, Leads: leads, EveryClass: made, Teacher: user.ID, ClassLevel: a.ClassLevelID, Subject: a.SubjectID})
	if err != nil {
		return ClassQueue{}, fmt.Errorf("class queue: %w", err)
	}
	overdue := a.DueAt != nil && a.DueAt.Before(now)
	out := ClassQueue{Assistant: s.assistant.Available(), Activity: a, Results: make([]QueueRow, 0, len(rows))}
	learners := make([]int64, 0, len(rows))
	for _, r := range rows {
		row := QueueRow{Learner: r.LearnerID, Name: r.LearnerName, ClassID: r.ClassID, ClassName: r.ClassName, Stream: r.Stream,
			Status: Standing(r.AttemptStatus, r.Submissions, overdue, r.FollowUpOwed), AttemptID: int64Ptr(r.AttemptID),
			Submissions: r.Submissions, SubmittedAt: timePtr(r.SubmittedAt)}
		if r.Suggested && (row.Status == StandingAwaiting || row.Status == StandingResubmitted) {
			row.Status = StandingSuggested
		}
		if r.Picture != "" {
			row.Photo = picturePrefix + r.Picture
		}
		if r.Score >= 0 && a.TotalMarks != nil {
			score := r.Score
			row.Score, row.Max = &score, a.TotalMarks
		}
		out.Results = append(out.Results, row)
		learners = append(learners, r.LearnerID)
	}
	if s.photos != nil && len(learners) > 0 {
		links, err := s.photos(ctx, q, learners)
		if err != nil {
			return ClassQueue{}, fmt.Errorf("class queue photos: %w", err)
		}
		// The photo a learner uploaded themselves comes before a picture kept for them.
		for i := range out.Results {
			if link := links[out.Results[i].Learner]; link != "" {
				out.Results[i].Photo = link
			}
		}
	}
	slices.SortFunc(out.Results, func(x, y QueueRow) int {
		return cmp.Or(cmp.Compare(x.ClassName, y.ClassName), cmp.Compare(x.ClassID, y.ClassID), cmp.Compare(x.Name, y.Name), cmp.Compare(x.Learner, y.Learner))
	})
	return out, nil
}

func (s *Service) classQueue(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r, "id")
	if !ok {
		notFound(w)
		return
	}
	out, err := s.store.classQueue(r.Context(), identity.UserFrom(r.Context()), id, time.Now())
	write(w, http.StatusOK, out, err)
}
