package assignmentwork

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/site"
	"github.com/O-Mario88/maple-online-School/api/internal/solutiontext"
	"github.com/O-Mario88/maple-online-School/api/internal/workfiles"
)

const (
	kindFile  = "file"
	kindScan  = "scan"
	kindVoice = "voice"

	keySolution = "solution"
	keyScans    = "scans"
	keyUpload   = "upload-"

	docxType  = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
	scansName = "Scanned pages (workings).pdf"
)

// Upload is a page, file or recording the learner added.
type Upload struct {
	ID           int64     `json:"id"`
	Kind         string    `json:"kind"`
	Filename     string    `json:"filename"`
	ContentType  string    `json:"content_type"`
	SizeBytes    int64     `json:"size_bytes"`
	DurationSecs int       `json:"duration_secs"`
	CreatedAt    time.Time `json:"created_at"`
	Path         string    `json:"path"`
}

// File is one of the files that make up the work: the typed solution as a document, the scanned pages as one PDF,
// and each file and recording the learner added. Kind is text, image, audio or other.
type File struct {
	Key          string `json:"key"`
	Name         string `json:"name"`
	Kind         string `json:"kind"`
	ContentType  string `json:"content_type"`
	SizeBytes    int64  `json:"size_bytes"`
	Pages        int    `json:"pages"`
	DurationSecs int    `json:"duration_secs"`
	// AddedAt is when the learner added it; null for the document of the typed work, and the last page's for a scan.
	AddedAt *time.Time `json:"added_at"`
	Path    string     `json:"path"`
}

// content is a learner's work: as it stands now, or as it was handed in.
type content struct {
	Title, Solution, FinalAnswer, Code, CodeLanguage, Graph string

	thinking *Thinking
	uploads  []Upload
	figure   []byte // the assignment's picture, when the solution shows it
}

// current is the work as it stands now.
func (h *Handler) current(ctx context.Context, q db, b brief) (content, error) {
	rows, err := q.Query(ctx, `SELECT id, kind, filename, content_type, size_bytes, duration_secs, created_at FROM learner_assignment_uploads
		WHERE brief_id = $1 AND removed_at IS NULL ORDER BY id`, b.id)
	if err != nil {
		return content{}, fmt.Errorf("read the uploads: %w", err)
	}
	w := b.work
	return h.fill(ctx, q, content{Title: w.Title, Solution: w.Solution, FinalAnswer: w.FinalAnswer, Code: w.Code, CodeLanguage: w.CodeLanguage, Graph: b.graph, thinking: w.Thinking}, rows)
}

// past is the work as it was handed in.
func (h *Handler) past(ctx context.Context, q db, in handedIn, learnerID int64) (content, error) {
	rows, err := q.Query(ctx, `SELECT id, kind, filename, content_type, size_bytes, duration_secs, created_at FROM learner_assignment_uploads
		WHERE id = ANY($1) AND learner_user_id = $2 ORDER BY id`, in.UploadIDs, learnerID)
	if err != nil {
		return content{}, fmt.Errorf("read the uploads: %w", err)
	}
	return h.fill(ctx, q, content{Title: in.Title, Solution: in.Solution, FinalAnswer: in.FinalAnswer, Code: in.Code, CodeLanguage: in.CodeLanguage, Graph: in.Graph}, rows)
}

func (h *Handler) fill(ctx context.Context, q db, c content, rows pgx.Rows) (content, error) {
	var err error
	c.uploads, err = pgx.CollectRows(rows, func(row pgx.CollectableRow) (Upload, error) {
		var u Upload
		return u, row.Scan(&u.ID, &u.Kind, &u.Filename, &u.ContentType, &u.SizeBytes, &u.DurationSecs, &u.CreatedAt)
	})
	if err != nil {
		return c, fmt.Errorf("read the uploads: %w", err)
	}
	key, stored := strings.CutPrefix(c.Graph, site.AssetPrefix)
	if !stored || !showsFigure(c.Solution) {
		return c, nil
	}
	err = q.QueryRow(ctx, `SELECT bytes FROM site_assets WHERE key = $1 AND content_type IN ('image/png', 'image/jpeg')`, key).Scan(&c.figure)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return c, fmt.Errorf("read the figure: %w", err)
	}
	return c, nil
}

