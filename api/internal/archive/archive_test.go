package archive_test

import (
	"bytes"
	"errors"
	"os"
	"path/filepath"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/archive"
)

// The local archive keeps what it is given write-once: a name is written once, read-only, and never replaced; the
// same bytes again are accepted as already kept.
func TestTheLocalArchiveIsWriteOnce(t *testing.T) {
	dir := t.TempDir()
	store := archive.Local{Dir: dir}
	uri, err := store.Put(t.Context(), "FY2025-26/pack.zip", []byte("pack"))
	if err != nil || uri != "file://"+filepath.Join(dir, "FY2025-26", "pack.zip") {
		t.Fatalf("putting: %q %v", uri, err)
	}
	info, err := os.Stat(filepath.Join(dir, "FY2025-26", "pack.zip"))
	if err != nil || info.Mode().Perm()&0o222 != 0 {
		t.Errorf("the file can be written: %v %v", info.Mode(), err)
	}
	if again, err := store.Put(t.Context(), "FY2025-26/pack.zip", []byte("pack")); err != nil || again != uri {
		t.Errorf("the same bytes again: %q %v", again, err)
	}
	if _, err := store.Put(t.Context(), "FY2025-26/pack.zip", []byte("changed")); !errors.Is(err, archive.ErrKept) {
		t.Errorf("replacing: %v", err)
	}
	if got, _ := os.ReadFile(filepath.Join(dir, "FY2025-26", "pack.zip")); !bytes.Equal(got, []byte("pack")) {
		t.Errorf("the kept bytes changed: %q", got)
	}
	for _, bad := range []string{"../escape.zip", "/abs.zip", "", "a/../../b"} {
		if _, err := store.Put(t.Context(), bad, []byte("x")); err == nil {
			t.Errorf("%q was accepted", bad)
		}
	}
}

// What the archive keeps is read back by the URI it answered, and only from its own folder.
func TestTheLocalArchiveReadsBackOnlyWhatItKept(t *testing.T) {
	dir := t.TempDir()
	store := archive.Local{Dir: dir}
	uri, err := store.Put(t.Context(), "tax/2026-10/vat.pdf", []byte("%PDF-1.4 return"))
	if err != nil {
		t.Fatal(err)
	}
	if got, err := store.Get(t.Context(), uri); err != nil || !bytes.Equal(got, []byte("%PDF-1.4 return")) {
		t.Errorf("reading back: %q %v", got, err)
	}
	outside := filepath.Join(t.TempDir(), "secret.txt")
	_ = os.WriteFile(outside, []byte("no"), 0o600)
	for _, bad := range []string{"file://" + outside, "file://" + filepath.Join(dir, "..", "x"), "https://example.com/vat.pdf", "", "file://" + filepath.Join(dir, "missing.pdf")} {
		if _, err := store.Get(t.Context(), bad); err == nil {
			t.Errorf("%q was read", bad)
		}
	}
}
