package schoolacademics

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/curriculum"
	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// SubjectClass is a class that takes one subject: who teaches it, and to which stream. StreamID is nil and Stream is
// empty for a class whose learners come from several streams, or from none.
type SubjectClass struct {
	ID         int64  `json:"id"`
	Name       string `json:"name"`
	LevelID    int64  `json:"level_id"`
	StreamID   *int64 `json:"stream_id"`
	Stream     string `json:"stream"`
	SubjectID  int64  `json:"subject_id"`
	Subject    string `json:"subject"`
	TeacherID  int64  `json:"teacher_id"`
	Teacher    string `json:"teacher"`
	Curriculum string `json:"curriculum"`
	Learners   int    `json:"learners"`
	// ClassLevelID is the class the stream is of, and Core whether every learner of that class takes the subject here.
	ClassLevelID int64 `json:"-"`
	Core         bool  `json:"-" db:"-"`
}

// SubjectClasses are the school's subject classes, each saying whether its subject is core for the class it is of.
func SubjectClasses(ctx context.Context, db dbgen.DBTX, school int64) ([]SubjectClass, error) {
	out, err := subjectClasses(ctx, db, school)
	if err != nil {
		return nil, err
	}
	grid, err := curriculum.SchoolGrid(ctx, db, school)
	if err != nil {
		return nil, err
	}
	periods, err := subjectPeriods(ctx, db, school)
	if err != nil {
		return nil, err
	}
	core := map[classSubject]bool{}
	for _, c := range grid {
		for _, s := range c.Subjects {
			k := classSubject{c.ClassID, s.ID}
			core[k] = s.Compulsory || (s.Offered && !s.Alternative && periods[k].required)
		}
	}
	for i, c := range out {
		out[i].Core = core[classSubject{c.ClassLevelID, c.SubjectID}]
	}
	return out, nil
}

// Streams are the school's grade streams in class order.
func Streams(ctx context.Context, db dbgen.DBTX, school int64) ([]Stream, error) {
	return streams(ctx, db, school)
}

// subjectClasses are the school's classes that take a subject and haven't finished. A class made here knows its
// stream; an older one is of the stream all its learners are in, when there is one.
func subjectClasses(ctx context.Context, db dbgen.DBTX, school int64) ([]SubjectClass, error) {
	rows, err := db.Query(ctx, `
		SELECT c.id, c.title, l.level_id, st.id, COALESCE(st.title, ''), o.subject_id,
		       COALESCE(NULLIF(ss.display_name, ''), NULLIF(o.custom_name, ''), s.name), c.teacher_id, COALESCE(u.full_name, ''), t.name,
		       (SELECT count(*) FROM classes_classenrollment e WHERE e.enrolled_class_id = c.id AND e.status = 'active'), c.class_level_id
		  FROM classes_class c
		  JOIN institutions_institutionsubject o ON o.id = c.institution_subject_id
		  JOIN curriculum_subject s ON s.id = o.subject_id
		  JOIN curriculum_classlevel l ON l.id = c.class_level_id
		  JOIN curriculum_educationlevel el ON el.id = l.level_id
		  JOIN curriculum_curriculumtrack t ON t.id = el.track_id
		  LEFT JOIN school_subject_settings ss ON ss.institution_id = c.institution_id AND ss.subject_id = o.subject_id
		  LEFT JOIN accounts_user u ON u.id = c.teacher_id
		  LEFT JOIN classes_class st ON st.id = COALESCE(c.stream_id, (
		       SELECT x.id FROM classes_class x
		        WHERE x.is_stream AND x.institution_id = c.institution_id AND x.class_level_id = c.class_level_id
		          AND EXISTS (SELECT 1 FROM classes_classenrollment e WHERE e.enrolled_class_id = c.id AND e.status = 'active')
		          AND NOT EXISTS (SELECT 1 FROM classes_classenrollment e
		                           WHERE e.enrolled_class_id = c.id AND e.status = 'active'
		                             AND NOT EXISTS (SELECT 1 FROM classes_classenrollment se
		                                              WHERE se.enrolled_class_id = x.id AND se.status = 'active' AND se.student_id = e.student_id))
		        ORDER BY x.id LIMIT 1))
		 WHERE c.institution_id = $1 AND NOT c.is_stream
		   AND (c.ends_on IS NULL OR c.ends_on >= (now() AT TIME ZONE 'Africa/Kampala')::date)
		 ORDER BY l.internal_canonical_grade, st.title NULLS LAST, 7, c.id`, school)
	if err != nil {
		return nil, fmt.Errorf("subject classes: %w", err)
	}
	out, err := pgx.CollectRows(rows, pgx.RowToStructByPos[SubjectClass])
	if err != nil {
		return nil, fmt.Errorf("subject classes: %w", err)
	}
	return append([]SubjectClass{}, out...), nil
}

