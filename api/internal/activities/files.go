package activities

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/workfiles"
)

// The files a learner puts with a box of the activity page: a photographed page of their notebook, or a document.
// They change with the draft and go in with it: a file that was handed in stays with that hand-in whatever the learner
// does later, and the teacher who assesses the work reads only what was handed in.

const (
	placeInformation = "information"
	placeTask        = "task"
	placeSecond      = "part2"

	maxFile          = 15 << 20
	fileFormOverhead = 64 << 10
	maxFilesInBox    = 6
	maxFilesInWork   = 20
)

// WorkFile is a file with a box of the work. Place is the box: information, task:1 (the first task) or part2:1 (the
// second part's first question).
type WorkFile struct {
	ID          int64     `json:"id"`
	Place       string    `json:"place"`
	Name        string    `json:"name"`
	ContentType string    `json:"content_type"`
	SizeBytes   int32     `json:"size_bytes"`
	AddedAt     time.Time `json:"added_at"`
	// Path is where the person reading this opens the file. It answers nobody else.
	Path string `json:"path"`
}

var (
	errFileTooLarge = turnedDown{http.StatusRequestEntityTooLarge, "too_large", "Files can be up to 15 MB."}
	errFileKind     = turnedDown{http.StatusUnsupportedMediaType, "unsupported", "Attach a JPEG or PNG photo, a PDF, a Word, Excel or PowerPoint document, or a text file."}
)

// attachment is a file as it will be kept.
type attachment struct {
	place, name, contentType string
	data                     []byte
}

// readAttachment reads an upload and puts it in the form it is kept in: a photograph is redrawn, so nothing its
// camera wrote into it is kept.
func readAttachment(w http.ResponseWriter, r *http.Request) (attachment, error) {
	var in attachment
	r.Body = http.MaxBytesReader(w, r.Body, maxFile+fileFormOverhead)
	if err := r.ParseMultipartForm(maxFile); err != nil {
		var big *http.MaxBytesError
		if errors.As(err, &big) {
			return in, errFileTooLarge
		}
		return in, bad("Send the file as a form.")
	}
	defer func() { _ = r.MultipartForm.RemoveAll() }()
	f, head, err := r.FormFile("file")
	if err != nil {
		return in, bad("Choose a file to attach.")
	}
	defer func() { _ = f.Close() }()
	if in.data, err = io.ReadAll(io.LimitReader(f, maxFile+1)); err != nil {
		return in, fmt.Errorf("read the file: %w", err)
	}
	switch {
	case len(in.data) == 0:
		return in, bad("That file is empty.")
	case len(in.data) > maxFile:
		return in, errFileTooLarge
	}
	in.place, in.name = r.FormValue("place"), workfiles.SafeName(head.Filename)
	in.contentType = workfiles.TypeOf(in.data, in.name)
	switch {
	case in.contentType == "" || in.contentType == "image/webp" || strings.HasPrefix(in.contentType, "audio/"):
		return in, errFileKind
	case strings.HasPrefix(in.contentType, "image/"):
		page, err := workfiles.ScanPage(in.data)
		if errors.Is(err, workfiles.ErrNotAPicture) {
			return in, errFileKind
		}
		if err != nil {
			return in, fmt.Errorf("prepare the photograph: %w", err)
		}
		in.data, in.contentType = page, "image/jpeg"
	}
	return in, nil
}

// boxOf reads a place: which kind of box it is, and its number for a task or a question (0 for the information box).
func boxOf(place string) (box string, number int, ok bool) {
	if place == placeInformation {
		return place, 0, true
	}
	box, digits, _ := strings.Cut(place, ":")
	number, err := strconv.Atoi(digits)
	return box, number, err == nil && number >= 1 && (box == placeTask || box == placeSecond) && digits == strconv.Itoa(number)
}

// fileBox says whether the learner may change the files of a box now: the box is one the activity has, the part it
// belongs to is still being written, and the teacher allows files at its step.
func fileBox(ctx context.Context, q *dbgen.Queries, a Activity, work dbgen.ActivityAttempt, place string) error {
	box, number, ok := boxOf(place)
	if a.Kind != KindIntegration || !ok {
		return bad("Attach a file to a box of the activity's page.")
	}
	step, boxes := "solve", len(a.Tasks)
	switch box {
	case placeInformation:
		step = "understand"
	case placeSecond:
		if err := secondPartOpen(a, work); err != nil {
			return err
		}
		boxes = 1
		if a.SecondPart.Detail != nil {
			boxes = len(a.SecondPart.Detail.Questions)
		}
	}
	if number > boxes {
		return bad("Attach a file to a box of the activity's page.")
	}
	if box != placeSecond {
		if err := editable(work); err != nil {
			return err
		}
	}
	g, err := loadGuidance(ctx, q, work.GuidanceID)
	if err != nil {
		return err
	}
	if g != nil && !slices.ContainsFunc(g.Steps, func(s GuidanceStep) bool { return s.Key == step && s.Photos }) {
		return bad("Your teacher asked for this step in writing, without files.")
	}
	return nil
}

