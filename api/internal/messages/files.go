package messages

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"unicode/utf8"

	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const maxFileName = 200

// ErrBadFile is a file that can't go with a message: not the writer's own upload, not a PDF or a picture, or unnamed.
var ErrBadFile = errors.New("file can't be sent")

// SentFile is an upload (POST /api/v1/media/?kind=document) to send with a message, under the name its writer gave it.
type SentFile struct {
	Media string
	Name  string
}

// File is a file sent with a message, for the people in the conversation. URL stops working after a while.
type File struct {
	Name      string `json:"name"`
	SizeBytes int    `json:"size_bytes"`
	URL       string `json:"url"`
}

// FileLinks signs links to stored files.
type FileLinks interface {
	File(id string) string
}

func (s *PostgresStore) fileOf(id, name string, size int32) *File {
	if id == "" || s.files == nil {
		return nil
	}
	return &File{Name: name, SizeBytes: int(size), URL: s.files.File(id)}
}

// attach keeps the file with its message. The query takes only the writer's own PDF or picture.
func attach(ctx context.Context, q *dbgen.Queries, message int64, f *SentFile) error {
	if f == nil {
		return nil
	}
	name := strings.TrimSpace(f.Name)
	var id pgtype.UUID
	if err := id.Scan(f.Media); err != nil || name == "" || utf8.RuneCountInString(name) > maxFileName {
		return ErrBadFile
	}
	n, err := q.AddMessageFile(ctx, dbgen.AddMessageFileParams{MessageID: message, MediaID: id, Name: name})
	if err != nil {
		return fmt.Errorf("add the message's file: %w", err)
	}
	if n == 0 {
		return ErrBadFile
	}
	return nil
}