func showsFigure(solution string) bool {
	for _, b := range solutiontext.Parse(solution) {
		if b.Kind == solutiontext.Figure {
			return true
		}
	}
	return false
}

func (c content) of(kind string) []Upload {
	out := []Upload{}
	for _, u := range c.uploads {
		if u.Kind == kind {
			out = append(out, u)
		}
	}
	return out
}

func (c content) scans() []Upload    { return c.of(kindScan) }
func (c content) attached() []Upload { return c.of(kindFile) }

func (c content) voice() *Upload {
	if v := c.of(kindVoice); len(v) > 0 {
		return &v[len(v)-1]
	}
	return nil
}

func (c content) withPaths(base string) []Upload {
	out := make([]Upload, 0, len(c.uploads))
	for _, u := range c.uploads {
		u.Path = fmt.Sprintf("%suploads/%d/", base, u.ID)
		out = append(out, u)
	}
	return out
}

func (c content) document() ([]byte, error) {
	return solutionDocx(c.Title, c.Solution, c.FinalAnswer, c.Code, c.figure)
}

// files are what make up the work, each opened at base and its key.
func (c content) files(base string) ([]File, error) {
	out := []File{}
	if c.typed() || strings.TrimSpace(c.Code) != "" {
		doc, err := c.document()
		if err != nil {
			return nil, err
		}
		out = append(out, File{Key: keySolution, Name: workfiles.SafeName("Solution – "+c.Title) + ".docx", Kind: "text", ContentType: docxType, SizeBytes: int64(len(doc))})
	}
	if scans := c.scans(); len(scans) > 0 {
		f := File{Key: keyScans, Name: scansName, Kind: "image", ContentType: "application/pdf", Pages: len(scans)}
		for _, s := range scans {
			f.SizeBytes += s.SizeBytes
			f.AddedAt = &s.CreatedAt
		}
		out = append(out, f)
	}
	for _, u := range append(c.attached(), c.of(kindVoice)...) {
		out = append(out, File{Key: fmt.Sprintf("%s%d", keyUpload, u.ID), Name: u.Filename, Kind: looksLike(u.ContentType), ContentType: u.ContentType, SizeBytes: u.SizeBytes, DurationSecs: u.DurationSecs, AddedAt: &u.CreatedAt})
	}
	if base != "" {
		for i := range out {
			out[i].Path = base + out[i].Key + "/"
		}
	}
	return out, nil
}

// OfTypedWords reports whether the file is the document made of what the learner typed, and no file they sent.
func (f File) OfTypedWords() bool { return f.Key == keySolution }

// SubmittedFiles is a hand-in's files with where the teacher who set the work opens each.
func SubmittedFiles(submission int64, files []File) []File {
	return filesUnder(fmt.Sprintf("%s%d/files/", pathSubmissions, submission), files)
}

// ReturnedFiles are the files of a hand-in as it was when it was returned, each with the path its teacher opens it at.
func ReturnedFiles(submission, returned int64, files []File) []File {
	return filesUnder(fmt.Sprintf("%s%d/returns/%d/files/", pathSubmissions, submission, returned), files)
}

func filesUnder(path string, files []File) []File {
	out := make([]File, 0, len(files))
	for _, f := range files {
		f.Path = path + f.Key
		out = append(out, f)
	}
	return out
}

func looksLike(contentType string) string {
	switch {
	case strings.HasPrefix(contentType, "image/"):
		return "image"
	case strings.HasPrefix(contentType, "audio/"):
		return "audio"
	case strings.HasPrefix(contentType, "text/"), strings.Contains(contentType, "word"), contentType == "application/pdf":
		return "text"
	}
	return "other"
}
