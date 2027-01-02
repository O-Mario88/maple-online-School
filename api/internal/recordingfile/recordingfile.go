// Package recordingfile keeps the films of classes on Maple's own disk, whoever brings them: Teams after a class, or a
// teacher from their device. A film is named by 128 random bits, and its link is its key.
package recordingfile

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"regexp"
)

const (
	// Path is where a kept film is played from, before its name.
	Path = "/api/v1/live-sessions/recordings/"
	// MaxUpload caps one film a teacher sends: about two hours as a phone films it.
	MaxUpload = 4 << 30
)

// Refusals of a teacher's film, each of which the teacher can do something about.
var (
	ErrNotFilm  = errors.New("the file is not an MP4 or MOV film")
	ErrCodec    = errors.New("the film is in a format many devices cannot play")
	ErrNoLength = errors.New("the film does not say how long it runs")
	ErrTooLarge = errors.New("the film is too large")
)

var name = regexp.MustCompile(`^[0-9a-f]{32}\.mp4$`)

// IsName says whether s can be a kept film's name.
func IsName(s string) bool { return name.MatchString(s) }

// Film is one kept on Maple.
type Film struct {
	Name    string
	Seconds int32
	SHA256  string
}

// Write keeps what fill writes under a new name, and nothing when fill fails.
func Write(dir string, fill func(*os.File) error) (string, error) {
	if err := os.MkdirAll(dir, 0o750); err != nil {
		return "", fmt.Errorf("recordings folder: %w", err)
	}
	token := make([]byte, 16)
	if _, err := rand.Read(token); err != nil {
		return "", fmt.Errorf("recording name: %w", err)
	}
	part, err := os.CreateTemp(dir, "incoming-*")
	if err != nil {
		return "", fmt.Errorf("recording file: %w", err)
	}
	defer os.Remove(part.Name()) // gone once renamed; removes what's left after a failure
	err = fill(part)
	if closeErr := part.Close(); err == nil {
		err = closeErr
	}
	if err != nil {
		return "", err
	}
	kept := hex.EncodeToString(token) + ".mp4"
	if err := os.Rename(part.Name(), filepath.Join(dir, kept)); err != nil {
		return "", fmt.Errorf("keep recording: %w", err)
	}
	return kept, nil
}

// Keep stores a teacher's film once it has read, from the film itself, that it plays everywhere and how long it runs.
func Keep(dir string, src io.Reader, limit int64) (Film, error) {
	var film Film
	kept, err := Write(dir, func(f *os.File) error {
		sum := sha256.New()
		n, err := io.Copy(io.MultiWriter(f, sum), io.LimitReader(src, limit+1))
		if err != nil {
			return fmt.Errorf("receive the film: %w", err)
		}
		if n > limit {
			return ErrTooLarge
		}
		film.SHA256 = hex.EncodeToString(sum.Sum(nil))
		film.Seconds, err = length(f, n)
		return err
	})
	film.Name = kept
	return film, err
}

// Remove takes a film away that nothing came to use.
func Remove(dir, file string) {
	if IsName(file) {
		_ = os.Remove(filepath.Join(dir, file))
	}
}
