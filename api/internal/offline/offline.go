package offline

import (
	"context"
	"crypto/ed25519"
	"encoding/base64"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/access"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/library"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const (
	prefix     = "/api/v1/offline/"
	student    = "student"
	keyBytes   = 32
	maxName    = 80
	tokenShape = 1
)

var (
	errNotFound = errors.New("offline: not found")
	errFull     = errors.New("offline: too many devices")
	platforms   = map[string]bool{"ios": true, "android": true}
)

// Settings switch offline on and hold the key Maple signs licences with.
type Settings struct {
	Enabled bool
	Key     ed25519.PrivateKey
}

// Plans are learners' subscriptions (access.PostgresStore).
type Plans interface {
	PersonSubscription(ctx context.Context, payer string, userID int64) (access.Subscription, error)
}

// Books are the library books a person may save (library.PostgresStore).
type Books interface {
	OfflineBook(ctx context.Context, userID int64, role, item string) (library.OfflineBook, error)
}

// Device is a phone or tablet a learner saves books on.
type Device struct {
	ID         string `json:"id"`
	Name       string `json:"name"`
	Platform   string `json:"platform"`
	CreatedAt  string `json:"created_at"`
	LastSeenAt string `json:"last_seen_at"`
}

// License lets a saved book open on a device until it expires.
type License struct {
	ID        string  `json:"id"`
	Device    string  `json:"device"`
	Item      string  `json:"item"`
	Title     string  `json:"title"`
	Package   string  `json:"package"`
	IssuedAt  string  `json:"issued_at"`
	RenewedAt *string `json:"renewed_at"`
	ExpiresAt string  `json:"expires_at"`
	// State is active, or expired until the learner renews it.
	State string `json:"state"`
	// Token is the signed licence, given when it is issued or renewed.
	Token string `json:"token,omitempty"`
	// PackageChanged says a renewal found a newer version of the book, which the device fetches again.
	PackageChanged *bool `json:"package_changed,omitempty"`
}

// Handler serves offline learning.
type Handler struct {
	store       *PostgresStore
	plans       Plans
	books       Books
	requireUser func(http.Handler) http.Handler
	settings    Settings
	now         func() time.Time
}

func NewHandler(store *PostgresStore, plans Plans, books Books, requireUser func(http.Handler) http.Handler, settings Settings) *Handler {
	return &Handler{store: store, plans: plans, books: books, requireUser: requireUser, settings: settings, now: time.Now}
}

// Mount serves the status always, and the rest only once offline is switched on.
func (h *Handler) Mount(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser)
		r.Get(prefix+"status/", h.status)
		if !h.settings.Enabled {
			return
		}
		r.Get(prefix+"devices/", h.devices)
		r.Post(prefix+"devices/", h.addDevice)
		r.Delete(prefix+"devices/{id}/", h.removeDevice)
		r.Get(prefix+"devices/{id}/licenses/", h.licenses)
		r.Post(prefix+"devices/{id}/renew/", h.renewDevice)
		r.Post(prefix+"licenses/", h.issue)
		r.Post(prefix+"licenses/{id}/renew/", h.renew)
		r.Delete(prefix+"licenses/{id}/", h.revoke)
	})
}

// moment is now to the microsecond, as Postgres keeps it, so a licence reads back as it was signed.
func (h *Handler) moment() time.Time { return h.now().UTC().Truncate(time.Microsecond) }

// premiumEnds is when the signed-in learner's Premium ends, or false when they hold none.
func (h *Handler) premiumEnds(r *http.Request) (time.Time, bool, error) {
	user := identity.UserFrom(r.Context())
	if user.Role != student {
		return time.Time{}, false, nil
	}
	sub, err := h.plans.PersonSubscription(r.Context(), "learner", user.ID)
	if err != nil {
		return time.Time{}, false, fmt.Errorf("learner plan: %w", err)
	}
	end, ok := PremiumUntil(sub, h.now())
	return end, ok, nil
}

