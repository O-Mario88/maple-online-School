package schoolperm

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"slices"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

// Photos signs links to people's profile photos (internal/media's PhotoLinks).
type Photos interface {
	Links(ctx context.Context, users []int64) (map[int64]string, error)
}

// Handler serves School admin › Settings: the school's people, its switches and its activity log. Inviting a person,
// changing their role and suspending them stay with internal/institutions, which the guard also covers.
type Handler struct {
	pool        *pgxpool.Pool
	photos      Photos
	requireUser func(http.Handler) http.Handler
}

// NewHandler makes the Settings page's API.
func NewHandler(pool *pgxpool.Pool, photos Photos, requireUser func(http.Handler) http.Handler) *Handler {
	return &Handler{pool: pool, photos: photos, requireUser: requireUser}
}

const settingsPrefix = "/api/v1/schools/{school}/settings/"

// Mount adds the page's routes.
func (h *Handler) Mount(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser)
		r.Get(settingsPrefix, h.page)
		r.Put(settingsPrefix+"permissions/", h.setSwitch)
		r.Put(settingsPrefix+"system/", h.setSystem)
		r.Get(settingsPrefix+"activity/", h.activity)
		r.Get(settingsPrefix+"activity.csv", h.activityCSV)
		r.Get(settingsPrefix+"people.csv", h.peopleCSV)
		r.Delete(settingsPrefix+"people/{membership}/", h.remove)
	})
}

// leads answers the school in the path when the person leads it; otherwise it answers 403 and false.
func (h *Handler) leads(w http.ResponseWriter, r *http.Request) (int64, bool) {
	school, _ := strconv.ParseInt(chi.URLParam(r, "school"), 10, 64)
	var ok bool
	err := h.pool.QueryRow(r.Context(), `SELECT EXISTS (SELECT 1 FROM institutions_institutionmembership
		WHERE institution_id = $1 AND user_id = $2 AND status = 'active' AND role = ANY($3))`,
		school, identity.UserFrom(r.Context()).ID, roles.Leaders).Scan(&ok)
	if err != nil {
		serverError(w, "check leader", err)
		return 0, false
	}
	if !ok {
		httpx.WriteError(w, http.StatusForbidden, "permission_denied", "Only this school's leaders can open its settings.")
		return 0, false
	}
	return school, true
}

// switchState is one position's switch for one permission.
type switchState struct {
	On bool `json:"on"`
	// Locked says why the position can't have it; "" when the school may switch it.
	Locked string `json:"locked"`
	// Kept is a switch that always stays on.
	Kept bool `json:"kept"`
}

type positionRow struct {
	Position
	People int `json:"people"`
}

