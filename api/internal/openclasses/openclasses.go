// Package openclasses is Maple's open live classes: live classes and help sessions any signed-in learner
// can join, outside their school's own classes. Learners see what's on, add classes to their calendar
// and join while the room is open.
package openclasses

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/academic"
	"github.com/O-Mario88/maple-online-School/api/internal/access"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/schoolday"
	"github.com/O-Mario88/maple-online-School/api/internal/site"
)

const (
	prefix      = "/api/v1/open-classes/"
	learnerRole = "student"
	// A class's room opens this long before it starts.
	joinEarly = 10 * time.Minute
	// The longest range of days listed at once.
	maxRangeDays = 62
	// The public homepage lists classes under way or starting within this long, at most publicLimit of them.
	publicAhead = 7 * 24 * time.Hour
	publicLimit = 12
)

var kampala = schoolday.Zone

// Class is one open class as a learner sees it.
type Class struct {
	ID    int64  `json:"id"`
	Title string `json:"title"`
	// ShortTitle is the class's name on a phone's schedule; empty for the full name.
	ShortTitle string    `json:"short_title"`
	Subject    string    `json:"subject"`
	Kind       string    `json:"kind"`
	Host       *int64    `json:"host"`
	HostName   string    `json:"host_name"`
	PhotoURL   *string   `json:"photo_url"`
	Domain     *string   `json:"domain"`
	StartsAt   time.Time `json:"starts_at"`
	EndsAt     time.Time `json:"ends_at"`
	Saved      bool      `json:"saved"`
	// The homepage card's details: curriculum, level, the class's and host's site images, and how
	// many learners added it to their calendar.
	Board          string  `json:"board"`
	Level          string  `json:"level"`
	ClassPhotoURL  *string `json:"class_photo_url"`
	HostPhotoAsset *string `json:"-"`
	Learners       int64   `json:"learners"`
	// Watching is how many learners have joined the class's room (only while it's open can anyone join).
	Watching int64 `json:"watching"`
}

var (
	errNotFound = errors.New("not found")
	errNotOpen  = errors.New("not open yet")
	errEnded    = errors.New("ended")
)

// Photos gives people's photo links (media.PhotoLinks).
type Photos interface {
	Links(ctx context.Context, users []int64) (map[int64]string, error)
}

// Store is what the handler needs from the database.
type Store interface {
	// Classes lists the classes of a curriculum and those for any curriculum; with no curriculum (an invalid one),
	// every class.
	Classes(ctx context.Context, learner int64, curriculum pgtype.Int8, from, to time.Time) ([]Class, error)
	Save(ctx context.Context, learner, class, curriculum int64, saved bool) error
	Join(ctx context.Context, class, curriculum int64, now time.Time) (string, error)
	// Joined records the learner let into the class's room, once.
	Joined(ctx context.Context, class, learner int64) error
	InSchool(ctx context.Context, learner int64) (bool, error)
	// Curriculum is the curriculum the learner's request is for: 0 while they have none, which leaves only the
	// classes for any curriculum; academic.ErrNotYours for one they don't study.
	Curriculum(ctx context.Context, learner int64, requested string) (int64, error)
}

type PostgresStore struct{ q *dbgen.Queries }

func NewPostgresStore(pool *pgxpool.Pool) *PostgresStore { return &PostgresStore{q: dbgen.New(pool)} }

func at(t time.Time) pgtype.Timestamptz { return pgtype.Timestamptz{Time: t, Valid: true} }

func (s *PostgresStore) Classes(ctx context.Context, learner int64, curriculum pgtype.Int8, from, to time.Time) ([]Class, error) {
	rows, err := s.q.OpenClasses(ctx, dbgen.OpenClassesParams{Learner: learner, FromAt: at(from), ToAt: at(to), CurriculumID: curriculum})
	if err != nil {
		return nil, fmt.Errorf("open classes: %w", err)
	}
	out := make([]Class, 0, len(rows))
	for _, r := range rows {
		c := Class{ID: r.ID, Title: r.Title, ShortTitle: r.ShortTitle, Subject: r.Subject, Kind: r.Kind, HostName: r.HostName, StartsAt: r.StartsAt.Time,
			EndsAt: r.StartsAt.Time.Add(time.Duration(r.Minutes) * time.Minute), Saved: r.Saved,
			Board: r.Board, Level: r.Level, Learners: r.Learners, Watching: r.Watching}
		if r.PhotoAsset.Valid {
			url := site.AssetURL(r.PhotoAsset.String)
			c.ClassPhotoURL = &url
		}
		if r.HostPhotoAsset.Valid {
			key := r.HostPhotoAsset.String
			c.HostPhotoAsset = &key
		}
		if r.HostID.Valid {
			host := r.HostID.Int64
			c.Host = &host
		}
		if r.Domain.Valid {
			domain := r.Domain.String
			c.Domain = &domain
		}
		out = append(out, c)
	}
	return out, nil
}

