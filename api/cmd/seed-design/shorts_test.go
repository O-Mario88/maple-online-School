package main

import (
	"encoding/json"
	"strings"
	"testing"
)

func publicPagesWith(public string) pagesExport {
	return pagesExport{Pages: map[string]json.RawMessage{"publicPages": json.RawMessage(public)}}
}

const shortsSample = `{"shortsFeed": {
	"topics": ["For You", "Mathematics", "Science"],
	"heroPhoto": {"$asset": "assets/images/mock/shorts-hero.jpg"},
	"promises": ["Bite-sized learning", "Free to watch"],
	"clips": [
		{"id": "s1", "photo": {"$asset": "assets/images/mock/short-1.jpg"}, "title": "Multiply Fractions Easily", "topic": "Mathematics",
		 "board": "UNEB", "level": "Primary", "subject": "Mathematics", "type": "Revision tip", "language": "English",
		 "teacher": "Mr. James Kato", "teacherTitle": "Mathematics Teacher", "meta": "UNEB · P7",
		 "caption": {"lead": "Multiply", "highlight": "Fractions", "tail": "in 60 Seconds"},
		 "views": 1200000, "likes": 34000, "comments": 1200, "shares": 5400, "tint": "#223A58", "emoji": "👨🏾‍🏫",
		 "desc": "A quick and simple method.", "tags": ["UNEB", "Fractions"]},
		{"id": "s2", "title": "Keep Going", "topic": "Motivation", "board": "Any", "level": "Any level", "subject": "Study skills",
		 "type": "Student story", "language": "French", "teacher": "Ms. Faith Achieng", "teacherTitle": "Counsellor", "meta": "All learners",
		 "caption": {"lead": "Your", "highlight": "Dreams", "tail": "Are Possible"}, "views": 980000, "likes": 27000, "comments": 1500,
		 "shares": 6100, "tint": "#253553", "emoji": "🌟", "desc": "A former learner's story.", "tags": ["Motivation"]}
	],
	"trending": [{"title": "Top 10 Algebra Tips", "views": 1900000}],
	"courseSlug": "s3-algebra"
}}`

func TestTheSampleShortsBecomeMapleShorts(t *testing.T) {
	s, pictures, err := shortsFromExport(publicPagesWith(shortsSample))
	if err != nil {
		t.Fatal(err)
	}
	if len(s.Topics) != 3 || s.Topics[0] != "For You" || len(s.Promises) != 2 {
		t.Errorf("the sample's topics and promises: %+v %+v", s.Topics, s.Promises)
	}
	if s.HeroPhoto == nil || *s.HeroPhoto != "shorts/hero.jpg" || pictures["shorts/hero.jpg"] != "assets/images/mock/shorts-hero.jpg" {
		t.Errorf("the hero picture is stored as a site image: %v %v", s.HeroPhoto, pictures)
	}
	if len(s.Clips) != 2 {
		t.Fatalf("both clips, in order: %+v", s.Clips)
	}
	c := s.Clips[0]
	if c.ID != "s1" || c.Title != "Multiply Fractions Easily" || c.TeacherTitle != "Mathematics Teacher" || c.Type != "Revision tip" ||
		c.Description != "A quick and simple method." || c.Caption.Highlight != "Fractions" || c.Tint != "#223A58" || len(c.Tags) != 2 {
		t.Errorf("a clip's details: %+v", c)
	}
	if c.Photo == nil || *c.Photo != "shorts/s1.jpg" || pictures["shorts/s1.jpg"] != "assets/images/mock/short-1.jpg" {
		t.Errorf("a clip's picture is stored as a site image: %v %v", c.Photo, pictures)
	}
	if s.Clips[1].Photo != nil || len(pictures) != 2 {
		t.Errorf("a clip with no picture stores none: %v %v", s.Clips[1].Photo, pictures)
	}
	body, err := json.Marshal(s)
	if err != nil {
		t.Fatal(err)
	}
	for _, invented := range []string{"views", "likes", "comments", "shares", "trending", "Top 10 Algebra Tips"} {
		if strings.Contains(string(body), invented) {
			t.Errorf("the counts are brought forward, not stored with the clips, and the trending list is left behind (%s): %s", invented, body)
		}
	}
	if s.CourseSlug != "s3-algebra" {
		t.Errorf("the course the viewer links to: %q", s.CourseSlug)
	}
}

// Edwin, 18 Dec 2026: "Add the view counts, ratings and comments." The sample's figures are what each clip
// gathered before Maple kept its own records, so they are brought forward; nothing counts shares.
func TestTheSampleShortsCountsAreBroughtForward(t *testing.T) {
	forward, err := shortCountsFromExport(publicPagesWith(shortsSample))
	if err != nil {
		t.Fatal(err)
	}
	want := map[string]int64{
		"views:s1": 1200000, "likes:s1": 34000, "comments:s1": 1200,
		"views:s2": 980000, "likes:s2": 27000, "comments:s2": 1500,
	}
	if len(forward) != len(want) {
		t.Fatalf("views, likes and comments for each clip, no shares: %v", forward)
	}
	for k, v := range want {
		if forward[k] != v {
			t.Errorf("%s: want %d, got %d", k, v, forward[k])
		}
	}
}

func TestTheSampleShortsMustHaveClips(t *testing.T) {
	for _, raw := range []string{`{}`, `{"shortsFeed": {"topics": ["For You"], "clips": []}}`, `{"shortsFeed": {"clips": [{"id": "", "title": "No id"}]}}`} {
		if _, _, err := shortsFromExport(publicPagesWith(raw)); err == nil {
			t.Errorf("%s: want an error", raw)
		}
	}
}
