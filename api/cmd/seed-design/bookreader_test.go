package main

import (
	"encoding/json"
	"testing"
)

// A cut-down sample book reader in the export's shape (camelCase, pictures as $asset).
const sampleBookReaderJSON = `{
  "learner": {"id": "s-amina", "name": "Amina"},
  "book": {"id": "our-environment", "title": "Our Environment", "subject": "Social Studies", "level": "Primary 6",
           "stats": {"uploader": "Mrs. Harriet Akello", "views": 1246, "rating": 4.8, "likes": 318, "comments": 42},
           "pages": 56, "cover": {"$asset": "src/mock/images/lib-t-our-environment.png"},
           "about": "Explains the components, importance and conservation of the environment for Primary 6 learners."},
  "saved": {"lastPage": 12, "read": [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24,
            26, 27, 28, 29, 30, 31, 33, 34, 35, 36, 37, 38, 40, 41]}
}`

func TestTheSampleBookBecomesTheLearnersLibraryItem(t *testing.T) {
	b, err := bookReaderFromExport(json.RawMessage(sampleBookReaderJSON))
	if err != nil {
		t.Fatal(err)
	}
	if b.title != "Our Environment" || b.about != "Explains the components, importance and conservation of the environment for Primary 6 learners." {
		t.Errorf("the book's title and what it is about: %+v", b)
	}
	if b.cover != "library/lib-t-our-environment.png" || b.assets[b.cover] != "src/mock/images/lib-t-our-environment.png" {
		t.Errorf("the cover becomes a site image under library/: %q %v", b.cover, b.assets)
	}
	if b.percent != 67.86 || b.lastPage != 12 {
		t.Errorf("the learner's place: 38 of 56 pages read, on page 12: %v %d", b.percent, b.lastPage)
	}
}

func TestASampleBookWithoutPagesIsRefused(t *testing.T) {
	if _, err := bookReaderFromExport(json.RawMessage(`{"book": {"title": "Empty", "pages": 0}, "saved": {"lastPage": 1, "read": []}}`)); err == nil {
		t.Error("a book with no pages should be an error")
	}
}
