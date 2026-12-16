package main

import (
	"errors"
	"fmt"
	"math"
	"regexp"
	"strconv"
	"strings"
)

// The sample course's figures (its lesson count, total time, progress, each module's progress, the
// breakdown of lessons done and started, and the class average) are what the records must reproduce:
// the course page computes every one of them from the lessons, their recordings and attendance. The
// sample names only the current module's lessons, so the plan below gives the other modules lessons of
// their own name, with lengths that make the totals come out, and has the learner (and the classmates)
// attend them for as long as the figures say.

var (
	hoursMinutes  = regexp.MustCompile(`^(?:(\d+)h)?\s*(?:(\d+)m)?$`)
	percentFigure = regexp.MustCompile(`^(\d+)%$`)
	weeksFigure   = regexp.MustCompile(`^(\d+)\s+weeks?$`)
	questionCount = regexp.MustCompile(`^(\d+)\s+questions?$`)
)

// courseFigures are the sample's stats, read from their labels.
type courseFigures struct {
	lessons, seconds, average, endsInWeeks int
}

func readCourseFigures(stats []sampleCourseStat) (courseFigures, error) {
	var f courseFigures
	for _, s := range stats {
		value, label := strings.TrimSpace(s.Value), strings.TrimSpace(s.Label)
		switch {
		case label == "Lessons":
			n, err := strconv.Atoi(value)
			if err != nil {
				return f, fmt.Errorf("the lessons figure %q", value)
			}
			f.lessons = n
		case label == "Total time":
			m := hoursMinutes.FindStringSubmatch(value)
			if m == nil || value == "" {
				return f, fmt.Errorf("the total time %q", value)
			}
			h, _ := strconv.Atoi("0" + m[1])
			mins, _ := strconv.Atoi("0" + m[2])
			f.seconds = (h*60 + mins) * 60
		case label == "Class average":
			m := percentFigure.FindStringSubmatch(value)
			if m == nil {
				return f, fmt.Errorf("the class average %q", value)
			}
			f.average, _ = strconv.Atoi(m[1])
		case value == "Ends in":
			m := weeksFigure.FindStringSubmatch(label)
			if m == nil {
				return f, fmt.Errorf("the end %q", label)
			}
			f.endsInWeeks, _ = strconv.Atoi(m[1])
		}
	}
	if f.lessons == 0 || f.seconds == 0 {
		return f, errors.New("the sample course has no lessons or total time figure")
	}
	return f, nil
}

func minutesUp(seconds int) int { return (seconds + 59) / 60 }

// evenParts divides total into n near-equal parts.
func evenParts(total, n int) []int {
	out := make([]int, n)
	for i := range out {
		out[i] = total / n
		if i < total%n {
			out[i]++
		}
	}
	return out
}

// currentLessons are the current module's lessons with the learner's attendance: the done ones watched
// through, the one they are on and the next ones up to the number in progress started.
func currentLessons(s sampleLearnerCourse) ([]courseLessonSeed, error) {
	out := []courseLessonSeed{}
	started := 0
	for _, l := range s.Current.Lessons {
		seed := courseLessonSeed{title: lessonNumber.ReplaceAllString(l.Title, ""), domain: l.Domain, kind: "video"}
		if m := questionCount.FindStringSubmatch(strings.TrimSpace(l.Length)); m != nil {
			seed.kind = "practice"
			seed.questions, _ = strconv.Atoi(m[1])
		} else {
			seed.seconds = recordedSeconds(l.Length)
		}
		switch {
		case l.Status == "done":
			seed.attended = minutesUp(seed.seconds)
			if seed.seconds == 0 {
				seed.attended = attendedMinutes
			}
		case seed.seconds > 0 && (l.Status == "current" || started > 0) && started < s.ProgressBreakdown.InProgress:
			seed.attended = -1 // started; how long is settled with the module's progress
			started++
		}
		out = append(out, seed)
	}
	if started != s.ProgressBreakdown.InProgress {
		return nil, fmt.Errorf("the current module has %d lessons to be in progress, the sample says %d", started, s.ProgressBreakdown.InProgress)
	}
	return out, nil
}

