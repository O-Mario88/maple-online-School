package msteams

import (
	"net/http"
	"testing"
	"time"
)

// A meeting held twice (two reports) adds up each person's time; people without an email are left out.
func TestAttendance(t *testing.T) {
	var tokens int
	var got map[string]any
	srv := fakeMicrosoft(t, &tokens, &got)
	mux := srv.Config.Handler.(*http.ServeMux)
	base := "/v1.0/users/live@maple.example/onlineMeetings/MSo1N2Y5/attendanceReports"
	mux.HandleFunc("GET "+base, func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte(`{"value":[{"id":"r1"},{"id":"r2"}]}`))
	})
	mux.HandleFunc("GET "+base+"/r1/attendanceRecords", func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte(`{"value":[{"emailAddress":"Amina@Maple.example","totalAttendanceInSeconds":1500,"role":"Attendee",
			"attendanceIntervals":[{"joinDateTime":"2026-12-21T08:12:00Z"},{"joinDateTime":"2026-12-21T08:04:30Z"}]},
			{"emailAddress":"","totalAttendanceInSeconds":900,"role":"Attendee"}]}`))
	})
	mux.HandleFunc("GET "+base+"/r2/attendanceRecords", func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte(`{"value":[{"emailAddress":"amina@maple.example","totalAttendanceInSeconds":600,"role":"Attendee"}]}`))
	})
	c := New(Config{TenantID: "tenant-1", ClientID: "app-1", ClientSecret: "shh", Organizer: "live@maple.example",
		LoginURL: srv.URL, GraphURL: srv.URL + "/v1.0"}, srv.Client())

	people, err := c.Attendance(t.Context(), "MSo1N2Y5")
	if err != nil {
		t.Fatalf("attendance: %v", err)
	}
	first := time.Date(2026, 12, 21, 8, 4, 30, 0, time.UTC)
	if len(people) != 1 || people[0].Email != "amina@maple.example" || people[0].Seconds != 2100 || !people[0].Joined.Equal(first) {
		t.Errorf("attendance: %+v", people)
	}
}

// Before the meeting ends Microsoft has no report yet: the answer is empty, not an error.
func TestAttendanceNotReady(t *testing.T) {
	var tokens int
	var got map[string]any
	srv := fakeMicrosoft(t, &tokens, &got)
	srv.Config.Handler.(*http.ServeMux).HandleFunc("GET /v1.0/users/live@maple.example/onlineMeetings/M2/attendanceReports",
		func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write([]byte(`{"value":[]}`)) })
	c := New(Config{TenantID: "tenant-1", ClientID: "app-1", ClientSecret: "shh", Organizer: "live@maple.example",
		LoginURL: srv.URL, GraphURL: srv.URL + "/v1.0"}, srv.Client())
	if people, err := c.Attendance(t.Context(), "M2"); err != nil || len(people) != 0 {
		t.Errorf("no report yet: %v %v", people, err)
	}
}
