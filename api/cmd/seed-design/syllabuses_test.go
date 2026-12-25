package main

import (
	"strings"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/curriculum/syllabus"
)

func TestEverySampleSyllabusIsOneMapleHolds(t *testing.T) {
	names, err := sampleSyllabusNames()
	if err != nil {
		t.Fatal(err)
	}
	if len(names) != len(sampleSyllabusFiles) {
		t.Fatalf("%d of the %d syllabuses: %v", len(names), len(sampleSyllabusFiles), names)
	}
	for i, name := range names {
		if !strings.HasSuffix(name, "/"+sampleSyllabusFiles[i]) {
			t.Errorf("%s stands for %s", name, sampleSyllabusFiles[i])
		}
		if _, err := syllabus.Load(name); err != nil {
			t.Errorf("%s: %v", name, err)
		}
	}
}