type subjectClassInput struct {
	StreamID  int64 `json:"stream_id"`
	SubjectID int64 `json:"subject_id"`
	TeacherID int64 `json:"teacher_id"`
	// AllLearners puts every learner of the stream in the class; without it the class starts empty.
	AllLearners bool `json:"all_learners"`
}

// addSubjectClass makes the class of one subject for a stream, with its teacher, and tells the teacher.
func (h *Handler) addSubjectClass(r *http.Request, tx pgx.Tx, school, _ int64) (int64, error) {
	ctx := r.Context()
	var in subjectClassInput
	if err := decode(r, &in); err != nil {
		return 0, err
	}
	if in.StreamID <= 0 || in.SubjectID <= 0 || in.TeacherID <= 0 {
		return 0, invalid("%s", "Choose the stream, the subject and the teacher.")
	}
	var stream string
	var level int64
	// The lock keeps two leaders from giving one stream the same subject at once.
	err := tx.QueryRow(ctx, `SELECT title, class_level_id FROM classes_class WHERE id = $1 AND institution_id = $2 AND is_stream FOR UPDATE`,
		in.StreamID, school).Scan(&stream, &level)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, invalid("%s", "Choose one of the school's streams.")
	}
	if err != nil {
		return 0, fmt.Errorf("subject class's stream: %w", err)
	}
	subject, err := takenSubject(ctx, tx, school, level, in.SubjectID, stream)
	if err != nil {
		return 0, err
	}
	if err := checkSubjectTeacher(ctx, tx, school, in.TeacherID); err != nil {
		return 0, err
	}
	have, err := subjectClasses(ctx, tx, school)
	if err != nil {
		return 0, err
	}
	if slices.ContainsFunc(have, func(c SubjectClass) bool {
		return c.SubjectID == in.SubjectID && c.StreamID != nil && *c.StreamID == in.StreamID
	}) {
		return 0, duplicate(fmt.Sprintf("%s already has a class for %s. Open it to change its teacher.", stream, subject))
	}
	id, err := insertSubjectClass(ctx, tx, school, level, in, subject+" "+stream)
	if err != nil {
		return 0, err
	}
	return id, tellSubjectTeacher(ctx, tx, in.TeacherID, subject+" "+stream)
}

// takenSubject is the school's name for a subject its stream's class takes: one the curriculum requires of the
// class, or an elective the school offers there.
func takenSubject(ctx context.Context, tx pgx.Tx, school, level, subject int64, stream string) (string, error) {
	grid, err := curriculum.SchoolGrid(ctx, tx, school)
	if err != nil {
		return "", err
	}
	all, err := subjects(ctx, tx, school, grid)
	if err != nil {
		return "", err
	}
	for _, s := range all {
		if s.ID == subject && slices.ContainsFunc(s.Cells, func(c Cell) bool {
			return c.ClassLevelID == level && (c.Status == cellCore || c.Status == cellElective)
		}) {
			return s.Name, nil
		}
	}
	return "", invalid("%s doesn't take that subject. The Subjects Matrix sets what each class takes.", stream)
}

