// Package archive keeps Maple's sealed records write-once for the five years the Tax Procedures Code Act asks (the
// audit and tax spec, section 2.5): each audited year's pack and the auditor's signed report. Development and tests
// use a local folder; the production provider (an object store with a retention lock) is chosen at deployment.
package archive

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"os"
	"path"
	"path/filepath"
	"strings"
)

// ErrKept is a name already kept with other bytes: nothing kept is ever replaced.
var ErrKept = errors.New("archive: that name is already kept with other contents")

// Store keeps bytes under a name once and answers where they are.
type Store interface {
	Put(ctx context.Context, name string, data []byte) (string, error)
}

// Local keeps files read-only under Dir, each written once.
type Local struct{ Dir string }

const (
	readOnly   os.FileMode = 0o444
	folderMode os.FileMode = 0o755
)

func (l Local) Put(_ context.Context, name string, data []byte) (string, error) {
	clean := path.Clean(name)
	if name == "" || clean != name || path.IsAbs(clean) || clean == "." || strings.HasPrefix(clean, "../") || clean == ".." {
		return "", fmt.Errorf("archive: %q is not a plain relative name", name)
	}
	file := filepath.Join(l.Dir, filepath.FromSlash(clean))
	uri := "file://" + file
	if err := os.MkdirAll(filepath.Dir(file), folderMode); err != nil {
		return "", fmt.Errorf("archive: make the folder: %w", err)
	}
	// Write to a temporary file, then link it into place: a link never replaces a file, and a half-written one is
	// never kept.
	tmp, err := os.CreateTemp(filepath.Dir(file), ".put-*")
	if err != nil {
		return "", fmt.Errorf("archive: create %s: %w", name, err)
	}
	defer os.Remove(tmp.Name())
	if err := writeAll(tmp, data); err != nil {
		return "", fmt.Errorf("archive: write %s: %w", name, err)
	}
	err = os.Link(tmp.Name(), file)
	if errors.Is(err, os.ErrExist) {
		kept, readErr := os.ReadFile(file)
		if readErr != nil {
			return "", fmt.Errorf("archive: read what is kept: %w", readErr)
		}
		if !bytes.Equal(kept, data) {
			return "", ErrKept
		}
		return uri, nil
	}
	if err != nil {
		return "", fmt.Errorf("archive: keep %s: %w", name, err)
	}
	return uri, nil
}

// writeAll writes, syncs, makes read-only and closes f.
func writeAll(f *os.File, data []byte) error {
	_, err := f.Write(data)
	if err == nil {
		err = f.Sync()
	}
	if err == nil {
		err = f.Chmod(readOnly)
	}
	if closeErr := f.Close(); err == nil {
		err = closeErr
	}
	return err
}

// Reader reads back what a Store kept, by the URI it answered.
type Reader interface {
	Get(ctx context.Context, uri string) ([]byte, error)
}

// ErrNotKept is a URI the archive did not give: outside its folder, another scheme, or nothing kept there.
var ErrNotKept = errors.New("archive: nothing is kept under that URI")

// Get reads a file kept under Dir by its file:// URI; anything outside Dir is refused.
func (l Local) Get(_ context.Context, uri string) ([]byte, error) {
	file, ok := strings.CutPrefix(uri, "file://")
	if !ok || file == "" {
		return nil, ErrNotKept
	}
	root, err := filepath.Abs(l.Dir)
	if err != nil {
		return nil, fmt.Errorf("archive: %w", err)
	}
	abs, err := filepath.Abs(file)
	if err != nil {
		return nil, ErrNotKept
	}
	rel, err := filepath.Rel(root, abs)
	if err != nil || rel == "." || rel == ".." || strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
		return nil, ErrNotKept
	}
	data, err := os.ReadFile(abs)
	if errors.Is(err, os.ErrNotExist) {
		return nil, ErrNotKept
	}
	return data, err
}
