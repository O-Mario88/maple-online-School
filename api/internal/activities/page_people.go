package activities

import (
	"context"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// The activity page's side cards (Edwin's design of 24 December 2026) name the class's teacher and the learner's
// study squad. Both are read from the learner's place in the class as it stands on this request: a learner who has
// left the class is sent neither, and a squad only while they are in it.

// squadCardFaces is how many members the squad card pictures.
const squadCardFaces = 6

// PageTeacher is the class's teacher on a learner's activity page. Page is the handle of their public page, where a
// learner may write to them, or "" when they have none published. Photo is a link to their picture, or "": the
// photo they uploaded, else the picture of their published page, else the one their account holds.
type PageTeacher struct {
	Name  string `json:"name"`
	Photo string `json:"photo"`
	Page  string `json:"page"`
}

// PageSquad is the learner's study squad in the class: Members counts everyone in it today, the learner included.
// DiscussionClosed says why the squad's discussion of this activity is not open to the learner as things stand
// ("" when it is), so the card can say so without asking for the discussion.
type PageSquad struct {
	Slug             string   `json:"slug"`
	Name             string   `json:"name"`
	Members          int32    `json:"members"`
	Faces            []string `json:"faces"`
	DiscussionClosed string   `json:"discussion_closed"`
}

// PhotoLinks answers a link to the picture of each person who has one, read on the connection of q.
type PhotoLinks func(ctx context.Context, q *dbgen.Queries, users []int64) (map[int64]string, error)

// people fills the page's teacher and squad for a learner who reads the activity through one of their classes; a
// subject no class covers has neither.
func (s *store) people(ctx context.Context, q *dbgen.Queries, p Place, out *LearnerView) error {
	if p.Class == 0 {
		return nil
	}
	teacher, err := q.ActivityClassTeacher(ctx, dbgen.ActivityClassTeacherParams{Class: p.Class, Learner: p.Learner})
	switch {
	case errors.Is(err, pgx.ErrNoRows):
	case err != nil:
		return fmt.Errorf("class teacher: %w", err)
	default:
		out.Teacher = &PageTeacher{Name: teacher.Name, Page: teacher.Page}
		if teacher.Picture != "" {
			out.Teacher.Photo = picturePrefix + teacher.Picture
		}
		if s.photos != nil {
			links, err := s.photos(ctx, q, []int64{teacher.ID})
			if err != nil {
				return fmt.Errorf("class teacher's photo: %w", err)
			}
			// The photo the teacher uploaded themselves comes before a picture kept for them.
			if link := links[teacher.ID]; link != "" {
				out.Teacher.Photo = link
			}
		}
	}
	squad, err := q.ActivityClassSquad(ctx, dbgen.ActivityClassSquadParams{Class: pgtype.Int8{Int64: p.Class, Valid: true}, Learner: p.Learner, Activity: out.Activity.ID})
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("class squad: %w", err)
	}
	faces, err := q.ActivitySquadFaces(ctx, dbgen.ActivitySquadFacesParams{Squad: squad.ID, Faces: squadCardFaces})
	if err != nil {
		return fmt.Errorf("class squad's faces: %w", err)
	}
	if faces == nil {
		faces = []string{}
	}
	out.Squad = &PageSquad{Slug: squad.Slug, Name: squad.Name, Members: squad.Members, Faces: faces}
	return nil
}

// squadCard is the squad card saying whether the squad's discussion of the activity is open to a learner whose
// work stands as it does.
func squadCard(squad *PageSquad, a Activity, work *dbgen.ActivityAttempt) *PageSquad {
	if squad == nil {
		return nil
	}
	card := *squad
	card.DiscussionClosed = discussionAccess(a.Discussion, a.FollowUpOnly, progressOf(a, work)).closed
	return &card
}