func (h *Handler) page(w http.ResponseWriter, r *http.Request) {
	school, ok := h.leads(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	people, err := h.people(ctx, school)
	if err == nil {
		err = h.addPhotos(ctx, people)
	}
	off := map[string][]string{}
	if err == nil {
		off, err = Off(ctx, h.pool, school)
	}
	var sys systemSettings
	if err == nil {
		sys, err = h.system(ctx, school)
	}
	if err != nil {
		serverError(w, "settings", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{
		"school":      school,
		"people":      people,
		"positions":   positionsHeld(people),
		"areas":       Areas,
		"permissions": Permissions,
		"switches":    switches(off),
		"system":      sys,
		"can_manage":  true,
	})
}

func positionsHeld(people []person) []positionRow {
	out := make([]positionRow, 0, len(Positions))
	for _, p := range Positions {
		row := positionRow{Position: p}
		for _, x := range people {
			if slices.Contains(x.Positions, p.Key) {
				row.People++
			}
		}
		out = append(out, row)
	}
	return out
}

func switches(off map[string][]string) map[string]map[string]switchState {
	out := make(map[string]map[string]switchState, len(Positions))
	for _, pos := range Positions {
		row := make(map[string]switchState, len(Permissions))
		for _, p := range Permissions {
			locked := p.Locked(pos.Key)
			row[p.Key] = switchState{
				On:     locked == "" && !slices.Contains(off[pos.Key], p.Key),
				Locked: locked,
				Kept:   Kept(pos.Key, p.Key),
			}
		}
		out[pos.Key] = row
	}
	return out
}

type switchRequest struct {
	Position   string `json:"position"`
	Permission string `json:"permission"`
	On         bool   `json:"on"`
}

func (h *Handler) setSwitch(w http.ResponseWriter, r *http.Request) {
	school, ok := h.leads(w, r)
	if !ok {
		return
	}
	var req switchRequest
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", err.Error())
		return
	}
	ctx := r.Context()
	user := identity.UserFrom(ctx).ID
	err := pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		var wasOff bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM school_role_permissions WHERE school_id = $1 AND position = $2 AND permission = $3)`,
			school, req.Position, req.Permission).Scan(&wasOff); err != nil {
			return fmt.Errorf("read switch: %w", err)
		}
		if err := SetSwitch(ctx, tx, school, req.Position, req.Permission, req.On, user); err != nil || wasOff != req.On {
			return err
		}
		return RecordIn(ctx, tx, Entry{School: school, User: user, Kind: "settings", Action: "Changed a permission",
			Detail: switchDetail(req.Position, req.Permission, req.On), IP: clientIP(r)})
	})
	p, _ := PermissionOf(req.Permission)
	switch {
	case errors.Is(err, ErrUnknown):
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Choose one of the page's positions and permissions.")
	case errors.Is(err, ErrLocked):
		httpx.WriteError(w, http.StatusConflict, "locked", p.Locked(req.Position))
	case errors.Is(err, ErrKept):
		httpx.WriteError(w, http.StatusConflict, "kept", "The Principal always manages the school's people, so no one is locked out of Settings.")
	case err != nil:
		serverError(w, "set switch", err)
	default:
		httpx.WriteJSON(w, http.StatusOK, map[string]any{"position": req.Position, "permission": req.Permission, "on": req.On})
	}
}

func switchDetail(position, permission string, on bool) string {
	pos, _ := PositionOf(position)
	p, _ := PermissionOf(permission)
	state := "off"
	if on {
		state = "on"
	}
	return pos.Name + ": “" + p.Label + "” " + state
}

func (h *Handler) remove(w http.ResponseWriter, r *http.Request) {
	school, ok := h.leads(w, r)
	if !ok {
		return
	}
	ctx := r.Context()
	membership, _ := strconv.ParseInt(chi.URLParam(r, "membership"), 10, 64)
	user := identity.UserFrom(ctx).ID
	err := pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		var role, name string
		err := tx.QueryRow(ctx, `DELETE FROM institutions_institutionmembership m USING accounts_user u
			WHERE m.id = $1 AND m.institution_id = $2 AND u.id = m.user_id
			RETURNING m.role, COALESCE(NULLIF(u.full_name, ''), u.email)`, membership, school).Scan(&role, &name)
		if err != nil {
			return err
		}
		var leaders int
		if err := tx.QueryRow(ctx, `SELECT count(*) FROM institutions_institutionmembership
			WHERE institution_id = $1 AND status = 'active' AND role = ANY($2)`, school, roles.Leaders).Scan(&leaders); err != nil {
			return fmt.Errorf("count leaders: %w", err)
		}
		if leaders == 0 {
			return errLastLeader
		}
		pos, _ := PositionOf(role)
		return RecordIn(ctx, tx, Entry{School: school, User: user, Kind: "settings", Action: "Removed a user",
			Detail: pos.Name + " - " + name, IP: clientIP(r)})
	})
	switch {
	case errors.Is(err, pgx.ErrNoRows):
		httpx.WriteError(w, http.StatusNotFound, "not_found", "That person doesn't work at this school.")
	case errors.Is(err, errLastLeader):
		httpx.WriteError(w, http.StatusConflict, "last_leader", "A school needs at least one active leader. Add another leader first.")
	case err != nil:
		serverError(w, "remove person", err)
	default:
		httpx.WriteJSON(w, http.StatusOK, map[string]any{"removed": membership})
	}
}

var errLastLeader = errors.New("last leader")

// eat is the zone the school's dates are read in.
var eat = time.FixedZone("EAT", 3*60*60)

func serverError(w http.ResponseWriter, action string, err error) {
	slog.Error("school settings: "+action, "err", err)
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}
