package main

// School admin › Timetable's sample (docs/school-timetable.md, T2): Kampala Hill School's day of periods and breaks,
// Primary 4A's periods per week so that the sample's unscheduled periods are left over, the double booking the sample
// reports, the lessons in Primary 4B that make the sample's substitutes free when it says and teaching what it says,
// and the teachers' photos. Primary 4A's week itself is stored by seedTimetable.

import (
	"encoding/json"
	"fmt"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
)

// substituteClass is where the substitutes' other lessons are taught.
const substituteClass = "Primary 4B"

var weekdays = []string{"Mon", "Tue", "Wed", "Thu", "Fri"}

type timetablePeriod struct{ start, end, label string }

// timetableNeed is a class's periods per week of a subject or named period.
type timetableNeed struct {
	class, subject, teacher string
	periods                 int
}

// timetableClash is the sample's double booking: the other class's lesson that collides with Primary 4A's.
type timetableClash struct {
	teacher, subject, class, room, start string
	day                                  int
}

// timetableCover is one of the sample's substitutes: what they teach and when on the day they are free until.
type timetableCover struct {
	name, from, until string
	day               int
	subjects          []string
}

type timetableLesson struct {
	day                           int
	start, end                    string
	subject, label, room, teacher string
}

type schoolTimetableSeed struct {
	periods     []timetablePeriod
	lessons     []timetableLesson // Primary 4A's week
	needs       []timetableNeed
	conflict    timetableClash
	substitutes []timetableCover
	faces       map[string]string
}

type schoolTimetableExport struct {
	Timetable struct {
		Slots []struct {
			Time    string         `json:"time"`
			Label   string         `json:"label"`
			Lessons []designLesson `json:"lessons"`
		} `json:"slots"`
		Unscheduled []struct {
			Subject string `json:"subject"`
			Label   string `json:"label"`
			Cls     string `json:"cls"`
			Periods string `json:"periods"`
		} `json:"unscheduled"`
		Conflicts []struct {
			Title string `json:"title"`
			Body  string `json:"body"`
		} `json:"conflicts"`
		Substitutes []struct {
			Name     string `json:"name"`
			Subjects string `json:"subjects"`
			Free     string `json:"free"`
		} `json:"substitutes"`
		Faces map[string]struct {
			Asset string `json:"$asset"`
		} `json:"faces"`
	} `json:"timetable"`
}

var (
	clashBody = regexp.MustCompile(`^(\w{3}) (\d{1,2}:\d{2}) – (.+) for (\w+) and (\w+), both in (.+)$`)
	freeSpan  = regexp.MustCompile(`^Free (\w{3}) (.+)$`)
	countOf   = regexp.MustCompile(`^(\d+)`)
)

func schoolTimetableFromExport(raw json.RawMessage) (schoolTimetableSeed, error) {
	var x schoolTimetableExport
	if err := json.Unmarshal(raw, &x); err != nil {
		return schoolTimetableSeed{}, fmt.Errorf("the Timetable sample: %w", err)
	}
	t := x.Timetable
	out := schoolTimetableSeed{faces: map[string]string{}}
	for _, row := range t.Slots {
		start, end, err := period(row.Time)
		if err != nil {
			return out, err
		}
		out.periods = append(out.periods, timetablePeriod{start, end, row.Label})
		for day, l := range row.Lessons {
			out.lessons = append(out.lessons, timetableLesson{day, start, end, l.Subject, l.Label, l.Room, l.Teacher})
		}
	}
	for _, u := range t.Unscheduled {
		m := countOf.FindStringSubmatch(u.Periods)
		if m == nil {
			return out, fmt.Errorf("unreadable periods %q", u.Periods)
		}
		left, _ := strconv.Atoi(m[1])
		taught, teacher := out.taughtAs(u.Label)
		out.needs = append(out.needs, timetableNeed{class: u.Cls, subject: u.Label, teacher: teacher, periods: left + taught})
	}
	if len(t.Conflicts) > 0 {
		c, err := readClash(t.Conflicts[0].Title, t.Conflicts[0].Body)
		if err != nil {
			return out, err
		}
		out.conflict = c
	}
	for _, s := range t.Substitutes {
		m := freeSpan.FindStringSubmatch(s.Free)
		if m == nil {
			return out, fmt.Errorf("unreadable free time %q", s.Free)
		}
		from, until, err := period(m[2])
		if err != nil {
			return out, err
		}
		cover := timetableCover{name: s.Name, day: slices.Index(weekdays, m[1]), from: from, until: until}
		for _, subject := range strings.Split(s.Subjects, ",") {
			cover.subjects = append(cover.subjects, strings.TrimSpace(subject))
		}
		out.substitutes = append(out.substitutes, cover)
	}
	for name, f := range t.Faces {
		out.faces[name] = f.Asset
	}
	return out, nil
}

// taughtAs counts Primary 4A's lessons of a subject (by its design label) and says who teaches them.
func (t schoolTimetableSeed) taughtAs(subject string) (int, string) {
	n, teacher := 0, ""
	for _, l := range t.lessons {
		if l.subject == subject {
			n++
			teacher = l.teacher
		}
	}
	return n, teacher
}