// checkSubjectTeacher says whether a person can teach a subject's class: on the school's staff, and checked by Maple.
func checkSubjectTeacher(ctx context.Context, tx pgx.Tx, school, teacher int64) error {
	people, err := staff(ctx, tx, school)
	if err != nil {
		return err
	}
	if !slices.ContainsFunc(people, func(p Person) bool { return p.ID == teacher && p.Checked }) {
		return invalid("%s", "Choose a teacher of your school whose profile has been checked.")
	}
	return nil
}

func insertSubjectClass(ctx context.Context, tx pgx.Tx, school, level int64, in subjectClassInput, title string) (int64, error) {
	var offered, id int64
	if err := tx.QueryRow(ctx, `INSERT INTO institutions_institutionsubject (is_offered, custom_name, institution_id, subject_id)
		VALUES (true, '', $1, $2) ON CONFLICT (institution_id, subject_id) DO UPDATE SET is_offered = true RETURNING id`,
		school, in.SubjectID).Scan(&offered); err != nil {
		return 0, fmt.Errorf("offer the subject: %w", err)
	}
	if err := tx.QueryRow(ctx, `INSERT INTO classes_class (title, visibility, is_published, created_at, class_level_id, institution_id, teacher_id,
		  description, is_stream, institution_subject_id, stream_id, campus_id)
		SELECT left($1, 100), 'institution', true, now(), $2, $3, $4, '', false, $5, s.id, s.campus_id FROM classes_class s WHERE s.id = $6
		RETURNING id`, title, level, school, in.TeacherID, offered, in.StreamID).Scan(&id); err != nil {
		return 0, fmt.Errorf("add subject class: %w", err)
	}
	if !in.AllLearners {
		return id, nil
	}
	if _, err := tx.Exec(ctx, `INSERT INTO classes_classenrollment (enrolled_class_id, student_id, status, enrolled_at)
		SELECT $1, student_id, 'active', now() FROM classes_classenrollment WHERE enrolled_class_id = $2 AND status = 'active'`,
		id, in.StreamID); err != nil {
		return 0, fmt.Errorf("add the stream's learners: %w", err)
	}
	return id, nil
}

func tellSubjectTeacher(ctx context.Context, tx pgx.Tx, teacher int64, class string) error {
	return inbox.Notify(ctx, dbgen.New(tx), teacher, inbox.Note{Kind: "class_given", Title: "You teach " + class,
		Body: "Your school has given you this class. You can set work for it now.", Link: "/teach/assignments"})
}

// editSubjectClass gives a subject's class to another teacher. What the class has done stays with it.
func (h *Handler) editSubjectClass(r *http.Request, tx pgx.Tx, school, _ int64) (int64, error) {
	ctx := r.Context()
	id := positive(chi.URLParam(r, "id"))
	var in struct {
		TeacherID int64 `json:"teacher_id"`
	}
	if err := decode(r, &in); err != nil {
		return 0, err
	}
	var was int64
	var title string
	err := tx.QueryRow(ctx, `SELECT teacher_id, title FROM classes_class
		WHERE id = $1 AND institution_id = $2 AND NOT is_stream AND institution_subject_id IS NOT NULL FOR UPDATE`, id, school).Scan(&was, &title)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, errNotFound
	}
	if err != nil {
		return 0, fmt.Errorf("subject class: %w", err)
	}
	if err := checkSubjectTeacher(ctx, tx, school, in.TeacherID); err != nil {
		return 0, err
	}
	if in.TeacherID == was {
		return id, nil
	}
	if _, err := tx.Exec(ctx, `UPDATE classes_class SET teacher_id = $2 WHERE id = $1`, id, in.TeacherID); err != nil {
		return 0, fmt.Errorf("change the subject class's teacher: %w", err)
	}
	return id, tellSubjectTeacher(ctx, tx, in.TeacherID, title)
}
