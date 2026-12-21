package cellmeter

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

func TestAMeterWritesOneRowAMinuteForItsCell(t *testing.T) {
	w := testkit.New(t)
	clock := time.Date(2001, 5, 4, 9, 30, 10, 0, time.UTC)
	m := New("za")
	m.now = func() time.Time { return clock }
	h := m.Count(http.HandlerFunc(func(rw http.ResponseWriter, r *http.Request) {
		clock = clock.Add(40 * time.Millisecond)
		if r.URL.Path == "/broken" {
			rw.WriteHeader(http.StatusBadGateway)
		}
	}))
	ask := func(path string) { h.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(http.MethodGet, path, nil)) }
	t.Cleanup(func() {
		if _, err := w.Pool.Exec(context.Background(), `DELETE FROM cell_readings WHERE at < '2002-01-01'`); err != nil {
			t.Error(err)
		}
	})
	read := func() (requests, ms, failed int64) {
		t.Helper()
		if err := w.Pool.QueryRow(t.Context(), `SELECT requests, total_ms, failed FROM cell_readings WHERE cell = 'za' AND at = '2001-05-04 09:30Z'`).Scan(&requests, &ms, &failed); err != nil {
			t.Fatal(err)
		}
		return
	}

	// A quiet minute still leaves a row: that is how the cell says it is there.
	if err := m.Write(t.Context(), w.Pool); err != nil {
		t.Fatal(err)
	}
	if n, ms, failed := read(); n != 0 || ms != 0 || failed != 0 {
		t.Fatalf("quiet minute: %d requests, %d ms, %d failed", n, ms, failed)
	}

	ask("/api/v1/anything/")
	ask("/broken")
	ask("/api/health/")
	if err := m.Write(t.Context(), w.Pool); err != nil {
		t.Fatal(err)
	}
	if n, ms, failed := read(); n != 2 || ms != 80 || failed != 1 {
		t.Fatalf("got %d requests, %d ms, %d failed; want 2, 80 and 1", n, ms, failed)
	}
}

func TestWhatCannotBeWrittenWaits(t *testing.T) {
	w := testkit.New(t)
	m := New("za")
	m.was = minute{3, 90, 1}
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	if err := m.Write(ctx, w.Pool); err == nil {
		t.Fatal("a write that couldn't be made was reported as made")
	}
	if m.was != (minute{3, 90, 1}) {
		t.Fatalf("lost the count: %+v", m.was)
	}
}