func (s *PostgresStore) Curriculum(ctx context.Context, learner int64, requested string) (int64, error) {
	c, err := academic.Resolve(ctx, s.q, learner, requested)
	switch {
	case errors.Is(err, academic.ErrChooseCurriculum):
		return 0, nil
	case err != nil:
		return 0, err
	}
	return c.Academic.CurriculumID, nil
}

func (s *PostgresStore) Save(ctx context.Context, learner, class, curriculum int64, saved bool) error {
	if _, err := s.q.GetOpenClass(ctx, dbgen.GetOpenClassParams{ID: class, CurriculumID: curriculum}); errors.Is(err, pgx.ErrNoRows) {
		return errNotFound
	} else if err != nil {
		return fmt.Errorf("get open class: %w", err)
	}
	var err error
	if saved {
		err = s.q.SaveOpenClass(ctx, dbgen.SaveOpenClassParams{ClassID: class, LearnerID: learner})
	} else {
		err = s.q.UnsaveOpenClass(ctx, dbgen.UnsaveOpenClassParams{ClassID: class, LearnerID: learner})
	}
	if err != nil {
		return fmt.Errorf("save open class: %w", err)
	}
	return nil
}

// InSchool reports whether the learner is enrolled at a Maple school; only they join open classes.
func (s *PostgresStore) InSchool(ctx context.Context, learner int64) (bool, error) {
	in, err := s.q.LearnerInSchool(ctx, learner)
	if err != nil {
		return false, fmt.Errorf("check school enrolment: %w", err)
	}
	return in, nil
}

// Join returns the class's room while it is open.
func (s *PostgresStore) Join(ctx context.Context, class, curriculum int64, now time.Time) (string, error) {
	c, err := s.q.GetOpenClass(ctx, dbgen.GetOpenClassParams{ID: class, CurriculumID: curriculum})
	if errors.Is(err, pgx.ErrNoRows) {
		return "", errNotFound
	}
	if err != nil {
		return "", fmt.Errorf("get open class: %w", err)
	}
	start := c.StartsAt.Time
	switch {
	case now.Before(start.Add(-joinEarly)):
		return "", errNotOpen
	case !now.Before(start.Add(time.Duration(c.Minutes) * time.Minute)):
		return "", errEnded
	}
	return c.MeetingLink, nil
}

func (s *PostgresStore) Joined(ctx context.Context, class, learner int64) error {
	if err := s.q.RecordOpenClassJoin(ctx, dbgen.RecordOpenClassJoinParams{ClassID: class, LearnerID: learner}); err != nil {
		return fmt.Errorf("record open class join: %w", err)
	}
	return nil
}

// Handler serves open classes.
type Handler struct {
	store       Store
	photos      Photos
	allowance   Allowance
	requireUser func(http.Handler) http.Handler
}

// Allowance decides whether a learner may join one more live class (access.LiveAllowance: after the
// free month, two a week unless their plan or their school's has live classes).
type Allowance interface {
	AdmitLive(ctx context.Context, learner int64, class access.LiveClass) (bool, error)
}

func NewHandler(store Store, photos Photos, allowance Allowance, requireUser func(http.Handler) http.Handler) *Handler {
	return &Handler{store: store, photos: photos, allowance: allowance, requireUser: requireUser}
}

func (h *Handler) Mount(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser)
		r.Get(prefix, h.list)
		r.Put(prefix+"{id}/save/", h.save(true))
		r.Delete(prefix+"{id}/save/", h.save(false))
		r.Post(prefix+"{id}/join/", h.join)
	})
	r.Get(prefix+"public/", h.public)
}

// PublicClass is an open class as a visitor who hasn't signed in sees it: what, when and who hosts
// it, never its room link, its host's account or photo, or anyone's calendar.
type PublicClass struct {
	ID       int64     `json:"id"`
	Title    string    `json:"title"`
	Subject  string    `json:"subject"`
	Kind     string    `json:"kind"`
	HostName string    `json:"host_name"`
	Domain   *string   `json:"domain"`
	StartsAt time.Time `json:"starts_at"`
	EndsAt   time.Time `json:"ends_at"`
	Board    string    `json:"board"`
	Level    string    `json:"level"`
	// The class's and host's pictures as Maple published them for the homepage (site images), never
	// the host's own profile photo.
	ClassPhotoURL *string `json:"class_photo_url"`
	HostPhotoURL  *string `json:"host_photo_url"`
	Learners      int64   `json:"learners"`
}