// attach keeps a file with a box of the learner's work. The written work's revision stays as it is: a file never
// replaces what another device saved.
func (s *store) attach(ctx context.Context, p Place, id int64, in attachment) (WorkFile, error) {
	out := WorkFile{Place: in.place, Name: in.name, ContentType: in.contentType, SizeBytes: int32(len(in.data))} // #nosec G115 -- at most maxFile
	_, err := s.change(ctx, p, id, func(q *dbgen.Queries, a Activity, work dbgen.ActivityAttempt) error {
		if err := fileBox(ctx, q, a, work, in.place); err != nil {
			return err
		}
		same, err := q.SameActivityFile(ctx, dbgen.SameActivityFileParams{AttemptID: work.ID, Place: in.place, Name: in.name, Bytes: in.data})
		if err == nil {
			out.ID, out.AddedAt = same.ID, same.AddedAt.Time
			return nil
		}
		if !errors.Is(err, pgx.ErrNoRows) {
			return fmt.Errorf("look for the same file: %w", err)
		}
		have, err := q.CountActivityFiles(ctx, dbgen.CountActivityFilesParams{AttemptID: work.ID, Place: in.place})
		if err != nil {
			return fmt.Errorf("count the files: %w", err)
		}
		if have.Here >= maxFilesInBox || have.Files >= maxFilesInWork {
			return turnedDown{http.StatusConflict, "too_many", fmt.Sprintf("You can attach %d files here and %d in all. Remove one first.", maxFilesInBox, maxFilesInWork)}
		}
		kept, err := q.AddActivityFile(ctx, dbgen.AddActivityFileParams{AttemptID: work.ID, Place: in.place, Name: in.name, ContentType: in.contentType, Bytes: in.data})
		if err != nil {
			return fmt.Errorf("keep the file: %w", err)
		}
		out.ID, out.AddedAt = kept.ID, kept.AddedAt.Time
		return nil
	})
	out.Path = p.filePath(id, out.ID)
	return out, err
}

// detach takes a file out of the work. One that was handed in stays with that hand-in; any other is deleted.
func (s *store) detach(ctx context.Context, p Place, id, file int64) error {
	_, err := s.change(ctx, p, id, func(q *dbgen.Queries, a Activity, work dbgen.ActivityAttempt) error {
		place, err := q.ActivityFilePlace(ctx, dbgen.ActivityFilePlaceParams{ID: file, AttemptID: work.ID})
		if errors.Is(err, pgx.ErrNoRows) {
			return errNotFound
		}
		if err != nil {
			return fmt.Errorf("find the file: %w", err)
		}
		if err := removable(a, work, place); err != nil {
			return err
		}
		deleted, err := q.DeleteActivityFile(ctx, file)
		if err != nil {
			return fmt.Errorf("delete the file: %w", err)
		}
		if deleted > 0 {
			return nil
		}
		if err := q.TakeOutActivityFile(ctx, file); err != nil {
			return fmt.Errorf("take the file out: %w", err)
		}
		return nil
	})
	return err
}

func removable(a Activity, work dbgen.ActivityAttempt, place string) error {
	if box, _, _ := boxOf(place); box == placeSecond {
		return secondPartOpen(a, work)
	}
	return editable(work)
}

func (p Place) filePath(activity, file int64) string {
	return fmt.Sprintf("%sactivities/%d/attempt/files/%d/", p.Address, activity, file)
}

// addressed is files with the path their reader opens each at.
func addressed(files []WorkFile, path func(file int64) string) []WorkFile {
	out := make([]WorkFile, 0, len(files))
	for _, f := range files {
		f.Path = path(f.ID)
		out = append(out, f)
	}
	return out
}

// openedAt is the work with every file's path for the person reading it.
func (a Attempt) openedAt(path func(file int64) string) Attempt {
	a.Files = addressed(a.Files, path)
	handedIn := make([]Submission, 0, len(a.HandedIn))
	for _, s := range a.HandedIn {
		s.Files = addressed(s.Files, path)
		handedIn = append(handedIn, s)
	}
	a.HandedIn = handedIn
	return a
}

// asMarked is the work's files as its teacher reads them: those of the latest hand-in, and the second part's once it
// is handed in. What the learner is still changing is theirs.
func (a Attempt) asMarked() []WorkFile {
	out := []WorkFile{}
	if n := len(a.HandedIn); n > 0 {
		out = append(out, a.HandedIn[n-1].Files...)
	}
	if a.SecondHandedInAt == nil {
		return out
	}
	for _, f := range a.Files {
		if box, _, _ := boxOf(f.Place); box == placeSecond {
			out = append(out, f)
		}
	}
	return out
}

