package main

import (
	"encoding/json"
	"strings"
	"testing"
	"time"
)

func TestTeacherVerificationFromExport(t *testing.T) {
	raw := json.RawMessage(`{
		"statusItems": [
			{"id": "vs-1", "title": "Identity Verification", "subtitle": "Document uploaded • 2 Oct 2026, 10:24 AM", "done": true},
			{"id": "vs-2", "title": "Academic Qualifications", "subtitle": "Not submitted", "done": false},
			{"id": "vs-3", "title": "Teaching Credentials", "subtitle": "Not submitted", "done": false},
			{"id": "vs-4", "title": "Review & Approval", "subtitle": "Pending submission", "done": false}
		]
	}`)
	got, err := teacherVerificationFromExport(raw)
	if err != nil {
		t.Fatalf("teacherVerificationFromExport: %v", err)
	}
	if len(got) != 1 {
		t.Fatalf("expected the one uploaded document, got %+v", got)
	}
	doc := got[0]
	if doc.kind != "government_id" || doc.fileName != "National_ID_Front_Back.pdf" {
		t.Fatalf("unexpected document %+v", doc)
	}
	if want := time.Date(2026, 10, 2, 10, 24, 0, 0, kampala); !doc.uploadedAt.Equal(want) {
		t.Fatalf("uploaded at %v, want %v", doc.uploadedAt, want)
	}

	// A step the sample marks done without an upload time can't be seeded truthfully.
	bad := json.RawMessage(`{"statusItems": [{"id": "vs-2", "title": "Academic Qualifications", "subtitle": "Done", "done": true}]}`)
	if _, err := teacherVerificationFromExport(bad); err == nil {
		t.Fatal("expected an error for a done step without an upload time")
	}
}

func TestPlaceholderDocumentIsAPDFThatSaysWhatItIs(t *testing.T) {
	pdf := string(placeholderDocument("Identity Verification"))
	if !strings.HasPrefix(pdf, "%PDF-1.4") || !strings.HasSuffix(strings.TrimSpace(pdf), "%%EOF") {
		t.Fatalf("not a PDF: %q", pdf[:20])
	}
	if !strings.Contains(pdf, "Not a real document") {
		t.Fatal("the placeholder must say it is not a real document")
	}
}