// settleCurrent sets how long the learner watched the started lessons, lengthening them by under half a
// minute each where whole minutes can't make the module's progress, and returns what they watched.
func settleCurrent(lessons []courseLessonSeed, progress float64) (watched, total int, err error) {
	done, video := 0, 0
	started := []int{}
	for i, l := range lessons {
		video += l.seconds
		switch {
		case l.attended > 0:
			done += l.seconds
		case l.attended < 0:
			started = append(started, i)
		}
	}
	if len(started) == 0 || progress <= 0 {
		return done, video, nil
	}
	minutes := int(math.Round((progress*float64(video) - float64(done)) / 60))
	if minutes < len(started) {
		minutes = len(started)
	}
	want := int(math.Round(float64(done+minutes*60) / progress))
	extra := evenParts(want-video, len(started))
	for k, i := range started {
		if extra[k] >= 30 || extra[k] <= -30 {
			return 0, 0, fmt.Errorf("the current module's progress %.2f needs its lessons %ds longer", progress, want-video)
		}
		lessons[i].seconds += extra[k]
	}
	for k, m := range evenParts(minutes, len(started)) {
		i := started[k]
		if m*60 >= lessons[i].seconds {
			return 0, 0, fmt.Errorf("%s would be watched through", lessons[i].title)
		}
		lessons[i].attended = m
	}
	return done + minutes*60, want, nil
}

// planCourse lays the sample's modules out as topics with lessons that reproduce its figures.
func planCourse(s sampleLearnerCourse, f courseFigures) ([]courseTopicSeed, error) {
	cur := -1
	for i, m := range s.Modules {
		if strings.HasSuffix(s.Current.Title, ": "+m.Title) {
			cur = i
		}
	}
	if cur < 0 {
		return nil, fmt.Errorf("the current module %q isn't one of the modules", s.Current.Title)
	}
	current, err := currentLessons(s)
	if err != nil {
		return nil, err
	}
	watchedCur, secondsCur, err := settleCurrent(current, s.Modules[cur].Progress)
	if err != nil {
		return nil, err
	}
	doneCur := 0
	for _, l := range current {
		if l.attended > 0 && l.attended*60 >= l.seconds {
			doneCur++
		}
	}
	finished, untouched := []int{}, []int{}
	for i, m := range s.Modules {
		switch {
		case i == cur:
		case m.Progress >= 1:
			finished = append(finished, i)
		case m.Progress <= 0:
			untouched = append(untouched, i)
		default:
			return nil, fmt.Errorf("only the current module can be part done, not %s", m.Title)
		}
	}
	finishedLessons := s.ProgressBreakdown.Completed - doneCur
	untouchedLessons := f.lessons - len(current) - finishedLessons
	if finishedLessons < len(finished) || untouchedLessons < len(untouched) || (len(finished) == 0) != (finishedLessons == 0) {
		return nil, fmt.Errorf("%d lessons can't fill the modules (%d done, %d to do)", f.lessons, finishedLessons, untouchedLessons)
	}
	finishedSeconds := int(math.Round(s.Progress*float64(f.seconds))) - watchedCur
	untouchedSeconds := f.seconds - secondsCur - finishedSeconds
	if (finishedLessons > 0 && finishedSeconds < finishedLessons*60) || (untouchedLessons > 0 && untouchedSeconds < untouchedLessons*60) {
		return nil, fmt.Errorf("the total time %ds can't hold the lessons", f.seconds)
	}
	topics := make([]courseTopicSeed, len(s.Modules))
	for i, m := range s.Modules {
		topics[i] = courseTopicSeed{name: m.Title, outcomes: []string{}, skills: []string{}}
	}
	topics[cur].outcomes, topics[cur].lessons = s.Current.Outcomes, current
	fill := func(modules []int, lessons, seconds int, attended bool) {
		counts := evenParts(lessons, len(modules))
		lengths := evenParts(seconds, lessons)
		at := 0
		for k, i := range modules {
			for n := 0; n < counts[k]; n++ {
				title := s.Modules[i].Title
				if counts[k] > 1 {
					title = fmt.Sprintf("%s, part %d", title, n+1)
				}
				l := courseLessonSeed{title: title, kind: "video", seconds: lengths[at]}
				if attended {
					l.attended = minutesUp(l.seconds)
				}
				topics[i].lessons = append(topics[i].lessons, l)
				at++
			}
		}
	}
	if len(finished) > 0 {
		fill(finished, finishedLessons, finishedSeconds, true)
	}
	if len(untouched) > 0 {
		fill(untouched, untouchedLessons, untouchedSeconds, false)
	}
	return topics, nil
}

// classmateLessons is how many of the course's lessons each classmate finished (in order), so the class
// average comes out at the sample's: the learner's own count and theirs make average% of every lesson.
func classmateLessons(f courseFigures, learners, learnerDone int) ([]int, error) {
	if learners < 2 {
		return []int{}, nil
	}
	total := int(math.Round(float64(f.average*f.lessons*learners)/100)) - learnerDone
	if total < 0 || total > f.lessons*(learners-1) {
		return nil, fmt.Errorf("a class average of %d%% can't be made with %d learners", f.average, learners)
	}
	return evenParts(total, learners-1), nil
}
