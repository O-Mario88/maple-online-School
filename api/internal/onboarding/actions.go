package onboarding

import (
	"context"
	"fmt"
	"net/http"
	"slices"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/institutions"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
	"github.com/O-Mario88/maple-online-School/api/internal/schoolprofile"
)

// planChoosers choose the school's plan, as they change it under Subscription & Billing.
var planChoosers = []string{"headteacher", "deputy"}

// tracks is the curriculum track Maple records for a school in each country it's open in.
var tracks = map[string]string{"UG": "uganda", "KE": "kenya", "RW": "rwanda"}

// saveProfile is step one: it creates the school when the person has none yet, then saves its details and branding
// on the school and in its School Profile draft.
func (h *Handler) saveProfile(w http.ResponseWriter, r *http.Request) {
	var f profileForm
	if err := httpx.DecodeJSON(r, &f); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", err.Error())
		return
	}
	ctx, user := r.Context(), identity.UserFrom(r.Context())
	var p Page
	err := pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		school, err := target(ctx, tx, user, f.School)
		if err != nil {
			return err
		}
		c, err := check(f)
		if err != nil {
			return err
		}
		for _, pic := range []*string{c.Logo, c.Banner} {
			if err := ownPicture(ctx, tx, pic, user.ID); err != nil {
				return err
			}
		}
		if school == 0 {
			if school, err = create(ctx, tx, user, c); err != nil {
				return err
			}
		}
		if err := saveSchool(ctx, tx, school, user.ID, c); err != nil {
			return err
		}
		if err := mark(ctx, tx, school, user.ID, `profile_done_at = now()`); err != nil {
			return err
		}
		p, err = h.load(ctx, tx, school, user)
		return err
	})
	if err != nil {
		answer(w, "profile", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, p)
}

// target is the school step one saves: the one asked for, which the person must lead, or else the first they lead.
// It is 0 when they lead none and may found one.
func target(ctx context.Context, tx pgx.Tx, user identity.User, asked int64) (int64, error) {
	schools, err := led(ctx, tx, user.ID)
	if err != nil {
		return 0, err
	}
	if asked != 0 {
		if !slices.Contains(schools, asked) {
			return 0, errNotLeader
		}
		return asked, nil
	}
	if len(schools) > 0 {
		return schools[0], nil
	}
	ok, err := mayCreate(ctx, tx, user)
	if err != nil {
		return 0, err
	}
	if !ok {
		return 0, forbidden("A school account Maple has verified sets up a new school. Ask Maple to verify your account, or ask your school's head to add you.")
	}
	return 0, nil
}

