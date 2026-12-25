package teacherclasses

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/teacherscope"
)

const (
	pathAssignmentClasses = "/api/v1/teacher/assignment-classes/"
	pathJoin              = "/api/v1/learner/class-spaces/{code}/"

	learnerRole = "student"

	// joinTries is how many times one person can try a code in joinWindow: plenty for a mistyped code, too few to
	// find a class by guessing.
	joinTries  = 20
	joinWindow = 10 * time.Minute
)

var (
	errNoSuchCode = errors.New("no active class has that code")
	errClassFull  = errors.New("the class is full")
)

// AssignmentClass is one class the teacher can set work for and the learners it would reach.
type AssignmentClass struct {
	Kind       string  `json:"kind"`
	ID         int64   `json:"id"`
	Title      string  `json:"title"`
	Detail     string  `json:"detail"`
	LearnerIDs []int64 `json:"learner_ids"`
}

// JoinableClass is what a learner sees of the class a code opens.
type JoinableClass struct {
	Title      string `json:"title"`
	GradeLevel string `json:"grade_level"`
	Subject    string `json:"subject"`
	TermTitle  string `json:"term_title"`
	Teacher    string `json:"teacher"`
	Joined     bool   `json:"joined"`
	Full       bool   `json:"full"`
}

func (h *Handler) assignmentClasses(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	user, ok := h.authorizeTeacher(ctx, w, r)
	if !ok {
		return
	}
	q := dbgen.New(h.pool)
	ws, ok := teacherscope.ResolveOrWrite(ctx, q, w, r, user)
	if !ok {
		return
	}
	rows, err := q.ListAssignmentClasses(ctx, dbgen.ListAssignmentClassesParams{
		TeacherID: user.ID, WorkspaceSchool: ws.Filter, ShowUnsorted: ws.ShowsUnsorted(),
	})
	if err != nil {
		failed(w, fmt.Errorf("list classes to set work for: %w", err))
		return
	}
	out := make([]AssignmentClass, 0, len(rows))
	for _, row := range rows {
		out = append(out, AssignmentClass{Kind: row.Kind, ID: row.ID, Title: row.Title, Detail: row.Detail, LearnerIDs: row.LearnerIds})
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"results": out})
}

func signedInPerson(r *http.Request) string {
	return strconv.FormatInt(identity.UserFrom(r.Context()).ID, 10)
}

func (h *Handler) lookBeforeJoining(w http.ResponseWriter, r *http.Request) {
	user, code, ok := joiner(w, r)
	if !ok {
		return
	}
	_, class, err := findJoinable(r.Context(), dbgen.New(h.pool), user.ID, code)
	answerJoin(w, class, err)
}

func (h *Handler) join(w http.ResponseWriter, r *http.Request) {
	user, code, ok := joiner(w, r)
	if !ok {
		return
	}
	class, err := h.joinSpace(r.Context(), user.ID, code)
	answerJoin(w, class, err)
}

// joinSpace puts the learner in the class the code opens; someone already in it stays in it.
func (h *Handler) joinSpace(ctx context.Context, learner int64, code string) (JoinableClass, error) {
	var class JoinableClass
	err := pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		space, _, err := findJoinable(ctx, q, learner, code)
		if err != nil {
			return err
		}
		if _, err := q.LockClassSpace(ctx, space); err != nil {
			return fmt.Errorf("hold class space %d: %w", space, err)
		}
		// Read again now that nobody else can join: the class may have filled up while this learner waited.
		_, found, err := findJoinable(ctx, q, learner, code)
		if err != nil {
			return err
		}
		if found.Joined {
			class = found
			return nil
		}
		if found.Full {
			return errClassFull
		}
		if err := q.JoinClassSpace(ctx, dbgen.JoinClassSpaceParams{SpaceID: space, StudentID: learner}); err != nil {
			return fmt.Errorf("join class space %d: %w", space, err)
		}
		_, class, err = findJoinable(ctx, q, learner, code)
		return err
	})
	return class, err
}

func findJoinable(ctx context.Context, q *dbgen.Queries, learner int64, code string) (int64, JoinableClass, error) {
	row, err := q.JoinableClassSpace(ctx, dbgen.JoinableClassSpaceParams{StudentID: learner, Code: code})
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, JoinableClass{}, errNoSuchCode
	}
	if err != nil {
		return 0, JoinableClass{}, fmt.Errorf("find class by code: %w", err)
	}
	return row.ID, JoinableClass{
		Title: row.Title, GradeLevel: row.GradeLevel, Subject: row.Subject, TermTitle: row.TermTitle, Teacher: row.Teacher,
		Joined: row.Joined, Full: row.Learners >= row.Capacity,
	}, nil
}

// joiner is the learner asking and the code they gave, as the digits alone.
func joiner(w http.ResponseWriter, r *http.Request) (identity.User, string, bool) {
	user := identity.UserFrom(r.Context())
	if user.Role != learnerRole {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Class codes are for learners. Sign in with a learner's account to join.")
		return user, "", false
	}
	return user, strings.NewReplacer(" ", "", "-", "", "%20", "").Replace(chi.URLParam(r, "code")), true
}

func answerJoin(w http.ResponseWriter, class JoinableClass, err error) {
	switch {
	case errors.Is(err, errNoSuchCode):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "No class has that code. Check it with your teacher.")
	case errors.Is(err, errClassFull):
		httpx.WriteError(w, http.StatusConflict, "class_full", "This class is full. Ask your teacher to make room.")
	case err != nil:
		failed(w, err)
	default:
		httpx.WriteJSON(w, http.StatusOK, class)
	}
}
