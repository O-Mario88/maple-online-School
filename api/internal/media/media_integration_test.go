package media

import (
	"bytes"
	"context"
	"image"
	"image/color"
	"image/png"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

func newWorld(t *testing.T) *testkit.World {
	w := testkit.New(t)
	r := chi.NewRouter()
	NewHandler(NewPostgresStore(w.Pool), DiskBlobs{Dir: t.TempDir()}, NewSigner([]byte("media-test-key-media-test-key-1234"), time.Hour), w.Auth.RequireUser).Mount(r)
	w.Router = r
	// Runs before testkit removes the people (cleanups run last-first).
	t.Cleanup(func() {
		ctx := context.Background()
		_, _ = w.Pool.Exec(ctx, `DELETE FROM profile_photos WHERE user_id IN (SELECT id FROM accounts_user WHERE email LIKE '%@testkit.test')`)
		_, _ = w.Pool.Exec(ctx, `DELETE FROM media_files WHERE owner_id IN (SELECT id FROM accounts_user WHERE email LIKE '%@testkit.test')`)
	})
	return w
}

func pngBytes(t *testing.T) []byte {
	img := image.NewRGBA(image.Rect(0, 0, 2, 2))
	img.Set(0, 0, color.RGBA{R: 45, G: 74, B: 110, A: 255})
	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

func upload(w *testkit.World, user int64, body []byte, contentType string) (int, string) {
	req := httptest.NewRequest(http.MethodPost, "/api/v1/media/", bytes.NewReader(body))
	req.Header.Set("Content-Type", contentType)
	return w.Raw(user, req)
}

func field(body, name string) string {
	i := strings.Index(body, `"`+name+`":"`)
	if i < 0 {
		return ""
	}
	rest := body[i+len(name)+4:]
	return rest[:strings.Index(rest, `"`)]
}

func TestAnUploadedImageIsServedOnlyByItsSignedLink(t *testing.T) {
	w := newWorld(t)
	owner := w.Person("teacher", "", 0)
	img := pngBytes(t)

	code, body := upload(w, owner, img, "image/png")
	if code != http.StatusCreated || field(body, "content_type") != "image/png" {
		t.Fatalf("upload: %d %s", code, body)
	}
	// JSON writes "&" as the six characters &.
	link := strings.ReplaceAll(field(body, "url"), "\\"+"u0026", "&")
	if !strings.Contains(link, "sig=") {
		t.Fatalf("the link is signed: %s", link)
	}
	rec := httptest.NewRecorder()
	w.Router.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, link, nil))
	if rec.Code != http.StatusOK || !bytes.Equal(rec.Body.Bytes(), img) || rec.Header().Get("Content-Type") != "image/png" || !strings.Contains(rec.Header().Get("Cache-Control"), "private") {
		t.Errorf("the signed link serves the image privately: %d %q %q", rec.Code, rec.Header().Get("Content-Type"), rec.Header().Get("Cache-Control"))
	}
	if code, _ := w.Raw(0, httptest.NewRequest(http.MethodGet, "/api/v1/media/"+field(body, "id")+"/", nil)); code != http.StatusForbidden {
		t.Errorf("without its signature the image isn't served: %d", code)
	}
	// The last character is always changed to another: a signature may itself end in any one of them.
	last := "0"
	if strings.HasSuffix(link, last) {
		last = "1"
	}
	if code, _ := w.Raw(0, httptest.NewRequest(http.MethodGet, link[:len(link)-1]+last, nil)); code != http.StatusForbidden {
		t.Errorf("an altered signature isn't served: %d", code)
	}
}

func TestOnlyImagesAreAccepted(t *testing.T) {
	w := newWorld(t)
	owner := w.Person("teacher", "", 0)
	if code, _ := upload(w, owner, []byte("not an image at all"), "image/png"); code != http.StatusUnsupportedMediaType {
		t.Errorf("text named an image is refused: %d", code)
	}
	big := append(pngBytes(t), make([]byte, maxBytes)...)
	if code, _ := upload(w, owner, big, "image/png"); code != http.StatusRequestEntityTooLarge {
		t.Errorf("over 5 MB is refused: %d", code)
	}
	if code, _ := upload(w, 0, pngBytes(t), "image/png"); code != http.StatusUnauthorized {
		t.Errorf("signing in comes first: %d", code)
	}
	var form bytes.Buffer
	mw := multipart.NewWriter(&form)
	part, _ := mw.CreateFormFile("file", "face.png")
	_, _ = part.Write(pngBytes(t))
	_ = mw.Close()
	if code, body := upload(w, owner, form.Bytes(), mw.FormDataContentType()); code != http.StatusCreated {
		t.Errorf("a phone's form upload works too: %d %s", code, body)
	}
}

