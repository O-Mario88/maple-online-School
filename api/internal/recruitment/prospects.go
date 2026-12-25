package recruitment

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/inbox"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

const maxInvited = 50

var (
	errNotProspect = errors.New("recruitment: not a prospect")
	errUnlisted    = errors.New("recruitment: school not listed")
)

// prospect is a learner who took a step towards the school. Edwin asked for them to be named (19 Dec 2026). Opening
// the profile names nobody, no contact detail is given, and another school's learner is named only once they apply.
type prospect struct {
	Learner int64  `json:"learner"`
	Name    string `json:"name"`
	// Context is independent, overseas, returning (was at a school) or school (at another one).
	Context string `json:"context"`
	// Interest is what they applied for, the exam they would sit at the school, or their class.
	Interest string `json:"interest"`
	// Stage is discovery (saved the school), engaged (sent it an exam application), ready (started an admission
	// application) or applied (sent it).
	Stage        string     `json:"stage"`
	LastActivity time.Time  `json:"last_activity"`
	InvitedAt    *time.Time `json:"invited_at"`
	Application  *int64     `json:"application"`
	// Shared is what the learner agreed to give the school, once they applied.
	Shared json.RawMessage `json:"shared"`
}

// offer is a learner offered a place, whose enrolment the school has yet to confirm.
type offer struct {
	ID          int64           `json:"id"`
	Learner     int64           `json:"learner"`
	Name        string          `json:"name"`
	ApplyingFor string          `json:"applying_for"`
	OfferedAt   time.Time       `json:"offered_at"`
	Shared      json.RawMessage `json:"shared"`
}

// prospectsSQL lists the school's prospects at the furthest step each has taken.
const prospectsSQL = `WITH steps AS (
	SELECT user_id AS learner, 1 AS step, created_at AS at, '' AS interest, NULL::bigint AS app
	  FROM network_saves WHERE school_id = $1
	UNION ALL
	SELECT learner_id, 2, submitted_at, exam_code || ' ' || exam_year, NULL
	  FROM exam_registration_applications WHERE school_id = $1 AND submitted_at IS NOT NULL AND status <> 'withdrawn'
	UNION ALL
	SELECT user_id, CASE status WHEN 'started' THEN 3 ELSE 4 END, COALESCE(submitted_at, started_at), COALESCE(shared->>'applying_for', ''), id
	  FROM network_applications WHERE school_id = $1 AND status IN ('started', 'submitted')
), people AS (
	SELECT learner, max(step) AS step, max(at) AS at, max(app) AS app,
	       COALESCE((array_agg(interest ORDER BY step DESC) FILTER (WHERE interest <> ''))[1], '') AS interest
	  FROM steps GROUP BY learner
), placed AS (
	SELECT p.*, u.full_name, u.country_code,
	       EXISTS (SELECT 1 FROM institutions_institutionmembership m WHERE m.user_id = p.learner AND m.role = 'student'
	                 AND m.status = 'active' AND m.institution_id <> $1) AS elsewhere,
	       EXISTS (SELECT 1 FROM institutions_institutionmembership m WHERE m.user_id = p.learner AND m.role = 'student'
	                 AND m.status NOT IN ('active', 'pending')) AS was_at_school
	  FROM people p JOIN accounts_user u ON u.id = p.learner AND u.is_active AND u.role = 'student'
	 WHERE NOT EXISTS (SELECT 1 FROM institutions_institutionmembership m WHERE m.user_id = p.learner AND m.role = 'student'
	                     AND m.status = 'active' AND m.institution_id = $1)
	   AND NOT EXISTS (SELECT 1 FROM network_applications a WHERE a.user_id = p.learner AND a.school_id = $1
	                     AND a.status IN ('admitted', 'declined', 'enrolled'))
)
SELECT p.learner,
       COALESCE(NULLIF(btrim(concat_ws(' ', a.shared->'applicant'->>'first', a.shared->'applicant'->>'last')), ''), p.full_name),
       CASE WHEN p.elsewhere THEN 'school' WHEN p.was_at_school THEN 'returning'
            WHEN p.country_code <> i.country_code THEN 'overseas' ELSE 'independent' END,
       COALESCE(NULLIF(p.interest, ''), c.name, ''),
       (ARRAY['discovery', 'engaged', 'ready', 'applied'])[p.step], p.at, v.invited_at, p.app, a.shared
  FROM placed p
  JOIN institutions_institution i ON i.id = $1
  LEFT JOIN network_applications a ON a.id = p.app AND a.status = 'submitted'
  LEFT JOIN account_setups s ON s.account_id = p.learner
  LEFT JOIN curriculum_classlevel c ON c.id = s.class_level_id
  LEFT JOIN school_prospect_invitations v ON v.school_id = $1 AND v.learner_id = p.learner AND v.intake_year = $2
 WHERE (p.step = 4 OR NOT p.elsewhere) AND ($3::bigint[] IS NULL OR p.learner = ANY($3))
 ORDER BY p.at DESC, p.learner DESC LIMIT $4`

