package family

import (
	"context"
	"fmt"
	"math"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/learnerwork"
)

// A linked child the design seeder stored no profile for (every real family) gets a home built from their own
// records: their classes' work, what they handed in and their marks (audit finding F-009). Nothing is invented: a
// section with no records is left empty.

const (
	homeUpcoming    = 4
	homeRecentWork  = 5
	homeSubjects    = 6
	parentWorkLink  = "/family/academics?tab=assignments"
	parentMarksLink = "/family/academics?tab=grades"
)

var subjectPalette = []struct{ color, bg string }{
	{"#1D4ED8", "#EFF6FF"}, {"#047857", "#ECFDF5"}, {"#B45309", "#FFFBEB"},
	{"#7C3AED", "#F5F3FF"}, {"#BE123C", "#FFF1F2"}, {"#0E7490", "#ECFEFF"},
}

// weekRange names the week (Monday to Sunday) that holds now, as the home's header shows it.
func weekRange(now time.Time) string {
	offset := (int(now.Weekday()) + 6) % 7
	start := now.AddDate(0, 0, -offset)
	end := start.AddDate(0, 0, 6)
	switch {
	case start.Year() != end.Year():
		return start.Format("2 Jan 2006") + " – " + end.Format("2 Jan 2006")
	case start.Month() != end.Month():
		return start.Format("2 Jan") + " – " + end.Format("2 Jan 2006")
	}
	return start.Format("2") + " – " + end.Format("2 Jan 2006")
}

// unreadNotifications is the parent's unread in-app notifications.
func (s *PostgresStore) unreadNotifications(ctx context.Context, userID int64) (int, error) {
	var n int
	if err := s.pool.QueryRow(ctx, `SELECT count(*) FROM inbox_notifications WHERE user_id = $1 AND read_at IS NULL`, userID).Scan(&n); err != nil {
		return 0, fmt.Errorf("count unread notifications: %w", err)
	}
	return n, nil
}

// addRecordProfiles adds a profile for every linked child with no stored one.
func (s *PostgresStore) addRecordProfiles(ctx context.Context, userID int64, resp *ParentHomeResponse) error {
	stored := map[string]bool{}
	for _, c := range resp.ChildrenProfiles {
		stored[c.ID] = true
	}
	if resp.ClaimableChild != nil {
		stored[resp.ClaimableChild.ID] = true
	}
	children, err := s.loadPortalChildren(ctx, userID)
	if err != nil {
		return err
	}
	for _, c := range children {
		if stored[c.ID] || c.StudentUserID == nil {
			continue
		}
		p, err := s.recordProfile(ctx, c)
		if err != nil {
			return err
		}
		resp.ChildrenProfiles = append(resp.ChildrenProfiles, p)
	}
	return nil
}

func (s *PostgresStore) recordProfile(ctx context.Context, c PortalChild) (ParentHomeChildProfile, error) {
	grade, err := s.childGrade(ctx, *c.StudentUserID)
	if err != nil {
		return ParentHomeChildProfile{}, err
	}
	work, err := s.setWork(ctx, *c.StudentUserID)
	if err != nil {
		return ParentHomeChildProfile{}, err
	}
	first := c.Name
	if f := strings.Fields(c.Name); len(f) > 0 {
		first = f[0]
	}
	p := ParentHomeChildProfile{
		ID: c.ID, Avatar: c.Avatar, TabName: c.Name, TabGrade: grade, FirstName: first, FullName: c.Name, Grade: grade, School: c.School,
		GradeAndSchool: strings.Trim(grade+" • "+c.School, " •"), ClaimSource: "Family link", StatusBadge: "Learner",
		Subjects: subjectsFrom(work), UpcomingActivities: upcomingFrom(work, time.Now()), RecentWork: recentFrom(work),
		Achievements: []HomeAchievement{}, HomeTips: HomeTips{Items: []string{}}, CompletedReading: []HomeCompletedReading{},
	}
	p.OverallCompletion, p.WeekSummaryTitle, p.WeekSummaryBody = summaryFrom(first, work)
	return p, nil
}

// setWork is everything the learner's own Assignments page lists, each with a number of its own.
func (s *PostgresStore) setWork(ctx context.Context, learner int64) ([]learnerwork.Work, error) {
	work, err := learnerwork.Everything(ctx, s.pool, learner)
	if err != nil {
		return nil, err
	}
	out := make([]learnerwork.Work, 0, len(work))
	for i, w := range work {
		if w.ID == 0 {
			w.ID = firstReading - int64(i)
		}
		out = append(out, w)
	}
	return out, nil
}

