package msteams

import (
	"bytes"
	"net/http"
	"testing"
	"time"
)

func TestRecordings(t *testing.T) {
	var tokens int
	var got map[string]any
	srv := fakeMicrosoft(t, &tokens, &got)
	mux := srv.Config.Handler.(*http.ServeMux)
	base := "/v1.0/users/live@maple.example/onlineMeetings/MSo1N2Y5/recordings"
	mux.HandleFunc("GET "+base, func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte(`{"value":[{"id":"rec1","createdDateTime":"2026-12-16T15:01:00Z","endDateTime":"2026-12-16T15:56:30Z"}]}`))
	})
	mux.HandleFunc("GET "+base+"/rec1/content", func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer tok" {
			http.Error(w, "", http.StatusUnauthorized)
			return
		}
		w.Header().Set("Content-Type", "video/mp4")
		_, _ = w.Write([]byte("fake mp4 bytes"))
	})
	c := New(Config{TenantID: "tenant-1", ClientID: "app-1", ClientSecret: "shh", Organizer: "live@maple.example",
		LoginURL: srv.URL, GraphURL: srv.URL + "/v1.0"}, srv.Client())

	recs, err := c.Recordings(t.Context(), "MSo1N2Y5")
	if err != nil || len(recs) != 1 || recs[0].ID != "rec1" || recs[0].Length() != 55*time.Minute+30*time.Second {
		t.Fatalf("recordings: %+v %v", recs, err)
	}
	var buf bytes.Buffer
	n, err := c.DownloadRecording(t.Context(), "MSo1N2Y5", "rec1", &buf, 1<<20)
	if err != nil || n != 14 || buf.String() != "fake mp4 bytes" {
		t.Fatalf("download: %d %q %v", n, buf.String(), err)
	}
	if _, err := c.DownloadRecording(t.Context(), "MSo1N2Y5", "rec1", &bytes.Buffer{}, 4); err == nil {
		t.Error("a recording bigger than the limit was kept")
	}
}

// Meetings Maple makes are recorded automatically.
func TestMeetingsRecordAutomatically(t *testing.T) {
	var tokens int
	var got map[string]any
	srv := fakeMicrosoft(t, &tokens, &got)
	c := New(Config{TenantID: "tenant-1", ClientID: "app-1", ClientSecret: "shh", Organizer: "live@maple.example",
		LoginURL: srv.URL, GraphURL: srv.URL + "/v1.0"}, srv.Client())
	if _, err := c.CreateMeeting(t.Context(), "x", time.Now(), time.Now().Add(time.Hour)); err != nil {
		t.Fatal(err)
	}
	if got["recordAutomatically"] != true {
		t.Errorf("meeting body: %v", got)
	}
}