func prospectsAmong(ctx context.Context, tx pgx.Tx, school int64, at time.Time, among []int64) ([]prospect, error) {
	rows, err := tx.Query(ctx, prospectsSQL, school, at.Year(), among, listLimit)
	if err != nil {
		return nil, fmt.Errorf("prospects: %w", err)
	}
	out, err := pgx.CollectRows(rows, pgx.RowToStructByPos[prospect])
	if err != nil {
		return nil, fmt.Errorf("prospects: %w", err)
	}
	return append([]prospect{}, out...), nil
}

func prospects(ctx context.Context, tx pgx.Tx, school int64, at time.Time) ([]prospect, error) {
	return prospectsAmong(ctx, tx, school, at, nil)
}

func offers(ctx context.Context, tx pgx.Tx, school int64) ([]offer, error) {
	rows, err := tx.Query(ctx, `SELECT a.id, a.user_id, btrim(concat_ws(' ', a.shared->'applicant'->>'first', a.shared->'applicant'->>'last')),
		COALESCE(a.shared->>'applying_for', ''), a.decided_at, a.shared
		FROM network_applications a WHERE a.school_id = $1 AND a.status = 'admitted' ORDER BY a.decided_at DESC, a.id DESC LIMIT $2`, school, listLimit)
	if err != nil {
		return nil, fmt.Errorf("offers: %w", err)
	}
	out, err := pgx.CollectRows(rows, pgx.RowToStructByPos[offer])
	if err != nil {
		return nil, fmt.Errorf("offers: %w", err)
	}
	return append([]offer{}, out...), nil
}

// invite asks prospects to apply, through a notice from Maple to each and their family: once an intake year.
func (h *Handler) invite(w http.ResponseWriter, r *http.Request) {
	school, ok := h.school(w, r)
	if !ok {
		return
	}
	var in struct {
		Learners []int64 `json:"learners"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "The request couldn't be read.")
		return
	}
	slices.Sort(in.Learners)
	learners := slices.Compact(in.Learners)
	if len(learners) == 0 || len(learners) > maxInvited {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", fmt.Sprintf("Choose between 1 and %d learners to invite.", maxInvited))
		return
	}
	ctx := r.Context()
	now := time.Now()
	invited := 0
	err := pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		name, err := listedName(ctx, tx, school)
		if err != nil {
			return err
		}
		found, err := prospectsAmong(ctx, tx, school, now, learners)
		if err != nil {
			return err
		}
		if len(found) != len(learners) || slices.ContainsFunc(found, func(p prospect) bool { return p.Stage == "applied" }) {
			return errNotProspect
		}
		for _, l := range learners {
			sent, err := inviteOne(ctx, tx, school, l, now, name)
			if err != nil {
				return err
			}
			if sent {
				invited++
			}
		}
		return nil
	})
	if err != nil {
		fail(w, r, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"invited": invited})
}

// listedName is the school's name, when learners can find and apply to it.
func listedName(ctx context.Context, tx pgx.Tx, school int64) (string, error) {
	var name string
	err := tx.QueryRow(ctx, `SELECT i.name FROM network_profiles p JOIN institutions_institution i ON i.id = p.school_id
		WHERE p.school_id = $1 AND p.verified_at IS NOT NULL AND p.published_at IS NOT NULL`, school).Scan(&name)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", errUnlisted
	}
	if err != nil {
		return "", fmt.Errorf("listing: %w", err)
	}
	return name, nil
}

func inviteOne(ctx context.Context, tx pgx.Tx, school, learner int64, now time.Time, name string) (bool, error) {
	tag, err := tx.Exec(ctx, `INSERT INTO school_prospect_invitations (school_id, learner_id, intake_year, invited_by)
		VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING`, school, learner, now.Year(), identity.UserFrom(ctx).ID)
	if err != nil {
		return false, fmt.Errorf("invitation: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return false, nil
	}
	err = inbox.NotifyFamily(ctx, dbgen.New(tx), learner, inbox.Note{Kind: noteKind, Title: name + " invites you to apply",
		Body: "You showed an interest in the school, and it would like you to apply for admission. Applying is your choice, and the school hasn't been given your contact details.",
		Link: fmt.Sprintf("/learn/apply?school=%d", school)})
	if err != nil {
		return false, fmt.Errorf("invitation notice: %w", err)
	}
	return true, nil
}
