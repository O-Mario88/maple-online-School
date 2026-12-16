package onboarding

// The Classes tab of step three: a CSV or Excel file of the school's classes, one a row, with its level and (when
// it isn't the person importing) the class teacher's email. Maple creates every class it can and says why it left
// out each of the others, so the school fixes those rows and uploads them again.

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"regexp"
	"strings"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
	"github.com/O-Mario88/maple-online-School/api/internal/rosterimport"
)

const (
	// maxClassFile is the largest classes file the step takes, as the page says.
	maxClassFile = 10 << 20
	maxClasses   = 500
	maxTitle     = 200
	formOverhead = 1 << 20
)

// ClassesTemplate is the headings the Classes template carries.
var ClassesTemplate = []string{"Class Name", "Level", "Class Teacher Email"}

// classColumns are the headings each field is read from, as schools write them.
var classColumns = map[string][]string{
	"name":    {"class name", "class", "name", "title"},
	"level":   {"level", "class level", "grade"},
	"teacher": {"class teacher email", "teacher email", "class teacher", "teacher", "email"},
}

// levelWords turns "Primary 5", "P.5" or "Senior 1" into the level's name, P5 or S1.
var levelWords = regexp.MustCompile(`^(primary|senior|p|s)\s*\.?\s*([1-7])$`)

// Skipped is a row Maple left out, numbered as the file's lines are (the headings are line 1).
type Skipped struct {
	Row     int    `json:"row"`
	Problem string `json:"problem"`
}

// ClassesResult is what the classes import did.
type ClassesResult struct {
	Created int       `json:"created"`
	Skipped []Skipped `json:"skipped"`
	Detail  string    `json:"detail"`
}