// ownPicture checks that a picture was uploaded by the person sending it, as an image; nil is no change.
func ownPicture(ctx context.Context, tx pgx.Tx, media *string, user int64) error {
	if media == nil || *media == "" {
		return nil
	}
	var ok bool
	err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM media_files WHERE id::text = $1 AND owner_id = $2
		AND content_type LIKE 'image/%')`, *media, user).Scan(&ok)
	if err != nil {
		return fmt.Errorf("the picture: %w", err)
	}
	if !ok {
		return invalid("Upload the picture first, then save.")
	}
	return nil
}

// create founds the school with the person as its headteacher. Only a school Maple's own team creates starts verified.
func create(ctx context.Context, tx pgx.Tx, user identity.User, c checked) (int64, error) {
	q := dbgen.New(tx)
	params := dbgen.CreateSchoolParams{Name: c.Name, CountryCode: c.code, CurriculumTrack: tracks[c.code], SchoolLevel: c.level}
	if user.Role == "admin" {
		params.Verified, params.VerifiedBy = true, pgtype.Int8{Int64: user.ID, Valid: true}
	}
	id, err := q.CreateSchool(ctx, params)
	if err != nil {
		return 0, fmt.Errorf("create the school: %w", err)
	}
	_, err = q.AddMembership(ctx, dbgen.AddMembershipParams{UserID: user.ID, InstitutionID: id, Role: "headteacher", Status: "active"})
	if err != nil {
		return 0, fmt.Errorf("add the founder: %w", err)
	}
	if user.Role == "admin" {
		return id, nil
	}
	return id, institutions.AskForCheck(ctx, q, user.ID, c.Name)
}

// saveSchool writes step one onto the school and into its School Profile draft. The country is set when the school
// is created: its books and taxes follow it, so only Maple moves a school to another country.
func saveSchool(ctx context.Context, tx pgx.Tx, school, user int64, c checked) error {
	var code, level string
	if err := tx.QueryRow(ctx, `SELECT country_code, school_level FROM institutions_institution WHERE id = $1 FOR UPDATE`, school).Scan(&code, &level); err != nil {
		return fmt.Errorf("the school's country: %w", err)
	}
	if code != c.code {
		return invalid(fmt.Sprintf("Your school is in %s. Ask Maple's team to move it to another country.", countryName(code)))
	}
	_, err := tx.Exec(ctx, `UPDATE institutions_institution SET name = $2, school_level = $3, motto = $4, primary_color = $5,
			secondary_color = $6, logo = COALESCE(NULLIF($7, ''), logo), banner = COALESCE(NULLIF($8, '')::uuid, banner)
		WHERE id = $1`, school, c.Name, c.level, c.Motto, c.Primary, c.Secondary, deref(c.Logo), deref(c.Banner))
	if err != nil {
		return fmt.Errorf("save the school: %w", err)
	}
	if err := saveCentreNumber(ctx, tx, school, user, c, level != c.level); err != nil {
		return err
	}
	return schoolprofile.SaveBasics(ctx, tx, school, user, schoolprofile.Basics{
		Name: c.Name, Type: c.Type, Country: c.Country, Town: c.City, Address: c.Address, Website: c.Website,
	})
}

func deref(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}

// mark records a step on the school's wizard; set is a fixed SQL assignment, its arguments from $3.
func mark(ctx context.Context, tx pgx.Tx, school, user int64, set string, args ...any) error {
	_, err := tx.Exec(ctx, `INSERT INTO school_onboarding (school_id, updated_by) VALUES ($1, $2) ON CONFLICT (school_id) DO NOTHING`,
		school, user)
	if err != nil {
		return fmt.Errorf("the wizard: %w", err)
	}
	if _, err := tx.Exec(ctx, `UPDATE school_onboarding SET `+set+`, updated_by = $2, updated_at = now() WHERE school_id = $1`,
		append([]any{school, user}, args...)...); err != nil {
		return fmt.Errorf("record the step: %w", err)
	}
	return nil
}

// step runs one of steps two to four for a school the person leads, answering with the page and what it means.
func (h *Handler) step(w http.ResponseWriter, r *http.Request, action string, body any, fn func(context.Context, pgx.Tx, int64, int64) (string, error)) {
	if err := httpx.DecodeJSON(r, body); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", err.Error())
		return
	}
	ctx, user := r.Context(), identity.UserFrom(r.Context())
	var p Page
	err := pgx.BeginFunc(ctx, h.pool, func(tx pgx.Tx) error {
		school, err := leading(ctx, tx, r)
		if err != nil {
			return err
		}
		detail, err := fn(ctx, tx, school, user.ID)
		if err != nil {
			return err
		}
		if p, err = h.load(ctx, tx, school, user); err != nil {
			return err
		}
		p.Detail = detail
		return nil
	})
	if err != nil {
		answer(w, action, err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, p)
}

// chooseCurriculum is step two. A template other than UNEB is a request: Maple sets it up with the school.
func (h *Handler) chooseCurriculum(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Curriculum string `json:"curriculum"`
	}
	h.step(w, r, "curriculum", &body, func(ctx context.Context, tx pgx.Tx, school, user int64) (string, error) {
		c, ok := curriculumNamed(body.Curriculum)
		if !ok {
			return "", invalid("Choose one of the curriculum templates shown.")
		}
		if !c.Ready {
			// D-21: a template Maple hasn't built would leave the school's classes on a curriculum nothing serves.
			return "", invalid(fmt.Sprintf("The %s template isn't ready yet. Choose a ready template; Maple will tell you when %s is.", c.Name, c.Name))
		}
		if err := mark(ctx, tx, school, user, `curriculum = $3, curriculum_done_at = now()`, c.Key); err != nil {
			return "", err
		}
		return fmt.Sprintf("Your school follows the %s template.", c.Name), nil
	})
}

// finishImport is step three, done once the school has imported what it means to (the roster import does the work).
func (h *Handler) finishImport(w http.ResponseWriter, r *http.Request) {
	var body struct{}
	h.step(w, r, "import", &body, func(ctx context.Context, tx pgx.Tx, school, user int64) (string, error) {
		return "", mark(ctx, tx, school, user, `import_done_at = now()`)
	})
}

// choosePlan is step four. It records the plan the school wants at today's version; Maple confirms it and sends the
// contract once it has verified the school, so nothing is charged here.
func (h *Handler) choosePlan(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Plan string `json:"plan"`
	}
	h.step(w, r, "plan", &body, func(ctx context.Context, tx pgx.Tx, school, user int64) (string, error) {
		var changer bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM institutions_institutionmembership
			WHERE institution_id = $1 AND user_id = $2 AND status = 'active' AND role = ANY($3))`, school, user, planChoosers).Scan(&changer); err != nil {
			return "", fmt.Errorf("the chooser's position: %w", err)
		}
		if !changer {
			return "", forbidden("The Principal or Deputy Head chooses the school's plan.")
		}
		var subscribed bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM access_subscriptions WHERE school_id = $1)`, school).Scan(&subscribed); err != nil {
			return "", fmt.Errorf("the school's subscription: %w", err)
		}
		if subscribed {
			return "", refusal{status: http.StatusConflict, code: "subscribed", detail: "Your school already has a Maple plan. Change it under Subscription & Billing."}
		}
		plans, err := currentPlans(ctx, tx)
		if err != nil {
			return "", err
		}
		i := slices.IndexFunc(plans, func(p Plan) bool { return p.Key == body.Plan })
		if i < 0 {
			return "", invalid("Choose one of the plans shown.")
		}
		plan := plans[i]
		if err := mark(ctx, tx, school, user, `plan_id = $3, plan_version = $4, plan_done_at = now()`, plan.Key, plan.version); err != nil {
			return "", err
		}
		return fmt.Sprintf("Maple will confirm %s and send the contract once it has verified your school. Nothing is charged until you sign.", plan.Name), nil
	})
}
