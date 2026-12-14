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

// ownPicture checks that the picture was uploaded by the person sending it, as an image.
func ownPicture(ctx context.Context, tx pgx.Tx, media string, user int64) error {
	var ok bool
	err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM media_files WHERE id::text = $1 AND owner_id = $2
		AND content_type LIKE 'image/%')`, media, user).Scan(&ok)
	if err != nil {
		return fmt.Errorf("the picture: %w", err)
	}
	if !ok {
		return invalid("Upload the picture first, then send it.")
	}
	return nil
}

type resultsBody struct {
	Exam     string `json:"exam"`
	Year     int    `json:"year"`
	PassRate int    `json:"pass_rate"`
	Source   string `json:"source"`
	Media    string `json:"media"`
}

// submitResults sends exam results, with a picture of the official results, for Maple to check.
func (h *Handler) submitResults(w http.ResponseWriter, r *http.Request) {
	var b resultsBody
	if err := httpx.DecodeJSON(r, &b); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Send the exam, year, pass rate, source and a picture of the results.")
		return
	}
	b.Exam, b.Source = strings.TrimSpace(b.Exam), strings.TrimSpace(b.Source)
	thisYear := time.Now().In(kampala).Year()
	switch {
	case b.Exam == "" || len(b.Exam) > 40:
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Name the exam, such as UCE.")
		return
	case b.Year < firstYear || b.Year > thisYear:
		httpx.WriteError(w, http.StatusBadRequest, "invalid", fmt.Sprintf("Give a year between %d and %d.", firstYear, thisYear))
		return
	case b.PassRate < 0 || b.PassRate > 100:
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Give the pass rate as a percentage from 0 to 100.")
		return
	case b.Source == "" || len(b.Source) > shortText:
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Say where the results come from, such as UNEB UCE 2026 results.")
		return
	}
	h.submit(w, r, b.Media, `INSERT INTO network_result_submissions (school_id, exam, year, pass_rate, source, evidence, submitted_by)
		VALUES ($1, $3, $4, $5, $6, $2::uuid, $7)`, b.Exam, b.Year, b.PassRate, b.Source)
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
	h.submit(w, r, b.Media, `INSERT INTO network_photo_submissions (school_id, photo, submitted_by) VALUES ($1, $2::uuid, $3)`)
}

// submit stores a submission for Maple: insert gets the school, the picture, then extra, then the sender.
func (h *Handler) submit(w http.ResponseWriter, r *http.Request, media, insert string, extra ...any) {
	school, ok := h.school(w, r)
	if !ok {
		return
	}
	user := identity.UserFrom(r.Context()).ID
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		if err := ownPicture(r.Context(), tx, media, user); err != nil {
			return err
		}
		args := append(append([]any{school, media}, extra...), user)
		if _, err := tx.Exec(r.Context(), insert, args...); err != nil {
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
