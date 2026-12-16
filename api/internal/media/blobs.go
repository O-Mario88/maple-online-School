// Package media stores the images people upload (profile photos, class and course pictures) and
// serves them by signed links that expire, so a learner's photo is never at a guessable address.
package media

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

// Blobs is where image bytes live: a folder here, object storage (S3, R2, GCS) once one is plugged
// in. Keys are opaque and made by this package.
type Blobs interface {
	Put(ctx context.Context, key string, data []byte) error
	Get(ctx context.Context, key string) ([]byte, error)
	// Delete removes a key's bytes; a key with nothing stored is already gone.
	Delete(ctx context.Context, key string) error
}

// ErrNoBlob is a key with nothing stored under it.
var ErrNoBlob = errors.New("no such blob")

// DiskBlobs keeps images in a folder (development, or a server with a persistent disk).
type DiskBlobs struct{ Dir string }

func (d DiskBlobs) path(key string) (string, error) {
	if key == "" || strings.Contains(key, "..") || filepath.IsAbs(key) {
		return "", fmt.Errorf("bad media key %q", key)
	}
	return filepath.Join(d.Dir, filepath.FromSlash(key)), nil
}

func (d DiskBlobs) Put(_ context.Context, key string, data []byte) error {
	p, err := d.path(key)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(p), 0o750); err != nil {
		return fmt.Errorf("media folder: %w", err)
	}
	if err := os.WriteFile(p, data, 0o640); err != nil {
		return fmt.Errorf("write media: %w", err)
	}
	return nil
}

func (d DiskBlobs) Get(_ context.Context, key string) ([]byte, error) {
	p, err := d.path(key)
	if err != nil {
		return nil, err
	}
	data, err := os.ReadFile(p) // #nosec G304 -- the key is made by this package and checked above
	if errors.Is(err, os.ErrNotExist) {
		return nil, ErrNoBlob
	}
	if err != nil {
		return nil, fmt.Errorf("read media: %w", err)
	}
	return data, nil
}

func (d DiskBlobs) Delete(_ context.Context, key string) error {
	p, err := d.path(key)
	if err != nil {
		return err
	}
	if err := os.Remove(p); err != nil && !errors.Is(err, os.ErrNotExist) {
		return fmt.Errorf("delete media: %w", err)
	}
	return nil
}