func loadFiles(ctx context.Context, q *dbgen.Queries, attempt int64) ([]WorkFile, error) {
	rows, err := q.ActivityFiles(ctx, attempt)
	if err != nil {
		return nil, fmt.Errorf("the work's files: %w", err)
	}
	out := make([]WorkFile, 0, len(rows))
	for _, r := range rows {
		out = append(out, WorkFile{ID: r.ID, Place: r.Place, Name: r.Name, ContentType: r.ContentType, SizeBytes: r.SizeBytes, AddedAt: r.AddedAt.Time})
	}
	return out, nil
}

// handedInFiles is the files of each hand-in, by the hand-in's number.
func handedInFiles(ctx context.Context, q *dbgen.Queries, attempt int64) (map[int32][]WorkFile, error) {
	rows, err := q.HandedInFiles(ctx, attempt)
	if err != nil {
		return nil, fmt.Errorf("the handed-in files: %w", err)
	}
	out := map[int32][]WorkFile{}
	for _, r := range rows {
		out[r.Number] = append(out[r.Number], WorkFile{ID: r.ID, Place: r.Place, Name: r.Name, ContentType: r.ContentType, SizeBytes: r.SizeBytes, AddedAt: r.AddedAt.Time})
	}
	return out, nil
}

func (s *Service) mountLearnerFiles(r chi.Router, base string, resolve Resolve) {
	r.Post(base+"attempt/files/", func(w http.ResponseWriter, r *http.Request) {
		s.learnerDoes(http.StatusCreated, resolve, func(r *http.Request, p Place, id int64) (any, error) {
			in, err := readAttachment(w, r)
			if err != nil {
				return nil, err
			}
			return s.store.attach(r.Context(), p, id, in)
		})(w, r)
	})
	r.Delete(base+"attempt/files/{file}/", s.learner(resolve, func(r *http.Request, p Place, id int64) (any, error) {
		file, ok := pathID(r, "file")
		if !ok {
			return nil, errNotFound
		}
		return map[string]int64{"removed": file}, s.store.detach(r.Context(), p, id, file)
	}))
	r.Get(base+"attempt/files/{file}/", func(w http.ResponseWriter, r *http.Request) {
		id, ok := pathID(r, "activity")
		file, known := pathID(r, "file")
		if !ok || !known {
			notFound(w)
			return
		}
		p, ok := resolve(w, r)
		if !ok {
			return
		}
		q := dbgen.New(s.store.pool)
		err := mayOpen(r.Context(), q, p, id, workKinds...)
		var f dbgen.LearnerActivityFileRow
		if err == nil {
			f, err = q.LearnerActivityFile(r.Context(), dbgen.LearnerActivityFileParams{ID: file, ActivityID: id, LearnerID: p.Learner})
		}
		serveFile(w, f.Name, f.ContentType, f.Bytes, err)
	})
}

// staffFile opens a handed-in file for a teacher who may assess the work.
func (s *Service) staffFile(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r, "id")
	file, known := pathID(r, "file")
	if !ok || !known {
		notFound(w)
		return
	}
	f, err := s.store.handedInFile(r.Context(), identity.UserFrom(r.Context()).ID, id, file)
	serveFile(w, f.Name, f.ContentType, f.Bytes, err)
}

func (s *store) handedInFile(ctx context.Context, assessor, attempt, file int64) (dbgen.HandedInActivityFileRow, error) {
	var none dbgen.HandedInActivityFileRow
	q := dbgen.New(s.pool)
	schools, leads, err := teachesAndLeads(ctx, q, assessor)
	if err != nil {
		return none, err
	}
	if _, err := q.AssessableAttempt(ctx, dbgen.AssessableAttemptParams{ID: attempt, Schools: schools, Leads: leads, Assessor: assessor}); err != nil {
		return none, fmt.Errorf("the file's work: %w", err)
	}
	f, err := q.HandedInActivityFile(ctx, dbgen.HandedInActivityFileParams{ID: file, AttemptID: attempt})
	if err != nil {
		return none, fmt.Errorf("the handed-in file: %w", err)
	}
	return f, nil
}

func serveFile(w http.ResponseWriter, name, contentType string, data []byte, err error) {
	switch {
	case errors.Is(err, pgx.ErrNoRows), errors.Is(err, errNotFound):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That file isn't here, or isn't yours to open.")
	case err != nil:
		write(w, http.StatusOK, nil, err)
	default:
		workfiles.Serve(w, name, contentType, data)
	}
}