func readClash(title, body string) (timetableClash, error) {
	m := clashBody.FindStringSubmatch(body)
	teacher, ok := strings.CutSuffix(title, " is double-booked")
	if m == nil || !ok {
		return timetableClash{}, fmt.Errorf("unreadable conflict %q: %q", title, body)
	}
	start, err := clock(m[2])
	if err != nil {
		return timetableClash{}, err
	}
	other := m[5]
	if other == "P4A" {
		other = m[4]
	}
	return timetableClash{teacher: teacher, day: slices.Index(weekdays, m[1]), start: start, subject: m[3],
		class: "Primary " + strings.TrimPrefix(other, "P"), room: m[6]}, nil
}

// seedSchoolTimetable stores the sample's day, needs, double booking and substitutes for Kampala Hill School.
func (s *seeder) seedSchoolTimetable(pages pagesExport, appRoot string) error {
	tt, err := schoolTimetableFromExport(pages.Pages["schoolAdmin"])
	if err != nil {
		return err
	}
	school := s.schools[1]
	for _, p := range tt.periods {
		if err := s.exec(`INSERT INTO school_timetable_periods (institution_id, starts, ends, label) VALUES ($1, $2, $3, $4)
			ON CONFLICT (institution_id, starts) DO UPDATE SET ends = excluded.ends, label = excluded.label`, school, p.start, p.end, p.label); err != nil {
			return fmt.Errorf("the period at %s: %w", p.start, err)
		}
	}
	for _, n := range tt.needs {
		if err := s.need(n); err != nil {
			return err
		}
	}
	if err := s.clash(school, tt); err != nil {
		return err
	}
	for _, c := range tt.substitutes {
		if err := s.substitute(tt, c); err != nil {
			return err
		}
	}
	blobs := mediaBlobs()
	for name, asset := range tt.faces {
		id, err := s.user(name)
		if err != nil {
			return err
		}
		if err := s.sharedProfilePhoto(blobs, id, filepath.Join(appRoot, asset)); err != nil {
			return fmt.Errorf("%s's photo: %w", name, err)
		}
	}
	return nil
}

// need stores a class's periods per week: under the curriculum subject when there is one, always with the design's
// name for it, so the page says Art rather than Art and Design.
func (s *seeder) need(n timetableNeed) error {
	class, ok := s.designClasses[n.class]
	if !ok {
		return fmt.Errorf("no class %q", n.class)
	}
	var subject, teacher any
	if id := s.subject(n.subject); id != 0 {
		subject = id
	}
	if n.teacher != "" {
		id, err := s.user(n.teacher)
		if err != nil {
			return err
		}
		teacher = id
	}
	return s.exec(`INSERT INTO school_timetable_requirements (class_id, subject_id, label, periods, teacher_id) VALUES ($1, $2, $3, $4, $5)
		ON CONFLICT (class_id, (coalesce(subject_id, 0)), label) DO UPDATE SET periods = excluded.periods, teacher_id = excluded.teacher_id`,
		class, subject, n.subject, n.periods, teacher)
}

// clash makes the other class the sample names and gives it the lesson that collides with Primary 4A's.
func (s *seeder) clash(school int64, tt schoolTimetableSeed) error {
	c := tt.conflict
	if c.teacher == "" {
		return nil
	}
	class, ok := s.designClasses[c.class]
	if !ok {
		level, err := s.level(c.class)
		if err != nil {
			return err
		}
		teacher, err := s.user(c.teacher)
		if err != nil {
			return err
		}
		if class, err = s.newClass(c.class, school, level, teacher); err != nil {
			return err
		}
		s.designClasses[c.class] = class
	}
	end, err := tt.endOf(c.start)
	if err != nil {
		return err
	}
	id := s.subject(c.subject)
	return s.slot(class, c.day, c.start, end, c.room, c.teacher, id, lessonLabel(designLesson{Subject: c.subject}, id))
}

// substitute gives a sample substitute a lesson in Primary 4B where the sample says their free time ends, of the
// subject they teach that Primary 4A's week doesn't show them teaching, in a room free then.
func (s *seeder) substitute(tt schoolTimetableSeed, c timetableCover) error {
	subject := c.subjects[0]
	for _, x := range c.subjects {
		if !slices.ContainsFunc(tt.lessons, func(l timetableLesson) bool { return l.teacher == c.name && l.subject == x }) {
			subject = x
			break
		}
	}
	end, err := tt.endOf(c.until)
	if err != nil {
		return err
	}
	room := ""
	for _, r := range []string{"Room 2", "Room 1", "Lab 1", "Computer Lab"} {
		if !slices.ContainsFunc(tt.lessons, func(l timetableLesson) bool { return l.day == c.day && l.start == c.until && l.room == r }) {
			room = r
			break
		}
	}
	id := s.subject(subject)
	return s.slot(s.designClasses[substituteClass], c.day, c.until, end, room, c.name, id, lessonLabel(designLesson{Subject: subject}, id))
}

// endOf is the end of the sample's period starting at start.
func (t schoolTimetableSeed) endOf(start string) (string, error) {
	for _, p := range t.periods {
		if p.start == start {
			return p.end, nil
		}
	}
	return "", fmt.Errorf("no period starts at %s", start)
}
