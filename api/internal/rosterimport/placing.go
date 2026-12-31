package rosterimport

// Which class an imported learner joins, and what the school hears of those who join none.

import (
	"context"
	"fmt"
	"slices"
	"strings"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/schoollearners"
)

// classesFor are the classes a learner joins for the class a file names: the stream of that name with the subject
// classes every learner of it takes, or, when the file says only "S1" and the school has one S1 stream, that one. A
// school that keeps no streams has its own classes by name (byKey). None when the name fits nothing, or two streams.
func classesFor(name string, streams []schoollearners.Stream, byKey map[string]int64) []int64 {
	key := classKey(name)
	if key == "" {
		return nil
	}
	var ofLevel []schoollearners.Stream
	for _, s := range streams {
		if classKey(s.Name) == key {
			return withCore(s)
		}
		if classKey(s.ClassLevel) == key {
			ofLevel = append(ofLevel, s)
		}
	}
	if id, ok := byKey[key]; ok {
		return []int64{id}
	}
	if len(ofLevel) == 1 {
		return withCore(ofLevel[0])
	}
	return nil
}

// ClassNames are the classes a roster may name: the school's own, and any class of a curriculum (the school hears of a
// learner in one it has not opened, and places them later). The zero value knows none and refuses none.
type ClassNames struct {
	own    map[string]bool
	levels []string
}

func namesOf(ctx context.Context, q *dbgen.Queries, school int64) (ClassNames, error) {
	out := ClassNames{own: map[string]bool{}}
	classes, err := q.SchoolClassTitles(ctx, school)
	if err != nil {
		return out, fmt.Errorf("school classes: %w", err)
	}
	for _, c := range classes {
		out.own[classKey(c.Title)] = true
	}
	levels, err := q.ClassLevelNames(ctx)
	if err != nil {
		return out, fmt.Errorf("class levels: %w", err)
	}
	for _, l := range levels {
		key := classKey(l)
		out.levels = append(out.levels, key)
		if number, ok := strings.CutPrefix(key, "grade"); ok {
			out.levels = append(out.levels, "g"+number)
		}
	}
	return out, nil
}

// has reports whether the name is a class of the school's, or a class level with or without a stream ("P4", "P4 Blue",
// but not "P40").
func (c ClassNames) has(name string) bool {
	key := classKey(name)
	if c.own == nil || c.own[key] {
		return true
	}
	return slices.ContainsFunc(c.levels, func(level string) bool {
		stream, ok := strings.CutPrefix(key, level)
		return ok && (stream == "" || stream[0] < '0' || stream[0] > '9')
	})
}

func withCore(s schoollearners.Stream) []int64 {
	out := []int64{s.ID}
	for _, c := range s.SubjectClasses {
		if c.Core {
			out = append(out, c.ID)
		}
	}
	return out
}

// left is the learners an import put in no class, with the class names the school has none for.
type left struct {
	learners int
	names    []string
}

func (l *left) add(name string) {
	l.learners++
	if name = strings.TrimSpace(name); name != "" && !slices.Contains(l.names, name) {
		l.names = append(l.names, name)
	}
}

const namesTold = 3

// say is what the school is told of them, after "Imported 5 students."; empty when every learner has a class.
func (l *left) say(imported int) string {
	if l.learners == 0 {
		return ""
	}
	who := fmt.Sprintf("%d are", l.learners)
	switch {
	case imported == 1:
		who = "They are"
	case l.learners == imported:
		who = "They are all"
	case l.learners == 1:
		who = "1 is"
	}
	why := ""
	if len(l.names) > 0 {
		why = ": your school has no class called " + strings.Join(l.names[:min(len(l.names), namesTold)], " or ")
	}
	return fmt.Sprintf(" %s in no class yet%s. Put them in one from Learners in your school.", who, why)
}