func (h *Handler) importClasses(w http.ResponseWriter, r *http.Request) {
	name, data, err := readClassFile(w, r)
	if err != nil {
		answer(w, "classes file", err)
		return
	}
	sheet, err := rosterimport.ReadSheet(name, data)
	var unreadable rosterimport.ErrUnreadable
	if errors.As(err, &unreadable) {
		answer(w, "classes file", invalid(unreadable.Why))
		return
	}
	if err != nil {
		answer(w, "classes file", err)
		return
	}
	ctx, user := r.Context(), identity.UserFrom(r.Context())
	var out ClassesResult
	err = pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		school, err := leading(ctx, tx, r)
		if err != nil {
			return err
		}
		out, err = createClasses(ctx, tx, school, user.ID, sheet)
		return err
	})
	if err != nil {
		answer(w, "classes", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func readClassFile(w http.ResponseWriter, r *http.Request) (string, []byte, error) {
	r.Body = http.MaxBytesReader(w, r.Body, maxClassFile+formOverhead)
	if err := r.ParseMultipartForm(formOverhead); err != nil {
		return "", nil, invalid("Upload a CSV or Excel file of up to 10 MB.")
	}
	f, hdr, err := r.FormFile("file")
	if err != nil {
		return "", nil, invalid("Choose the file to upload.")
	}
	defer f.Close()
	data, err := io.ReadAll(io.LimitReader(f, maxClassFile+1))
	if err != nil {
		return "", nil, invalid("The file couldn't be read; try again.")
	}
	if len(data) > maxClassFile {
		return "", nil, invalid("Upload a CSV or Excel file of up to 10 MB.")
	}
	return hdr.Filename, data, nil
}

// columnsOf finds each field's column; -1 for a column the file doesn't have.
func columnsOf(headings []string) map[string]int {
	at := map[string]int{"name": -1, "level": -1, "teacher": -1}
	for field, names := range classColumns {
		for i, h := range headings {
			if at[field] < 0 && containsFold(names, strings.TrimSpace(h)) {
				at[field] = i
			}
		}
	}
	return at
}

func containsFold(list []string, s string) bool {
	for _, x := range list {
		if strings.EqualFold(x, s) {
			return true
		}
	}
	return false
}

type level struct {
	id      int64
	offered bool
}

// school's classes: what the import checks each row against.
type classBook struct {
	levels   map[string]level
	staff    map[string]int64
	existing map[string]bool
}

func loadClassBook(ctx context.Context, tx pgx.Tx, school int64) (classBook, error) {
	b := classBook{levels: map[string]level{}, staff: map[string]int64{}, existing: map[string]bool{}}
	rows, err := tx.Query(ctx, `SELECT id, name, offered FROM curriculum_classlevel`)
	if err != nil {
		return b, fmt.Errorf("class levels: %w", err)
	}
	var id int64
	var name string
	var offered bool
	if _, err := pgx.ForEachRow(rows, []any{&id, &name, &offered}, func() error {
		b.levels[strings.ToLower(name)] = level{id: id, offered: offered}
		return nil
	}); err != nil {
		return b, fmt.Errorf("class levels: %w", err)
	}
	rows, err = tx.Query(ctx, `SELECT DISTINCT lower(u.email), u.id FROM institutions_institutionmembership m
		JOIN accounts_user u ON u.id = m.user_id WHERE m.institution_id = $1 AND m.status = 'active' AND m.role = ANY($2)`,
		school, roles.Staff)
	if err != nil {
		return b, fmt.Errorf("the school's staff: %w", err)
	}
	if _, err := pgx.ForEachRow(rows, []any{&name, &id}, func() error {
		b.staff[name] = id
		return nil
	}); err != nil {
		return b, fmt.Errorf("the school's staff: %w", err)
	}
	rows, err = tx.Query(ctx, `SELECT lower(title) FROM classes_class WHERE institution_id = $1`, school)
	if err != nil {
		return b, fmt.Errorf("the school's classes: %w", err)
	}
	if _, err := pgx.ForEachRow(rows, []any{&name}, func() error {
		b.existing[name] = true
		return nil
	}); err != nil {
		return b, fmt.Errorf("the school's classes: %w", err)
	}
	return b, nil
}

// levelOfRow reads a row's level as Maple names it.
func (b classBook) levelOfRow(s string) (level, string) {
	key := strings.ToLower(strings.TrimSpace(s))
	if m := levelWords.FindStringSubmatch(key); m != nil {
		key = m[1][:1] + m[2]
	}
	l, ok := b.levels[key]
	switch {
	case !ok:
		return l, "Write the level as one of P4 to P7 or S1 to S6"
	case !l.offered:
		return l, fmt.Sprintf("Maple teaches P4 to S6, so it can't take a %s class", strings.TrimSpace(s))
	}
	return l, ""
}

// createClasses creates each class the file describes that Maple can, and says why it left out the rest.
func createClasses(ctx context.Context, tx pgx.Tx, school, user int64, sheet rosterimport.Sheet) (ClassesResult, error) {
	out := ClassesResult{Skipped: []Skipped{}}
	at := columnsOf(sheet.Columns)
	if at["name"] < 0 || at["level"] < 0 {
		return out, invalid("The file needs a Class Name column and a Level column, as the template has.")
	}
	if len(sheet.Rows) > maxClasses {
		return out, invalid(fmt.Sprintf("Import up to %d classes at a time.", maxClasses))
	}
	book, err := loadClassBook(ctx, tx, school)
	if err != nil {
		return out, err
	}
	q := dbgen.New(tx)
	for i, row := range sheet.Rows {
		cell := func(field string) string {
			if at[field] < 0 {
				return ""
			}
			return strings.TrimSpace(row[at[field]])
		}
		title, problem, params := cell("name"), "", dbgen.CreateClassParams{InstitutionID: school, TeacherID: user}
		var l level
		switch {
		case title == "":
			problem = "Give the class a name"
		case utf8.RuneCountInString(title) > maxTitle:
			problem = fmt.Sprintf("Keep the class name to %d characters", maxTitle)
		case book.existing[strings.ToLower(title)]:
			problem = "The school already has a class called " + title
		default:
			l, problem = book.levelOfRow(cell("level"))
		}
		if email := strings.ToLower(cell("teacher")); problem == "" && email != "" {
			teacher, ok := book.staff[email]
			if !ok {
				problem = fmt.Sprintf("No one at the school has the email %s; invite them first, or leave it blank to teach it yourself", email)
			}
			params.TeacherID = teacher
		}
		if problem != "" {
			out.Skipped = append(out.Skipped, Skipped{Row: i + 2, Problem: problem})
			continue
		}
		params.Title, params.ClassLevelID = title, l.id
		if _, err := q.CreateClass(ctx, params); err != nil {
			return out, fmt.Errorf("create class %q: %w", title, err)
		}
		book.existing[strings.ToLower(title)] = true
		out.Created++
	}
	out.Detail = fmt.Sprintf("Created %d %s.", out.Created, plural(out.Created, "class", "classes"))
	if n := len(out.Skipped); n > 0 {
		out.Detail += fmt.Sprintf(" %d %s left out: fix %s and upload %s again.", n, plural(n, "row was", "rows were"), plural(n, "it", "them"), plural(n, "it", "them"))
	}
	return out, nil
}

func plural(n int, one, many string) string {
	if n == 1 {
		return one
	}
	return many
}