// childGrade is the class level of the child's newest active class, or "" when they are in none.
func (s *PostgresStore) childGrade(ctx context.Context, learner int64) (string, error) {
	var grade string
	err := s.pool.QueryRow(ctx, `SELECT COALESCE((SELECT l.name FROM classes_classenrollment e
		JOIN classes_class c ON c.id = e.enrolled_class_id JOIN curriculum_classlevel l ON l.id = c.class_level_id
		WHERE e.student_id = $1 AND e.status = 'active' ORDER BY e.id DESC LIMIT 1), '')`, learner).Scan(&grade)
	if err != nil {
		return "", fmt.Errorf("child's class level: %w", err)
	}
	return grade, nil
}

func summaryFrom(first string, work []learnerwork.Work) (int, string, string) {
	if len(work) == 0 {
		return 0, "No work set yet", first + "'s teachers haven't set any work on Maple yet."
	}
	done := 0
	for _, w := range work {
		if w.State == "submitted" || w.State == "graded" {
			done++
		}
	}
	pct := int(math.Round(float64(done) * 100 / float64(len(work))))
	return pct, fmt.Sprintf("%s has handed in %d of %d", first, done, len(work)),
		fmt.Sprintf("%d of %d pieces of work set for %s are handed in or marked.", done, len(work), first)
}

func subjectsFrom(work []learnerwork.Work) []HomeChildSubject {
	type tally struct{ got, max float64 }
	by := map[string]*tally{}
	order := []string{}
	for _, w := range work {
		if w.Score == nil || w.MaxScore <= 0 || w.Subject == "" {
			continue
		}
		t, ok := by[w.Subject]
		if !ok {
			t = &tally{}
			by[w.Subject] = t
			order = append(order, w.Subject)
		}
		t.got += *w.Score
		t.max += w.MaxScore
	}
	sort.Strings(order)
	out := []HomeChildSubject{}
	for i, name := range order {
		if i == homeSubjects {
			break
		}
		pal := subjectPalette[i%len(subjectPalette)]
		pct := int(math.Round(by[name].got * 100 / by[name].max))
		out = append(out, HomeChildSubject{ID: "s" + strconv.Itoa(i+1), Subject: name, Score: strconv.Itoa(pct) + "%",
			Color: pal.color, Bg: pal.bg, Icon: "book"})
	}
	return out
}

func upcomingFrom(work []learnerwork.Work, now time.Time) []HomeUpcomingActivity {
	due := []learnerwork.Work{}
	for _, w := range work {
		if w.DueAt != nil && w.DueAt.After(now) && (w.State == "due" || w.State == "draft") {
			due = append(due, w)
		}
	}
	sort.SliceStable(due, func(i, j int) bool { return due[i].DueAt.Before(*due[j].DueAt) })
	out := []HomeUpcomingActivity{}
	for i, w := range due {
		if i == homeUpcoming {
			break
		}
		at := w.DueAt.In(time.Local)
		out = append(out, HomeUpcomingActivity{ID: "w" + strconv.FormatInt(w.ID, 10), Dow: at.Format("Mon"), Date: at.Format("2"),
			Title: w.Title, Time: "Due " + at.Format("3:04 PM"), DotColor: "#1D4ED8", RightIcon: "clipboard",
			RightColor: "#1D4ED8", RightBg: "#EFF6FF", Href: parentWorkLink})
	}
	return out
}

func recentFrom(work []learnerwork.Work) []HomeRecentWork {
	out := []HomeRecentWork{}
	for _, w := range work {
		if w.State != "submitted" && w.State != "graded" {
			continue
		}
		r := HomeRecentWork{ID: "w" + strconv.FormatInt(w.ID, 10), Title: w.Title, Subject: w.Subject, Status: "Submitted",
			IconColor: "#1D4ED8", IconBg: "#EFF6FF", Href: parentWorkLink}
		if w.State == "graded" {
			r.Status, r.Href = "Graded", parentMarksLink
			if w.Score != nil {
				r.Score = strconv.FormatFloat(*w.Score, 'f', -1, 64) + "/" + strconv.FormatFloat(w.MaxScore, 'f', -1, 64)
			}
		}
		out = append(out, r)
		if len(out) == homeRecentWork {
			break
		}
	}
	return out
}
