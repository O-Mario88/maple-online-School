package netfeed

import (
	"errors"
	"slices"
	"strconv"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// Place is one class someone learns or teaches in, with its school and class level.
type Place struct {
	Class, School, Level int64
}

// Viewer is what decides what someone may see and post: their role, the classes they learn and teach
// in, the schools where they are staff (and lead), and the schools they follow.
type Viewer struct {
	ID       int64
	Role     string
	Verified bool
	Learns   []Place
	Teaches  []Place
	Staff    []int64
	Leads    []int64
	Followed []int64
}

// Draft is a post someone wants to make.
type Draft struct {
	Kind, Scope          string
	Class, School, Level int64
	// The school it is posted for, when it is a school's official post.
	AsSchool int64
}

// Post is what the rules need to know about an existing post.
type Post struct {
	Author         int64
	Kind, Scope    string
	Level          int64
	AnswersVisible string
	Due            *time.Time
	// Closed: the teacher closed the question, so it takes no more answers.
	Closed bool
}

// Show is which answers to a question a viewer may see.
type Show int

const (
	ShowNone Show = iota
	ShowOwn
	ShowAll
)

const (
	statusPublished = "published"
	statusPending   = "pending"
)

var (
	ErrForbidden = errors.New("not allowed")
	ErrClosed    = errors.New("closed")
)

var (
	learnerKinds = []string{"post", "question"}
	teacherKinds = []string{"post", "question", "project", "idea", "resource", "event"}
	schoolKinds  = []string{"post", "event", "vacancy", "project"}
)

func isLearner(v Viewer) bool { return v.Role == "student" }

// IsTeacher: verified teachers, school staff and Maple's own team join the teacher network.
func IsTeacher(v Viewer) bool {
	return (v.Role == "teacher" && v.Verified) || v.Role == "admin" || len(v.Staff) > 0
}

func hasPlace(places []Place, match func(Place) bool) bool { return slices.ContainsFunc(places, match) }

// CanPost decides whether the viewer may make this post and, if so, whether it is published at once
// (staff and verified schools) or waits for a moderator (learners).
func CanPost(v Viewer, d Draft, schoolVerified bool) (string, error) {
	if d.AsSchool != 0 {
		if !slices.Contains(v.Leads, d.AsSchool) || !schoolVerified || d.Scope != "public" || !slices.Contains(schoolKinds, d.Kind) {
			return "", ErrForbidden
		}
		return statusPublished, nil
	}
	if isLearner(v) {
		if !slices.Contains(learnerKinds, d.Kind) || !learnerReaches(v, d) {
			return "", ErrForbidden
		}
		return statusPending, nil
	}
	if !IsTeacher(v) || !slices.Contains(teacherKinds, d.Kind) || !teacherReaches(v, d) {
		return "", ErrForbidden
	}
	return statusPublished, nil
}

func learnerReaches(v Viewer, d Draft) bool {
	switch d.Scope {
	case "class":
		return hasPlace(v.Learns, func(p Place) bool { return p.Class == d.Class })
	case "school_level":
		return hasPlace(v.Learns, func(p Place) bool { return p.School == d.School && p.Level == d.Level })
	case "maple_level":
		return hasPlace(v.Learns, func(p Place) bool { return p.Level == d.Level })
	}
	return false
}

func teacherReaches(v Viewer, d Draft) bool {
	switch d.Scope {
	case "teachers":
		return true
	case "class":
		return hasPlace(v.Teaches, func(p Place) bool { return p.Class == d.Class })
	case "school_level":
		if slices.Contains(v.Leads, d.School) {
			return true
		}
		return slices.Contains(v.Staff, d.School) && hasPlace(v.Teaches, func(p Place) bool { return p.School == d.School && p.Level == d.Level })
	case "maple_level":
		return hasPlace(v.Teaches, func(p Place) bool { return p.Level == d.Level })
	}
	return false
}

// CanAnswer: learners answer questions in their scope (the caller has already checked they can see it)
// until the question closes.
func CanAnswer(v Viewer, p Post, now time.Time) error {
	if !isLearner(v) || p.Kind != "question" {
		return ErrForbidden
	}
	if p.Closed || (p.Due != nil && !now.Before(*p.Due)) {
		return ErrClosed
	}
	return nil
}

// AnswersShown is which answers to a question the viewer sees: the teacher who asked sees them all;
// a learner sees others' only as the question allows, so they answer in their own words first.
func AnswersShown(v Viewer, p Post, answered bool) Show {
	if v.ID == p.Author {
		return ShowAll
	}
	switch p.AnswersVisible {
	case "open":
		return ShowAll
	case "after_answer":
		if answered {
			return ShowAll
		}
		return ShowNone
	default:
		if answered {
			return ShowOwn
		}
		return ShowNone
	}
}

// FeedParams is the feed query's view of the viewer: their classes, levels and schools.
func FeedParams(v Viewer) dbgen.VisiblePostsParams {
	p := dbgen.VisiblePostsParams{
		Viewer: v.ID, Followed: orEmpty(v.Followed), IsTeacher: IsTeacher(v), LeadSchools: orEmpty(v.Leads),
		Classes: []int64{}, LearnerSchoolLevels: []string{}, LearnerLevels: []int64{}, TeachLevels: []int64{}, TeachSchoolLevels: []string{},
		MySchools: orEmpty(v.Staff),
	}
	for _, pl := range v.Learns {
		p.Classes = append(p.Classes, pl.Class)
		p.LearnerSchoolLevels = append(p.LearnerSchoolLevels, pair(pl))
		p.LearnerLevels = appendNew(p.LearnerLevels, pl.Level)
		p.MySchools = appendNew(p.MySchools, pl.School)
	}
	for _, pl := range v.Teaches {
		p.Classes = append(p.Classes, pl.Class)
		p.TeachLevels = appendNew(p.TeachLevels, pl.Level)
		p.TeachSchoolLevels = append(p.TeachSchoolLevels, pair(pl))
	}
	return p
}

// pair is a place's school and level as "school:level", how the feed query matches them.
func pair(pl Place) string {
	return strconv.FormatInt(pl.School, 10) + ":" + strconv.FormatInt(pl.Level, 10)
}

func orEmpty(ids []int64) []int64 {
	if ids == nil {
		return []int64{}
	}
	return slices.Clone(ids)
}

func appendNew(ids []int64, id int64) []int64 {
	if slices.Contains(ids, id) {
		return ids
	}
	return append(ids, id)
}
