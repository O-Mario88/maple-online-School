package curriculum

import (
	"fmt"
	"testing"
)

func TestSpecificationExtents(t *testing.T) {
	cases := []struct {
		subject, class string
		pages          int
		printed        bool
	}{
		{"Biology", "S1", 192, true},
		{"biology", "S2", 256, true},
		{"Mathematics", "S4", 416, true},
		{"Geography", "S3", 224, true},
		{"Physical Education", "S1", 96, true},
		{"Kiswahili", "S4", 60, true},
		{"Information and Communication Technology", "S1", 192, true},
		{"Christian Religious Education", "S2", 96, true},
		{"Biology", "S5", defaultBookPages, false},
		{"Underwater Basket Weaving", "S1", defaultBookPages, false},
	}
	for _, c := range cases {
		pages, printed := specExtent(c.subject, c.class)
		if pages != c.pages || printed != c.printed {
			t.Errorf("%s %s: got %d %v, want %d %v", c.class, c.subject, pages, printed, c.pages, c.printed)
		}
	}
}

func TestChapterPagesFollowPeriodsAndAddUp(t *testing.T) {
	cases := []struct {
		total   int
		periods []int
		want    []int
	}{
		{192, []int{6, 2}, []int{144, 48}},
		{100, []int{1, 1, 1}, []int{34, 33, 33}},
		{192, []int{12, 0, 6}, []int{64, 64, 64}}, // a topic without periods shares the book equally
		{10, nil, []int{}},
	}
	for _, c := range cases {
		got := chapterPages(c.total, c.periods)
		if fmt.Sprint(got) != fmt.Sprint(c.want) {
			t.Errorf("%d over %v: got %v, want %v", c.total, c.periods, got, c.want)
		}
		sum := 0
		for _, p := range got {
			sum += p
		}
		if len(c.periods) > 0 && sum != c.total {
			t.Errorf("%d over %v: chapters add up to %d", c.total, c.periods, sum)
		}
	}
}

func TestChapterStatus(t *testing.T) {
	cases := []struct {
		name  string
		items []string
		task  string
		want  string
	}{
		{"nothing", nil, "", chapterNotStarted},
		{"a task", nil, stageAssigned, chapterAssigned},
		{"a draft", []string{chapterDraft}, "", chapterDraft},
		{"the best item wins", []string{chapterDraft, chapterInReview}, "", chapterInReview},
		{"an open task outranks a draft", []string{chapterDraft}, stageChangesRequested, chapterChangesRequested},
		{"an approved chapter is approved", []string{chapterApproved, chapterDraft}, stageAssigned, chapterApproved},
		{"a partly aligned book needs an update", []string{chapterNeedsUpdate}, "", chapterNeedsUpdate},
	}
	for _, c := range cases {
		if got := chapterStatus(c.items, c.task); got != c.want {
			t.Errorf("%s: got %s, want %s", c.name, got, c.want)
		}
	}
}

func TestBookRule(t *testing.T) {
	if bookRule("Lower Secondary") != ruleSpecification {
		t.Error("S1–S4 books follow NCDC's Textbook Specification")
	}
	for _, level := range []string{"Primary", "Advanced Secondary"} {
		if bookRule(level) != ruleMaple {
			t.Errorf("%s books follow Maple's rule (NR17)", level)
		}
	}
}
