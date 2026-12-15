package designpages

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/go-chi/chi/v5"
)

type fakeStore struct{}

func (fakeStore) Pages(context.Context) (map[string]json.RawMessage, error) {
	return map[string]json.RawMessage{"learner": json.RawMessage(`{"libraryHub":{"hero":{"$asset":"src/mock/images/lib-hero2.jpg"}}}`)}, nil
}

func (fakeStore) Asset(_ context.Context, path string) (string, []byte, error) {
	if path == "src/mock/images/lib-hero2.jpg" {
		return "image/jpeg", []byte{0xff, 0xd8, 0xff}, nil
	}
	return "", nil, ErrNotFound
}

func serve(t *testing.T, url string) *httptest.ResponseRecorder {
	t.Helper()
	r := chi.NewRouter()
	NewHandler(fakeStore{}).Mount(r)
	w := httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest(http.MethodGet, url, nil))
	return w
}

func TestPagesAreServedAsOneObject(t *testing.T) {
	w := serve(t, pagesURL)
	if w.Code != http.StatusOK {
		t.Fatalf("status %d", w.Code)
	}
	var body map[string]map[string]any
	if err := json.Unmarshal(w.Body.Bytes(), &body); err != nil || body["learner"]["libraryHub"] == nil {
		t.Errorf("every page group under its key: %s %v", w.Body.String(), err)
	}
}

func TestImagesAreServedWithTheirType(t *testing.T) {
	w := serve(t, assetsURL+"src/mock/images/lib-hero2.jpg")
	if w.Code != http.StatusOK || w.Header().Get("Content-Type") != "image/jpeg" || w.Body.Len() != 3 {
		t.Errorf("image: %d %q %d bytes", w.Code, w.Header().Get("Content-Type"), w.Body.Len())
	}
	if serve(t, assetsURL+"src/mock/images/none.png").Code != http.StatusNotFound {
		t.Error("an image the database doesn't hold is not found")
	}
	if serve(t, assetsURL+"../../etc/passwd").Code != http.StatusNotFound {
		t.Error("a path that climbs out is refused")
	}
}