// public lists the open classes under way or starting within a week, soonest first, for the homepage.
func (h *Handler) public(w http.ResponseWriter, r *http.Request) {
	now := time.Now()
	list, err := h.store.Classes(r.Context(), 0, pgtype.Int8{}, now.Add(-24*time.Hour), now.Add(publicAhead))
	if err != nil {
		serverError(w, err)
		return
	}
	out := make([]PublicClass, 0, publicLimit)
	for _, c := range list {
		if !c.EndsAt.After(now) || len(out) == publicLimit {
			continue
		}
		p := PublicClass{ID: c.ID, Title: c.Title, Subject: c.Subject, Kind: c.Kind, HostName: c.HostName, Domain: c.Domain, StartsAt: c.StartsAt, EndsAt: c.EndsAt,
			Board: c.Board, Level: c.Level, ClassPhotoURL: c.ClassPhotoURL, Learners: c.Learners}
		if c.HostPhotoAsset != nil {
			url := site.AssetURL(*c.HostPhotoAsset)
			p.HostPhotoURL = &url
		}
		out = append(out, p)
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"count": len(out), "next": nil, "previous": nil, "results": out})
}

func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
	from, to, ok := schoolday.Range(r, maxRangeDays)
	if !ok {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", fmt.Sprintf("Send from and to as YYYY-MM-DD, at most %d days apart.", maxRangeDays))
		return
	}
	user := identity.UserFrom(r.Context()).ID
	curriculum, err := h.store.Curriculum(r.Context(), user, academic.Requested(r))
	if err != nil {
		academic.WriteError(w, err)
		return
	}
	list, err := h.store.Classes(r.Context(), user, pgtype.Int8{Int64: curriculum, Valid: true}, from, to)
	if err != nil {
		serverError(w, err)
		return
	}
	var hosts []int64
	for _, c := range list {
		if c.Host != nil {
			hosts = append(hosts, *c.Host)
		}
	}
	links, err := h.photos.Links(r.Context(), hosts)
	if err != nil {
		serverError(w, err)
		return
	}
	for i := range list {
		if list[i].Host == nil {
			continue
		}
		if link, ok := links[*list[i].Host]; ok {
			list[i].PhotoURL = &link
		}
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"count": len(list), "next": nil, "previous": nil, "results": list})
}

func pathID(r *http.Request) (int64, bool) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	return id, err == nil && id > 0
}

func (h *Handler) save(saved bool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		user := identity.UserFrom(r.Context())
		id, ok := pathID(r)
		if !ok {
			httpx.WriteError(w, http.StatusNotFound, "not_found", "No such class.")
			return
		}
		if user.Role != learnerRole {
			httpx.WriteError(w, http.StatusForbidden, "forbidden", "Adding classes to a calendar is for learners.")
			return
		}
		curriculum, err := h.store.Curriculum(r.Context(), user.ID, academic.Requested(r))
		if err != nil {
			academic.WriteError(w, err)
			return
		}
		err = h.store.Save(r.Context(), user.ID, id, curriculum, saved)
		switch {
		case errors.Is(err, errNotFound):
			httpx.WriteError(w, http.StatusNotFound, "not_found", "No such class.")
		case err != nil:
			serverError(w, err)
		case saved:
			httpx.WriteJSON(w, http.StatusOK, map[string]any{"class": id, "saved": true})
		default:
			w.WriteHeader(http.StatusNoContent)
		}
	}
}

func (h *Handler) join(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	id, ok := pathID(r)
	if !ok {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "No such class.")
		return
	}
	if user.Role != learnerRole {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "Joining open classes is for learners.")
		return
	}
	inSchool, err := h.store.InSchool(r.Context(), user.ID)
	if err != nil {
		serverError(w, err)
		return
	}
	if !inSchool {
		httpx.WriteError(w, http.StatusForbidden, "school_learners_only", "Open classes are for learners at a Maple school.")
		return
	}
	curriculum, err := h.store.Curriculum(r.Context(), user.ID, academic.Requested(r))
	if err != nil {
		academic.WriteError(w, err)
		return
	}
	link, err := h.store.Join(r.Context(), id, curriculum, time.Now())
	switch {
	case errors.Is(err, errNotFound):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "No such class.")
	case errors.Is(err, errNotOpen):
		httpx.WriteError(w, http.StatusConflict, "not_open", fmt.Sprintf("The room opens %d minutes before the class starts.", int(joinEarly.Minutes())))
	case errors.Is(err, errEnded):
		httpx.WriteError(w, http.StatusConflict, "ended", "This class has ended.")
	case err != nil:
		serverError(w, err)
	default:
		h.admit(w, r, user.ID, id, link)
	}
}

// admit hands the learner the room unless the week's free live classes are used.
func (h *Handler) admit(w http.ResponseWriter, r *http.Request, learner, class int64, link string) {
	admitted, err := h.allowance.AdmitLive(r.Context(), learner, access.OpenClass(class))
	switch {
	case err != nil:
		serverError(w, err)
	case !admitted:
		httpx.WriteError(w, http.StatusForbidden, "live_limit", access.LiveLimitMessage)
	default:
		if err := h.store.Joined(r.Context(), class, learner); err != nil {
			serverError(w, err)
			return
		}
		httpx.WriteJSON(w, http.StatusOK, map[string]any{"meeting_link": link})
	}
}

func serverError(w http.ResponseWriter, err error) {
	slog.Error("open classes", "err", err)
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}