// needPremium is when the learner's Premium ends, writing 403 when they hold none.
func (h *Handler) needPremium(w http.ResponseWriter, r *http.Request) (time.Time, bool) {
	end, ok, err := h.premiumEnds(r)
	if err != nil {
		serverError(w, err)
		return time.Time{}, false
	}
	if !ok {
		httpx.WriteError(w, http.StatusForbidden, "premium_required", "Saving books to read offline is part of Premium.")
		return time.Time{}, false
	}
	return end, true
}

func (h *Handler) status(w http.ResponseWriter, r *http.Request) {
	out := map[string]any{"enabled": h.settings.Enabled, "eligible": false, "premium_until": nil, "max_hours": int(MaxOffline.Hours()), "max_devices": MaxDevices, "devices": 0}
	if !h.settings.Enabled {
		out["reason"] = "off"
		httpx.WriteJSON(w, http.StatusOK, out)
		return
	}
	end, ok, err := h.premiumEnds(r)
	if err != nil {
		serverError(w, err)
		return
	}
	switch {
	case identity.UserFrom(r.Context()).Role != student:
		out["reason"] = "learners_only"
	case !ok:
		out["reason"] = "premium_required"
	default:
		devices, err := h.store.devices(r.Context(), identity.UserFrom(r.Context()).ID)
		if err != nil {
			serverError(w, err)
			return
		}
		out["eligible"], out["reason"], out["premium_until"], out["devices"] = true, "premium", stamp(end), len(devices)
	}
	httpx.WriteJSON(w, http.StatusOK, out)
}

func (h *Handler) devices(w http.ResponseWriter, r *http.Request) {
	rows, err := h.store.devices(r.Context(), identity.UserFrom(r.Context()).ID)
	if err != nil {
		serverError(w, err)
		return
	}
	writeList(w, rows)
}

func (h *Handler) addDevice(w http.ResponseWriter, r *http.Request) {
	if _, ok := h.needPremium(w, r); !ok {
		return
	}
	var in struct {
		Name      string `json:"name"`
		Platform  string `json:"platform"`
		PublicKey string `json:"public_key"`
	}
	err := httpx.DecodeJSON(r, &in)
	name := strings.TrimSpace(in.Name)
	key, kerr := base64.StdEncoding.DecodeString(in.PublicKey)
	if err != nil || name == "" || utf8.RuneCountInString(name) > maxName || !platforms[in.Platform] || kerr != nil || len(key) != keyBytes {
		badRequest(w, fmt.Sprintf("Send the device's name (up to %d characters), its platform (ios or android) and its 32-byte public key in base64.", maxName))
		return
	}
	d, created, err := h.store.addDevice(r.Context(), identity.UserFrom(r.Context()).ID, name, in.Platform, in.PublicKey)
	switch {
	case errors.Is(err, errFull):
		httpx.WriteError(w, http.StatusConflict, "full", fmt.Sprintf("Books can be saved on up to %d devices. Remove one to add this one.", MaxDevices))
	case err != nil:
		serverError(w, err)
	case created:
		httpx.WriteJSON(w, http.StatusCreated, d)
	default:
		httpx.WriteJSON(w, http.StatusOK, d)
	}
}

func (h *Handler) removeDevice(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	switch err := h.store.removeDevice(r.Context(), identity.UserFrom(r.Context()).ID, id); {
	case errors.Is(err, errNotFound):
		notFound(w)
	case err != nil:
		serverError(w, err)
	default:
		w.WriteHeader(http.StatusNoContent)
	}
}

func (h *Handler) licenses(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	user := identity.UserFrom(r.Context()).ID
	if _, err := h.store.device(r.Context(), user, id); err != nil {
		writeLookupError(w, err)
		return
	}
	rows, err := h.store.licenses(r.Context(), user, id, h.moment())
	if err != nil {
		serverError(w, err)
		return
	}
	writeList(w, rows)
}

