// Package schoolpapers is the past papers teachers upload for their own learners (Edwin, 31 December 2026). An upload is
// a file of the teacher's Resource Library that also says which paper it is; it then shows on the Past Papers page of the
// learners of that school, class level and subject, beside Maple's own papers. It holds no questions Maple could mark, so
// learners read it, and the page says a teacher added it: it is never shown as an official copy.
package schoolpapers

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
)

const (
	kindNational = "national"
	kindMock     = "mock"
	kindSchool   = "school"

	// ContentType is what the library calls a past paper.
	ContentType = "mock_exam"

	firstYear              = 1980
	maxName                = 40
	minMinutes, maxMinutes = 5, 300
	maxMarks               = 300
)

// fileTypes are the kinds of file learners can read a paper in, and what the page calls them.
var fileTypes = map[string]string{
	"application/pdf": "PDF",
	"application/vnd.openxmlformats-officedocument.wordprocessingml.document": "Word",
	"image/png":  "Picture",
	"image/jpeg": "Picture",
}

// schoolExams names the papers a school sets itself.
var schoolExams = map[string]string{kindMock: "Mock", kindSchool: "School exam"}

// schoolBoard is who set a school's own paper, where a national one names its examination board.
const schoolBoard = "School"

// Input is which paper an upload is, as the teacher says it.
type Input struct {
	Class          int64
	Kind           string
	Year           int
	Name           string
	Minutes, Marks int
}

// Refusal is a reason to refuse an upload, in words for the teacher.
type Refusal struct {
	Status int
	Says   string
}

func (r Refusal) Error() string { return r.Says }

func refuse(says string) error { return Refusal{http.StatusBadRequest, says} }

// Read reads the paper out of an upload's form (fields paper_class_id, paper_kind, paper_year, paper_name, paper_minutes
// and paper_marks), or nil when the upload names no class, which keeps the file to the teacher's library.
func Read(r *http.Request, contentType, mime string, now time.Time) (*Input, error) {
	raw := r.FormValue("paper_class_id")
	if raw == "" {
		return nil, nil
	}
	if contentType != ContentType {
		return nil, refuse("Only a past paper goes to the Past Papers page. Choose Past Paper as its type.")
	}
	if _, ok := fileTypes[mime]; !ok {
		return nil, refuse("Upload the paper as a PDF, a Word file or a picture.")
	}
	in := Input{Kind: r.FormValue("paper_kind"), Name: strings.TrimSpace(r.FormValue("paper_name"))}
	var err error
	if in.Class, err = strconv.ParseInt(raw, 10, 64); err != nil || in.Class <= 0 {
		return nil, refuse("Choose the class the paper is for.")
	}
	if !slices.Contains([]string{kindNational, kindMock, kindSchool}, in.Kind) {
		return nil, refuse("Say whether it is a national examination, a mock or a school exam.")
	}
	if in.Year = whole(r, "paper_year"); in.Year < firstYear || in.Year > now.Year() {
		return nil, refuse(fmt.Sprintf("Enter the year of the paper, from %d to %d.", firstYear, now.Year()))
	}
	if in.Name == "" || utf8.RuneCountInString(in.Name) > maxName {
		return nil, refuse(fmt.Sprintf("Say which paper it is, such as Paper 1, in up to %d characters.", maxName))
	}
	if in.Minutes = whole(r, "paper_minutes"); in.Minutes < minMinutes || in.Minutes > maxMinutes {
		return nil, refuse(fmt.Sprintf("Enter the time the paper allows, from %d to %d minutes.", minMinutes, maxMinutes))
	}
	if in.Marks = whole(r, "paper_marks"); in.Marks < 1 || in.Marks > maxMarks {
		return nil, refuse(fmt.Sprintf("Enter the paper's total marks, up to %d.", maxMarks))
	}
	return &in, nil
}

func whole(r *http.Request, field string) int {
	n, err := strconv.Atoi(strings.TrimSpace(r.FormValue(field)))
	if err != nil {
		return 0
	}
	return n
}

// Place is where an upload's paper belongs.
type Place struct {
	School, Level, Subject int64
	exam, board            string
}

// PlaceOf is the school, class level and subject of the class the paper is for, which the teacher must teach.
func PlaceOf(ctx context.Context, tx pgx.Tx, teacher int64, in Input) (Place, error) {
	var p Place
	err := tx.QueryRow(ctx, `
		SELECT c.institution_id, c.class_level_id, o.subject_id,
		       COALESCE(nx.exam_code, upper(split_part(le.board, '-', 2)), ''),
		       CASE WHEN nx.exam_code IS NOT NULL THEN 'KNEC' ELSE COALESCE(upper(split_part(le.board, '-', 1)), '') END
		FROM classes_class c
		JOIN institutions_institutionsubject o ON o.id = c.institution_subject_id
		JOIN curriculum_classlevel cl ON cl.id = c.class_level_id
		LEFT JOIN national_exam_classes nx ON nx.class_level_id = cl.id
		LEFT JOIN education_level_exams le ON le.education_level_id = cl.level_id
		WHERE c.id = $1 AND teaches_class_subject($2, c.id, o.subject_id)
		LIMIT 1`, in.Class, teacher).Scan(&p.School, &p.Level, &p.Subject, &p.exam, &p.board)
	if errors.Is(err, pgx.ErrNoRows) {
		return p, refuse("Choose a class you teach.")
	}
	if err != nil {
		return p, fmt.Errorf("the paper's class: %w", err)
	}
	if in.Kind != kindNational {
		p.exam, p.board = schoolExams[in.Kind], schoolBoard
	} else if p.exam == "" || p.board == "" {
		return p, refuse("This class doesn't lead to a national examination. Choose a mock or a school exam.")
	}
	return p, nil
}

// Add puts the uploaded item on the Past Papers page of the place's learners. A paper already there is refused, so a
// class never has two copies of one paper.
func Add(ctx context.Context, tx pgx.Tx, teacher int64, item string, in Input, p Place) error {
	var by string
	err := tx.QueryRow(ctx, `
		SELECT COALESCE(u.full_name, 'a colleague') FROM school_papers s
		JOIN resources_contentitem i ON i.id = s.item_id AND i.archived_at IS NULL
		LEFT JOIN accounts_user u ON u.id = s.added_by
		WHERE s.school_id = $1 AND s.class_level_id = $2 AND s.subject_id = $3 AND s.exam = $4 AND s.year = $5
		  AND lower(s.paper) = lower($6) AND s.withdrawn_at IS NULL LIMIT 1`, p.School, p.Level, p.Subject, p.exam, in.Year, in.Name).Scan(&by)
	if err == nil {
		return Refusal{http.StatusConflict, fmt.Sprintf("Learners already have %s %d %s, added by %s.", p.exam, in.Year, in.Name, by)}
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return fmt.Errorf("look for the paper: %w", err)
	}
	if _, err := tx.Exec(ctx, `
		INSERT INTO school_papers (school_id, class_level_id, subject_id, item_id, kind, exam, board, year, paper, minutes, marks, added_by)
		VALUES ($1, $2, $3, $4::uuid, $5, $6, $7, $8, $9, $10, $11, $12)`,
		p.School, p.Level, p.Subject, item, in.Kind, p.exam, p.board, in.Year, in.Name, in.Minutes, in.Marks, teacher); err != nil {
		return fmt.Errorf("add the paper: %w", err)
	}
	return nil
}
