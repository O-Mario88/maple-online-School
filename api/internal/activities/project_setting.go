package activities

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/worknotes"
)

// errSetAlready is a project another teacher set for the class, who marks it.
var errSetAlready = errors.New("another teacher set the project for this class")

const maxSettingBody = 1 << 10

// ProjectSetting is a project Maple wrote set for a class: the teacher who set it marks the class's work on it.
type ProjectSetting struct {
	ActivityID int64     `json:"activity_id"`
	ClassID    int64     `json:"class_id"`
	ClassName  string    `json:"class_name"`
	SetAt      time.Time `json:"set_at"`
}

// setProject is POST {id}/set/ {class_id}.
func (s *Service) setProject(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(r, "id")
	if !ok {
		notFound(w)
		return
	}
	var in struct {
		ClassID int64 `json:"class_id"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, maxSettingBody)).Decode(&in); err != nil || in.ClassID <= 0 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Choose the class to set the project for.")
		return
	}
	out, err := s.store.setProject(r.Context(), identity.UserFrom(r.Context()), id, in.ClassID)
	if errors.Is(err, errSetAlready) {
		httpx.WriteError(w, http.StatusConflict, "project_already_set", "Another teacher has set this project for the class, and marks it.")
		return
	}
	write(w, http.StatusOK, out, err)
}

// setProject sets a published project Maple wrote for a class the teacher teaches its subject.
func (s *store) setProject(ctx context.Context, user identity.User, id, class int64) (ProjectSetting, error) {
	q := dbgen.New(s.pool)
	a, err := loadActivity(ctx, q, id)
	if errors.Is(err, pgx.ErrNoRows) {
		return ProjectSetting{}, errNotFound
	}
	if err != nil {
		return ProjectSetting{}, err
	}
	if a.Origin != "maple" {
		ok, err := mayManageActivity(ctx, q, user, id, a.Origin)
		if err == nil && ok {
			err = bad("Give your own project to its class on its form.")
		}
		return ProjectSetting{}, orNotFound(err)
	}
	if a.Kind != KindProject || a.Status != "published" {
		return ProjectSetting{}, errNotFound
	}
	schools, err := teachingSchools(ctx, q, user.ID)
	if err != nil {
		return ProjectSetting{}, err
	}
	c, err := q.ProjectToSet(ctx, dbgen.ProjectToSetParams{ActivityID: id, ClassID: class, Schools: schools, Teacher: user.ID})
	if errors.Is(err, pgx.ErrNoRows) {
		return ProjectSetting{}, errNotFound
	}
	if err != nil {
		return ProjectSetting{}, fmt.Errorf("the class to set the project for: %w", err)
	}
	var at pgtype.Timestamptz
	err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := dbgen.New(tx)
		var err error
		if at, err = q.SetProject(ctx, dbgen.SetProjectParams{ActivityID: id, ClassID: class, SetBy: user.ID}); errors.Is(err, pgx.ErrNoRows) {
			return errSetAlready
		}
		if err != nil {
			return fmt.Errorf("set the project: %w", err)
		}
		return worknotes.ActivitySet(ctx, q, id)
	})
	if err != nil {
		return ProjectSetting{}, err
	}
	return ProjectSetting{ActivityID: id, ClassID: c.ID, ClassName: c.Title, SetAt: at.Time}, nil
}

// orNotFound is err, or not found where there is none.
func orNotFound(err error) error {
	if err == nil {
		return errNotFound
	}
	return err
}