func TestAProfilePhotoIsYourOwnImage(t *testing.T) {
	w := newWorld(t)
	owner := w.Person("teacher", "", 0)
	other := w.Person("student", "", 0)
	_, body := upload(w, owner, pngBytes(t), "image/png")
	id := field(body, "id")
	if code, _ := w.Call(other, http.MethodPut, "/api/v1/media/profile-photo/", map[string]any{"media": id}); code != http.StatusForbidden {
		t.Errorf("someone else's image can't be your photo: %d", code)
	}
	code, res := w.Call(owner, http.MethodPut, "/api/v1/media/profile-photo/", map[string]any{"media": id})
	if code != http.StatusOK || !strings.Contains(res["url"].(string), "sig=") {
		t.Errorf("set your own photo: %d %v", code, res)
	}
}

func uploadAs(w *testkit.World, user int64, kind string, body []byte) (int, string) {
	req := httptest.NewRequest(http.MethodPost, "/api/v1/media/?kind="+kind, bytes.NewReader(body))
	req.Header.Set("Content-Type", "application/octet-stream")
	return w.Raw(user, req)
}

func TestVoiceNotesAndPDFsAreAcceptedOnlyWhenAskedFor(t *testing.T) {
	w := newWorld(t)
	owner := w.Person("teacher", "", 0)
	// The start of an iPhone voice note (AAC in MP4) and of a browser recording (WebM).
	m4a := append([]byte{0, 0, 0, 28}, []byte("ftypM4A \x00\x00\x00\x00M4A isommp42")...)
	webm := append([]byte{0x1A, 0x45, 0xDF, 0xA3}, make([]byte, 60)...)
	pdf := []byte("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n")
	if code, body := uploadAs(w, owner, "voice", m4a); code != http.StatusCreated || field(body, "content_type") != "audio/mp4" {
		t.Errorf("an iPhone voice note is audio: %d %s", code, body)
	}
	if code, body := uploadAs(w, owner, "voice", webm); code != http.StatusCreated || field(body, "content_type") != "audio/webm" {
		t.Errorf("a browser's voice note is audio: %d %s", code, body)
	}
	if code, _ := uploadAs(w, owner, "voice", pdf); code != http.StatusUnsupportedMediaType {
		t.Errorf("a PDF isn't a voice note: %d", code)
	}
	code, body := uploadAs(w, owner, "document", pdf)
	if code != http.StatusCreated || field(body, "content_type") != "application/pdf" {
		t.Fatalf("a PDF goes up as a document: %d %s", code, body)
	}
	if code, _ := upload(w, owner, pdf, "application/pdf"); code != http.StatusUnsupportedMediaType {
		t.Errorf("a plain upload still takes images only: %d", code)
	}
	if code, _ := w.Call(owner, http.MethodPut, "/api/v1/media/profile-photo/", map[string]any{"media": field(body, "id")}); code != http.StatusBadRequest {
		t.Errorf("a PDF can't be your photo: %d", code)
	}
}

// A school shares a prospectus or a bundle of guides: a PDF or a ZIP, up to 25 MB, and only when asked for.
func TestAResourceIsAPDFOrAZipLargerThanAPicture(t *testing.T) {
	w := newWorld(t)
	owner := w.Person("teacher", "", 0)
	zip := append([]byte("PK\x03\x04"), make([]byte, 6<<20)...)
	pdf := append([]byte("%PDF-1.4\n"), make([]byte, 6<<20)...)
	for want, file := range map[string][]byte{"application/zip": zip, "application/pdf": pdf} {
		if code, body := uploadAs(w, owner, "resource", file); code != http.StatusCreated || field(body, "content_type") != want {
			t.Errorf("a 6 MB resource (%s): %d %s", want, code, body)
		}
	}
	if code, _ := uploadAs(w, owner, "resource", pngBytes(t)); code != http.StatusUnsupportedMediaType {
		t.Errorf("a picture isn't a resource: %d", code)
	}
	if code, _ := uploadAs(w, owner, "document", zip); code != http.StatusRequestEntityTooLarge {
		t.Errorf("a document keeps its own limit: %d", code)
	}
	if code, body := uploadAs(w, owner, "resource", append(pdf, make([]byte, 20<<20)...)); code != http.StatusRequestEntityTooLarge || !strings.Contains(body, "25 MB") {
		t.Errorf("over 25 MB is refused, saying the limit: %d %s", code, body)
	}
}

// iPhones ask for a recording a piece at a time and won't play one that comes back whole.
func TestARecordingIsServedInPieces(t *testing.T) {
	w := newWorld(t)
	owner := w.Person("teacher", "", 0)
	code, body := upload(w, owner, pngBytes(t), "image/png")
	if code != http.StatusCreated {
		t.Fatalf("upload = %d %s", code, body)
	}
	req := httptest.NewRequest(http.MethodGet, strings.ReplaceAll(field(body, "url"), `\u0026`, "&"), nil)
	req.Header.Set("Range", "bytes=0-3")
	rec := httptest.NewRecorder()
	w.Router.ServeHTTP(rec, req)
	if rec.Code != http.StatusPartialContent || rec.Body.Len() != 4 || !strings.HasPrefix(rec.Header().Get("Content-Range"), "bytes 0-3/") {
		t.Errorf("a piece = %d %q, %d bytes", rec.Code, rec.Header().Get("Content-Range"), rec.Body.Len())
	}
}
