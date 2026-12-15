package schoolperm

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

// systemSettings are the Settings page's System Settings rows: the school's own record of how it runs.
type systemSettings struct {
	Languages     []string `json:"languages"`
	TimeZone      string   `json:"time_zone"`
	TimeZoneLabel string   `json:"time_zone_label"`
	// RetentionYears is the school's stated policy; Maple doesn't delete records on it.
	RetentionYears int `json:"retention_years"`
}

// timeZones are the zones a school may read its dates in, with how the page names them.
var timeZones = map[string]string{
	"Africa/Kampala":       "East Africa Time (UTC+3)",
	"Africa/Nairobi":       "East Africa Time (UTC+3)",
	"Africa/Dar_es_Salaam": "East Africa Time (UTC+3)",
	"Africa/Kigali":        "Central Africa Time (UTC+2)",
}

const (
	maxLanguages    = 10
	maxLanguageLen  = 40
	maxRetainYears  = 50
	defaultTimeZone = "Africa/Kampala"
)

func (h *Handler) system(ctx context.Context, school int64) (systemSettings, error) {
	s := systemSettings{Languages: []string{}, TimeZone: defaultTimeZone, RetentionYears: 7}
	err := h.pool.QueryRow(ctx, `SELECT languages, time_zone, retention_years FROM school_system_settings WHERE school_id = $1`, school).
		Scan(&s.Languages, &s.TimeZone, &s.RetentionYears)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return s, fmt.Errorf("system settings: %w", err)
	}
	s.TimeZoneLabel = timeZones[s.TimeZone]
	return s, nil
}

// validSystem checks and tidies what the school sent; it answers why when it can't be saved.
func validSystem(s systemSettings) (systemSettings, string) {
	langs := make([]string, 0, len(s.Languages))
	for _, l := range s.Languages {
		l = strings.TrimSpace(l)
		if l == "" || len([]rune(l)) > maxLanguageLen {
			return s, "Name each language in up to " + strconv.Itoa(maxLanguageLen) + " letters."
		}
		if !slices.Contains(langs, l) {
			langs = append(langs, l)
		}
	}
	if len(langs) > maxLanguages {
		return s, "List up to " + strconv.Itoa(maxLanguages) + " languages."
	}
	if _, ok := timeZones[s.TimeZone]; !ok {
		return s, "Choose one of the time zones Maple offers."
	}
	if s.RetentionYears < 1 || s.RetentionYears > maxRetainYears {
		return s, "Keep records for 1 to " + strconv.Itoa(maxRetainYears) + " years."
	}
	s.Languages = langs
	s.TimeZoneLabel = timeZones[s.TimeZone]
	return s, ""
}

func (h *Handler) setSystem(w http.ResponseWriter, r *http.Request) {
	school, ok := h.leads(w, r)
	if !ok {
		return
	}
	var req systemSettings
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", err.Error())
		return
	}
	s, bad := validSystem(req)
	if bad != "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", bad)
		return
	}
	ctx := r.Context()
	user := identity.UserFrom(ctx).ID
	err := pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `INSERT INTO school_system_settings (school_id, languages, time_zone, retention_years, updated_by)
			VALUES ($1, $2, $3, $4, $5)
			ON CONFLICT (school_id) DO UPDATE SET languages = EXCLUDED.languages, time_zone = EXCLUDED.time_zone,
				retention_years = EXCLUDED.retention_years, updated_by = EXCLUDED.updated_by, updated_at = now()`,
			school, s.Languages, s.TimeZone, s.RetentionYears, user); err != nil {
			return fmt.Errorf("save system settings: %w", err)
		}
		return RecordIn(ctx, tx, Entry{School: school, User: user, Kind: "settings", Action: "Changed system settings",
			Detail: systemDetail(s), IP: clientIP(r)})
	})
	if err != nil {
		serverError(w, "system settings", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, s)
}

func systemDetail(s systemSettings) string {
	langs := "no languages"
	if len(s.Languages) > 0 {
		langs = strings.Join(s.Languages, ", ")
	}
	return fmt.Sprintf("%s; %s; records kept %d years", langs, s.TimeZoneLabel, s.RetentionYears)
}
