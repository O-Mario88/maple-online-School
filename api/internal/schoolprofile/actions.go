package schoolprofile

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

// pictures are the image types Maple stores.
var pictures = []string{"image/jpeg", "image/png", "image/webp"}

// kampala is the time zone the school's year and dates are read in.
var kampala = time.FixedZone("EAT", 3*60*60)

// readForm reads and tidies the form in the body.
func readForm(w http.ResponseWriter, r *http.Request) (Form, bool) {
	var f Form
	if err := httpx.DecodeJSON(r, &f); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the profile's form.")
		return f, false
	}
	f, err := tidy(f)
	if err != nil {
		answer(w, "read form", err)
		return f, false
	}
	return f, true
}

// change runs fn in a transaction and answers with the page as it then stands.
func (h *Handler) change(w http.ResponseWriter, r *http.Request, action string, fn func(context.Context, pgx.Tx, int64) error) {
	school, ok := h.school(w, r)
	if !ok {
		return
	}
	var page Page
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		if err := fn(r.Context(), tx, school); err != nil {
			return err
		}
		st, err := load(r.Context(), tx, school)
		page = st.page
		return err
	})
	if err != nil {
		answer(w, action, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, page)
}

// save keeps the form as the school's draft; the listing stays as it is until the school publishes.
func (h *Handler) save(w http.ResponseWriter, r *http.Request) {
	f, ok := readForm(w, r)
	if !ok {
		return
	}
	user := identity.UserFrom(r.Context()).ID
	h.change(w, r, "save", func(ctx context.Context, tx pgx.Tx, school int64) error {
		body, err := json.Marshal(f)
		if err != nil {
			return fmt.Errorf("the draft: %w", err)
		}
		_, err = tx.Exec(ctx, `INSERT INTO network_profile_drafts (school_id, form, saved_by) VALUES ($1, $2, $3)
			ON CONFLICT (school_id) DO UPDATE SET form = EXCLUDED.form, saved_by = EXCLUDED.saved_by, saved_at = now()`,
			school, body, user)
		if err != nil {
			return fmt.Errorf("save the draft: %w", err)
		}
		return nil
	})
}

// publish checks the form and writes it to the school's listing, clearing the draft.
func (h *Handler) publish(w http.ResponseWriter, r *http.Request) {
	f, ok := readForm(w, r)
	if !ok {
		return
	}
	h.change(w, r, "publish", func(ctx context.Context, tx pgx.Tx, school int64) error {
		st, err := load(ctx, tx, school)
		if err != nil {
			return err
		}
		if !st.page.Listed {
			return refusal{status: http.StatusConflict, code: "not_listed",
				detail: "Your school isn't on the School Network yet. Ask Maple to list it before publishing."}
		}
		f = keepMaples(f, st.listed)
		perf := st.page.Performance
		l, reasons := readyToPublish(f, st.page.PolicyAccepted, perf == nil || perf.Verified, time.Now().In(kampala))
		if len(reasons) > 0 {
			return invalid(strings.Join(reasons, " "))
		}
		return writeListing(ctx, tx, school, l)
	})
}

func writeListing(ctx context.Context, tx pgx.Tx, school int64, l listing) error {
	var lat, lng *float64
	if l.Map != nil {
		lat, lng = &l.Map.Lat, &l.Map.Lng
	}
	_, err := tx.Exec(ctx, `UPDATE network_profiles SET school_type = $2, ownership = $3, established = $4, registration = NULLIF($5, ''),
			blurb = $6, country = $7, district = $8, town = $9, address = $10, map_lat = $11, map_lng = $12, levels = $13,
			programs = $14, facilities = $15, admissions_opens = $16, admissions_deadline = $17, fee_min_ugx = $18,
			fee_max_ugx = $19, requirements = $20, contact_phone = NULLIF($21, ''), contact_email = NULLIF($22, ''),
			website = NULLIF($23, ''), published_at = now(), updated_at = now()
		WHERE school_id = $1`,
		school, l.Type, l.Ownership, l.year, l.Registration, l.Description, l.Country, l.District, l.Town, l.Address,
		lat, lng, l.Levels, l.Programs, l.Facilities, l.opens, l.deadline, l.feeMin, l.feeMax, l.Admissions.Requirements,
		l.Contact.Phone, l.Contact.Email, l.Contact.Website)
	if err != nil {
		return fmt.Errorf("publish the listing: %w", err)
	}
	if _, err := tx.Exec(ctx, `UPDATE network_exam_centres SET external = $2 WHERE school_id = $1`, school, l.External); err != nil {
		return fmt.Errorf("publish the exam centre: %w", err)
	}
	if _, err := tx.Exec(ctx, `UPDATE institutions_institution SET name = $2 WHERE id = $1`, school, l.Name); err != nil {
		var pg *pgconn.PgError
		if errors.As(err, &pg) && pg.Code == "23505" {
			return invalid("Another school on Maple already has that name.")
		}
		return fmt.Errorf("rename the school: %w", err)
	}
	if _, err := tx.Exec(ctx, `DELETE FROM network_profile_drafts WHERE school_id = $1`, school); err != nil {
		return fmt.Errorf("clear the draft: %w", err)
	}
	return nil
}

// ownFile checks that the file was uploaded by the person sending it, as one of kinds.
func ownFile(ctx context.Context, tx pgx.Tx, media string, user int64, kinds []string) error {
	var ok bool
	err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM media_files WHERE id::text = $1 AND owner_id = $2
		AND content_type = ANY($3))`, media, user, kinds).Scan(&ok)
	if err != nil {
		return fmt.Errorf("the file: %w", err)
	}
	if !ok {
		return invalid("Upload the file first, then send it.")
	}
	return nil
}

// submitPhoto sends a gallery photo for Maple to approve.
func (h *Handler) submitPhoto(w http.ResponseWriter, r *http.Request) {
	var b struct {
		Media string `json:"media"`
	}
	if err := httpx.DecodeJSON(r, &b); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the uploaded photo.")
		return
	}
	h.submit(w, r, b.Media, pictures, func(ctx context.Context, tx pgx.Tx, school, user int64) error {
		_, err := tx.Exec(ctx, `INSERT INTO network_photo_submissions (school_id, photo, submitted_by) VALUES ($1, $2::uuid, $3)`, school, b.Media, user)
		return err
	})
}

// submit stores a submission for Maple with its file, which must be one of kinds.
func (h *Handler) submit(w http.ResponseWriter, r *http.Request, media string, kinds []string, store func(ctx context.Context, tx pgx.Tx, school, user int64) error) {
	school, ok := h.school(w, r)
	if !ok {
		return
	}
	user := identity.UserFrom(r.Context()).ID
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		if err := ownFile(r.Context(), tx, media, user, kinds); err != nil {
			return err
		}
		if err := store(r.Context(), tx, school, user); err != nil {
			return fmt.Errorf("the submission: %w", err)
		}
		return nil
	})
	if err != nil {
		answer(w, "submit", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]string{"detail": "Sent to Maple. It appears on your profile once Maple has checked it."})
}