func (h *Handler) issue(w http.ResponseWriter, r *http.Request) {
	ends, ok := h.needPremium(w, r)
	if !ok {
		return
	}
	var in struct {
		Device string `json:"device"`
		Item   string `json:"item"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || in.Device == "" || in.Item == "" {
		badRequest(w, "Send the device and the book.")
		return
	}
	user := identity.UserFrom(r.Context())
	device, err := parseID(in.Device)
	if err != nil {
		notFound(w)
		return
	}
	if _, err := h.store.device(r.Context(), user.ID, device); err != nil {
		writeLookupError(w, err)
		return
	}
	book, err := h.books.OfflineBook(r.Context(), user.ID, user.Role, in.Item)
	switch {
	case errors.Is(err, library.ErrNotFound):
		notFound(w)
		return
	case errors.Is(err, library.ErrNoFile):
		httpx.WriteError(w, http.StatusConflict, "no_file", "Only a book Maple holds can be saved to read offline.")
		return
	case err != nil:
		serverError(w, err)
		return
	}
	item, _ := parseID(in.Item)
	now := h.moment()
	lic, created, err := h.store.issue(r.Context(), user.ID, device, item, book.SHA256, now, Expiry(now, ends))
	if err != nil {
		serverError(w, err)
		return
	}
	if lic.Token, err = sign(h.settings.Key, claimsOf(user.ID, lic)); err != nil {
		serverError(w, err)
		return
	}
	code := http.StatusOK
	if created {
		code = http.StatusCreated
	}
	httpx.WriteJSON(w, code, lic)
}

// renewOne renews one of the learner's licences at now, checking the book is still theirs to save.
func (h *Handler) renewOne(r *http.Request, user identity.User, id pgtype.UUID, now, ends time.Time) (License, error) {
	held, err := h.store.license(r.Context(), user.ID, id, now)
	if err != nil {
		return License{}, err
	}
	book, err := h.books.OfflineBook(r.Context(), user.ID, user.Role, held.Item)
	if errors.Is(err, library.ErrNotFound) || errors.Is(err, library.ErrNoFile) {
		// The book is gone or no longer theirs: the saved copy stops opening.
		if rerr := h.store.revoke(r.Context(), user.ID, id, "unavailable"); rerr != nil {
			return License{}, rerr
		}
		return License{}, errNotFound
	}
	if err != nil {
		return License{}, err
	}
	lic, err := h.store.renew(r.Context(), user.ID, id, book.SHA256, now, Expiry(now, ends))
	if err != nil {
		return License{}, err
	}
	changed := book.SHA256 != held.Package
	lic.PackageChanged = &changed
	if lic.Token, err = sign(h.settings.Key, claimsOf(user.ID, lic)); err != nil {
		return License{}, err
	}
	return lic, nil
}

func (h *Handler) renew(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	ends, ok := h.needPremium(w, r)
	if !ok {
		return
	}
	lic, err := h.renewOne(r, identity.UserFrom(r.Context()), id, h.moment(), ends)
	if err != nil {
		writeLookupError(w, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, lic)
}

// renewDevice renews every licence on a device in one deliberate tap.
func (h *Handler) renewDevice(w http.ResponseWriter, r *http.Request) {
	device, ok := pathID(w, r)
	if !ok {
		return
	}
	ends, ok := h.needPremium(w, r)
	if !ok {
		return
	}
	user := identity.UserFrom(r.Context())
	if _, err := h.store.device(r.Context(), user.ID, device); err != nil {
		writeLookupError(w, err)
		return
	}
	now := h.moment()
	held, err := h.store.licenses(r.Context(), user.ID, device, now)
	if err != nil {
		serverError(w, err)
		return
	}
	out := make([]License, 0, len(held))
	for _, l := range held {
		id, _ := parseID(l.ID)
		lic, err := h.renewOne(r, user, id, now, ends)
		if errors.Is(err, errNotFound) {
			continue
		}
		if err != nil {
			serverError(w, err)
			return
		}
		out = append(out, lic)
	}
	writeList(w, out)
}

func (h *Handler) revoke(w http.ResponseWriter, r *http.Request) {
	id, ok := pathID(w, r)
	if !ok {
		return
	}
	switch err := h.store.revoke(r.Context(), identity.UserFrom(r.Context()).ID, id, "removed"); {
	case errors.Is(err, errNotFound):
		notFound(w)
	case err != nil:
		serverError(w, err)
	default:
		w.WriteHeader(http.StatusNoContent)
	}
}

func claimsOf(user int64, l License) Claims {
	return Claims{Version: tokenShape, License: l.ID, User: user, Device: l.Device, Item: l.Item, Package: l.Package, IssuedAt: l.IssuedAt, ExpiresAt: l.ExpiresAt}
}

// ---- http helpers -------------------------------------------------------------

func writeList[T any](w http.ResponseWriter, rows []T) {
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"count": len(rows), "next": nil, "previous": nil, "results": rows})
}

func badRequest(w http.ResponseWriter, msg string) {
	httpx.WriteError(w, http.StatusBadRequest, "invalid", msg)
}

func notFound(w http.ResponseWriter) {
	httpx.WriteError(w, http.StatusNotFound, "not_found", "Not found.")
}

func serverError(w http.ResponseWriter, err error) {
	slog.Error("offline", "err", err)
	httpx.WriteError(w, http.StatusInternalServerError, "server_error", "Something went wrong. Please try again.")
}

func writeLookupError(w http.ResponseWriter, err error) {
	if errors.Is(err, errNotFound) {
		notFound(w)
		return
	}
	serverError(w, err)
}

func parseID(raw string) (pgtype.UUID, error) {
	var id pgtype.UUID
	if err := id.Scan(raw); err != nil {
		return pgtype.UUID{}, fmt.Errorf("offline: bad id: %w", err)
	}
	return id, nil
}

// pathID is the id in the path, writing 404 when it isn't one.
func pathID(w http.ResponseWriter, r *http.Request) (pgtype.UUID, bool) {
	id, err := parseID(chi.URLParam(r, "id"))
	if err != nil {
		notFound(w)
		return pgtype.UUID{}, false
	}
	return id, true
}

func uuidString(id pgtype.UUID) string {
	b := id.Bytes
	return fmt.Sprintf("%x-%x-%x-%x-%x", b[0:4], b[4:6], b[6:8], b[8:10], b[10:16])
}

func ts(t time.Time) pgtype.Timestamptz { return pgtype.Timestamptz{Time: t, Valid: true} }

// ---- store --------------------------------------------------------------------

// PostgresStore keeps devices and licences.
type PostgresStore struct {
	pool *pgxpool.Pool
	q    *dbgen.Queries
}

func NewPostgresStore(pool *pgxpool.Pool) *PostgresStore {
	return &PostgresStore{pool: pool, q: dbgen.New(pool)}
}

func toDevice(id pgtype.UUID, name, platform string, created, seen pgtype.Timestamptz) Device {
	return Device{ID: uuidString(id), Name: name, Platform: platform, CreatedAt: stamp(created.Time), LastSeenAt: stamp(seen.Time)}
}

func toLicense(id, device, item pgtype.UUID, title, pkg string, issued, renewed, expires pgtype.Timestamptz, now time.Time) License {
	l := License{ID: uuidString(id), Device: uuidString(device), Item: uuidString(item), Title: title, Package: pkg,
		IssuedAt: stamp(issued.Time), ExpiresAt: stamp(expires.Time), State: "active"}
	if renewed.Valid {
		s := stamp(renewed.Time)
		l.RenewedAt = &s
	}
	if !now.Before(expires.Time) {
		l.State = "expired"
	}
	return l
}

func (s *PostgresStore) devices(ctx context.Context, user int64) ([]Device, error) {
	rows, err := s.q.OfflineDevices(ctx, user)
	if err != nil {
		return nil, fmt.Errorf("list devices: %w", err)
	}
	out := make([]Device, 0, len(rows))
	for _, d := range rows {
		out = append(out, toDevice(d.ID, d.Name, d.Platform, d.CreatedAt, d.LastSeenAt))
	}
	return out, nil
}

// device is one of a person's devices still in use, marked seen now.
func (s *PostgresStore) device(ctx context.Context, user int64, id pgtype.UUID) (Device, error) {
	d, err := s.q.TouchOfflineDevice(ctx, dbgen.TouchOfflineDeviceParams{ID: id, UserID: user})
	if errors.Is(err, pgx.ErrNoRows) {
		return Device{}, errNotFound
	}
	if err != nil {
		return Device{}, fmt.Errorf("get device: %w", err)
	}
	return toDevice(d.ID, d.Name, d.Platform, d.CreatedAt, d.LastSeenAt), nil
}

// addDevice registers a device, or gives back the one already registered with the same key.
func (s *PostgresStore) addDevice(ctx context.Context, user int64, name, platform, key string) (Device, bool, error) {
	known, err := s.q.OfflineDeviceByKey(ctx, dbgen.OfflineDeviceByKeyParams{UserID: user, PublicKey: key})
	if err == nil {
		return toDevice(known.ID, known.Name, known.Platform, known.CreatedAt, known.LastSeenAt), false, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return Device{}, false, fmt.Errorf("find device: %w", err)
	}
	d, err := s.q.AddOfflineDevice(ctx, dbgen.AddOfflineDeviceParams{UserID: user, Name: name, Platform: platform, PublicKey: key, MaxDevices: MaxDevices})
	if errors.Is(err, pgx.ErrNoRows) {
		return Device{}, false, errFull
	}
	if err != nil {
		return Device{}, false, fmt.Errorf("add device: %w", err)
	}
	return toDevice(d.ID, d.Name, d.Platform, d.CreatedAt, d.LastSeenAt), true, nil
}

// inTx runs fn in one transaction, so a licence and the record of what happened to it change together.
func (s *PostgresStore) inTx(ctx context.Context, fn func(q *dbgen.Queries) error) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := fn(dbgen.New(tx)); err != nil {
		return err
	}
	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit: %w", err)
	}
	return nil
}

func event(ctx context.Context, q *dbgen.Queries, license pgtype.UUID, kind string, expires pgtype.Timestamptz) error {
	if err := q.AddOfflineLicenseEvent(ctx, dbgen.AddOfflineLicenseEventParams{LicenseID: license, Kind: kind, ExpiresAt: expires}); err != nil {
		return fmt.Errorf("record %s: %w", kind, err)
	}
	return nil
}

// removeDevice stops a device saving books and revokes every licence on it.
func (s *PostgresStore) removeDevice(ctx context.Context, user int64, id pgtype.UUID) error {
	return s.inTx(ctx, func(q *dbgen.Queries) error {
		gone, err := q.RemoveOfflineDevice(ctx, dbgen.RemoveOfflineDeviceParams{ID: id, UserID: user})
		if err != nil {
			return fmt.Errorf("remove device: %w", err)
		}
		if gone == 0 {
			return errNotFound
		}
		revoked, err := q.RevokeDeviceLicenses(ctx, dbgen.RevokeDeviceLicensesParams{DeviceID: id, Reason: pgtype.Text{String: "device_removed", Valid: true}})
		if err != nil {
			return fmt.Errorf("revoke device licences: %w", err)
		}
		for _, l := range revoked {
			if err := event(ctx, q, l, "revoked", pgtype.Timestamptz{}); err != nil {
				return err
			}
		}
		return nil
	})
}

func (s *PostgresStore) licenses(ctx context.Context, user int64, device pgtype.UUID, now time.Time) ([]License, error) {
	rows, err := s.q.OfflineLicenses(ctx, dbgen.OfflineLicensesParams{DeviceID: device, UserID: user})
	if err != nil {
		return nil, fmt.Errorf("list licences: %w", err)
	}
	out := make([]License, 0, len(rows))
	for _, l := range rows {
		out = append(out, toLicense(l.ID, device, l.ItemID, l.Title, l.PackageSha, l.IssuedAt, l.RenewedAt, l.ExpiresAt, now))
	}
	return out, nil
}

func (s *PostgresStore) license(ctx context.Context, user int64, id pgtype.UUID, now time.Time) (License, error) {
	l, err := s.q.OfflineLicense(ctx, dbgen.OfflineLicenseParams{ID: id, UserID: user})
	if errors.Is(err, pgx.ErrNoRows) {
		return License{}, errNotFound
	}
	if err != nil {
		return License{}, fmt.Errorf("get licence: %w", err)
	}
	return toLicense(l.ID, l.DeviceID, l.ItemID, l.Title, l.PackageSha, l.IssuedAt, l.RenewedAt, l.ExpiresAt, now), nil
}

// issue gives a licence for a book on a device, or the one already held there, unchanged: saving a book
// again never adds days.
func (s *PostgresStore) issue(ctx context.Context, user int64, device, item pgtype.UUID, pkg string, now, expires time.Time) (License, bool, error) {
	created := false
	err := s.inTx(ctx, func(q *dbgen.Queries) error {
		id, err := q.IssueOfflineLicense(ctx, dbgen.IssueOfflineLicenseParams{UserID: user, DeviceID: device, ItemID: item, PackageSha: pkg, IssuedAt: ts(now), ExpiresAt: ts(expires)})
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		if err != nil {
			return fmt.Errorf("issue licence: %w", err)
		}
		created = true
		return event(ctx, q, id, "issued", ts(expires))
	})
	if err != nil {
		return License{}, false, err
	}
	l, err := s.q.HeldOfflineLicense(ctx, dbgen.HeldOfflineLicenseParams{DeviceID: device, ItemID: item})
	if err != nil {
		return License{}, false, fmt.Errorf("held licence: %w", err)
	}
	return toLicense(l.ID, device, l.ItemID, l.Title, l.PackageSha, l.IssuedAt, l.RenewedAt, l.ExpiresAt, now), created, nil
}

func (s *PostgresStore) renew(ctx context.Context, user int64, id pgtype.UUID, pkg string, now, expires time.Time) (License, error) {
	err := s.inTx(ctx, func(q *dbgen.Queries) error {
		n, err := q.RenewOfflineLicense(ctx, dbgen.RenewOfflineLicenseParams{ID: id, UserID: user, PackageSha: pkg, RenewedAt: ts(now), ExpiresAt: ts(expires)})
		if err != nil {
			return fmt.Errorf("renew licence: %w", err)
		}
		if n == 0 {
			return errNotFound
		}
		return event(ctx, q, id, "renewed", ts(expires))
	})
	if err != nil {
		return License{}, err
	}
	return s.license(ctx, user, id, now)
}

func (s *PostgresStore) revoke(ctx context.Context, user int64, id pgtype.UUID, reason string) error {
	return s.inTx(ctx, func(q *dbgen.Queries) error {
		n, err := q.RevokeOfflineLicense(ctx, dbgen.RevokeOfflineLicenseParams{ID: id, UserID: user, Reason: pgtype.Text{String: reason, Valid: true}})
		if err != nil {
			return fmt.Errorf("revoke licence: %w", err)
		}
		if n == 0 {
			return errNotFound
		}
		return event(ctx, q, id, "revoked", pgtype.Timestamptz{})
	})
}
