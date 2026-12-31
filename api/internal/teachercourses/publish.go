package teachercourses

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"slices"
	"strings"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

const (
	minPrice = 1_000
	maxPrice = 10_000_000
	maxSlug  = 120
)

var (
	priceKinds   = []string{"free", "once", "monthly"}
	accessKinds  = []string{"lifetime", "term", "six_months"}
	enrolKinds   = []string{"anyone", "my_classes", "invite"}
	videoDone    = []int{0, 80, 100}
	certificates = []string{"all_modules", "final_quiz", "none"}
	notSlug      = regexp.MustCompile(`[^a-z0-9]+`)

	errNotReady = refusal{http.StatusConflict, "not_ready", "Choose the course's price before you publish."}
)

// unnamedCourse is the title a course starts with until its teacher gives it one.
const unnamedCourse = "New subject"

// missingSetup says what Subject Setup still needs before a course is checked, or nil when learners will know what it is
// and whom it is for. A course built for a class is for that class's curriculum, so it needs no other.
func missingSetup(ctx context.Context, tx pgx.Tx, c courseJSON) error {
	var class bool
	if err := tx.QueryRow(ctx, `SELECT class_level_id IS NOT NULL FROM teacher_courses WHERE id = $1`, c.ID).Scan(&class); err != nil {
		return fmt.Errorf("the course's class: %w", err)
	}
	missing := []string{}
	if t := strings.TrimSpace(c.Title); t == "" || strings.EqualFold(t, unnamedCourse) {
		missing = append(missing, "its title")
	}
	if strings.TrimSpace(c.Board) == "" && !class {
		missing = append(missing, "its curriculum")
	}
	if strings.TrimSpace(c.Subject) == "" {
		missing = append(missing, "its subject")
	}
	if len(missing) == 0 {
		return nil
	}
	list := missing[0]
	if n := len(missing); n > 1 {
		list = strings.Join(missing[:n-1], ", ") + " and " + missing[n-1]
	}
	return refusal{http.StatusConflict, "not_ready", "Before you publish, open Subject Setup and give the course " + list + "."}
}

// settingsJSON is Pricing & Access, Completion Settings and the cover.
type settingsJSON struct {
	PriceKind   string `json:"price_kind"`
	PriceUGX    int64  `json:"price_ugx"`
	Access      string `json:"access"`
	Enrol       string `json:"enrol"`
	VideoDone   int    `json:"video_done"`
	QuizPass    int    `json:"quiz_pass"`
	Certificate string `json:"certificate"`
	CoverFileID *int64 `json:"cover_file_id"`
}

// checksJSON is what Preview & Publish checks. They are reminders: Maple's quality check judges the content.
type checksJSON struct {
	Lessons        int  `json:"lessons"`
	WithoutContent int  `json:"without_content"`
	WithoutNotes   int  `json:"without_notes"`
	Cover          bool `json:"cover"`
	Priced         bool `json:"priced"`
	Ready          bool `json:"ready"`
}

// courseChange is the course's fields a teacher may change, each only when sent. A cover_file_id of 0 takes the
// cover off.
type courseChange struct {
	Title       *string `json:"title"`
	Description *string `json:"description"`
	Board       *string `json:"board"`
	Subject     *string `json:"subject"`
	PriceKind   *string `json:"price_kind"`
	PriceUGX    *int64  `json:"price_ugx"`
	Access      *string `json:"access"`
	Enrol       *string `json:"enrol"`
	VideoDone   *int    `json:"video_done"`
	QuizPass    *int    `json:"quiz_pass"`
	Certificate *string `json:"certificate"`
	CoverFileID *int64  `json:"cover_file_id"`
}

func (c *courseChange) check(ctx context.Context, tx pgx.Tx, course int64) error {
	if c.Title != nil {
		name, err := title(*c.Title, maxCourseTitle)
		if err != nil {
			return err
		}
		c.Title = &name
	}
	if err := c.checkText(); err != nil {
		return err
	}
	if err := c.checkChoices(); err != nil {
		return err
	}
	if err := c.checkPrice(ctx, tx, course); err != nil {
		return err
	}
	return c.checkCover(ctx, tx, course)
}

func (c *courseChange) checkText() error {
	for _, f := range []struct {
		v   **string
		max int
		say string
	}{{&c.Description, maxDescription, "description"}, {&c.Board, maxLabel, "exam board"}, {&c.Subject, maxLabel, "subject"}} {
		if *f.v == nil {
			continue
		}
		v := strings.TrimSpace(**f.v)
		if len([]rune(v)) > f.max {
			return invalid(fmt.Sprintf("Keep the %s to %d characters.", f.say, f.max))
		}
		*f.v = &v
	}
	return nil
}

func (c *courseChange) checkChoices() error {
	switch {
	case c.PriceKind != nil && !slices.Contains(priceKinds, *c.PriceKind):
		return invalid("A course is free, a one-time price or a monthly price.")
	case c.Access != nil && !slices.Contains(accessKinds, *c.Access):
		return invalid("Access lasts for life, this term or six months.")
	case c.Enrol != nil && !slices.Contains(enrolKinds, *c.Enrol):
		return invalid("Anyone on Maple, only your classes, or only people with the invite link may enrol.")
	case c.VideoDone != nil && !slices.Contains(videoDone, *c.VideoDone):
		return invalid("A video counts as done when learners watch 80%, watch it all, or open it.")
	case c.QuizPass != nil && (*c.QuizPass < 1 || *c.QuizPass > 100):
		return invalid("A quiz's pass mark is between 1% and 100%.")
	case c.Certificate != nil && !slices.Contains(certificates, *c.Certificate):
		return invalid("Choose when learners get a certificate.")
	}
	return nil
}

// checkPrice makes the price agree with its kind: a free course costs nothing, a paid one has a price.
func (c *courseChange) checkPrice(ctx context.Context, tx pgx.Tx, course int64) error {
	if c.PriceKind == nil && c.PriceUGX == nil {
		return nil
	}
	var kind string
	var price int64
	if err := tx.QueryRow(ctx, `SELECT price_kind, price_ugx FROM teacher_courses WHERE id = $1`, course).Scan(&kind, &price); err != nil {
		return fmt.Errorf("the course's price: %w", err)
	}
	if c.PriceKind != nil {
		kind = *c.PriceKind
	}
	if c.PriceUGX != nil {
		price = *c.PriceUGX
	}
	if kind == "free" {
		price = 0
	} else if price < minPrice || price > maxPrice {
		return invalid(fmt.Sprintf("A paid course costs between UGX %d and UGX %d.", minPrice, maxPrice))
	}
	c.PriceKind, c.PriceUGX = &kind, &price
	return nil
}

// checkCover makes sure the cover is one of the course's own images.
func (c *courseChange) checkCover(ctx context.Context, tx pgx.Tx, course int64) error {
	if c.CoverFileID == nil || *c.CoverFileID == 0 {
		return nil
	}
	var image bool
	err := tx.QueryRow(ctx, `SELECT content_type LIKE 'image/%' FROM teacher_course_resources WHERE id = $1 AND course_id = $2`,
		*c.CoverFileID, course).Scan(&image)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && !image) {
		return invalid("The cover is one of this course's images.")
	}
	if err != nil {
		return fmt.Errorf("the cover: %w", err)
	}
	return nil
}

func (c *courseChange) save(ctx context.Context, tx pgx.Tx, course int64) error {
	var clearCover bool
	if c.CoverFileID != nil && *c.CoverFileID == 0 {
		clearCover, c.CoverFileID = true, nil
	}
	if _, err := tx.Exec(ctx, `UPDATE teacher_courses SET title = COALESCE($2, title), description = COALESCE($3, description),
		board = COALESCE($4, board), subject = COALESCE($5, subject), price_kind = COALESCE($6, price_kind), price_ugx = COALESCE($7, price_ugx),
		access = COALESCE($8, access), enrol = COALESCE($9, enrol), video_done = COALESCE($10, video_done), quiz_pass = COALESCE($11, quiz_pass),
		certificate = COALESCE($12, certificate), cover_file_id = CASE WHEN $13 THEN NULL ELSE COALESCE($14, cover_file_id) END,
		approved = CASE WHEN status = 'published' AND approved IS NULL AND (COALESCE($2, title), COALESCE($3, description), COALESCE($4, board), COALESCE($5, subject))
		    IS DISTINCT FROM (title, description, board, subject)
		  THEN jsonb_build_object('title', title, 'description', description, 'board', board, 'subject', subject) ELSE approved END
		WHERE id = $1`, course, c.Title, c.Description, c.Board, c.Subject, c.PriceKind, c.PriceUGX, c.Access, c.Enrol, c.VideoDone,
		c.QuizPass, c.Certificate, clearCover, c.CoverFileID); err != nil {
		return fmt.Errorf("save the course: %w", err)
	}
	return nil
}

// checks counts what Preview & Publish shows.
func checks(ctx context.Context, tx pgx.Tx, c courseJSON) (checksJSON, error) {
	k := checksJSON{Cover: c.CoverFileID != nil, Priced: c.PriceKind == "free" || c.PriceUGX >= minPrice}
	if err := tx.QueryRow(ctx, `SELECT count(*),
		  count(*) FILTER (WHERE NOT EXISTS (SELECT 1 FROM teacher_course_blocks b WHERE b.lesson_id = l.id)
		    AND NOT EXISTS (SELECT 1 FROM teacher_course_questions q WHERE q.lesson_id = l.id)),
		  count(*) FILTER (WHERE btrim(l.notes) = '')
		FROM teacher_course_lessons l JOIN teacher_course_modules m ON m.id = l.module_id WHERE m.course_id = $1`, c.ID).
		Scan(&k.Lessons, &k.WithoutContent, &k.WithoutNotes); err != nil {
		return k, fmt.Errorf("the course's checks: %w", err)
	}
	k.Ready = k.Lessons > 0 && k.Priced
	return k, nil
}

// present signs the course's cover and video poster links.
func (h *Handler) present(c courseJSON) courseJSON {
	if c.CoverFileID != nil && h.links != nil {
		link := h.sign(fileJSON{ID: *c.CoverFileID}).URL
		c.CoverURL = &link
	}
	if c.Preview.PosterFileID != nil && h.links != nil {
		link := h.sign(fileJSON{ID: *c.Preview.PosterFileID}).URL
		c.Preview.PosterURL = &link
	}
	return c
}

// publish sends a draft for Maple's quality check, after which Trust & Safety lists it (Reviewed), and so a published
// course whose title, description, curriculum or subject changed. Its price and who may enrol update its listing at once:
// listed for anyone on Maple, unlisted when only the teacher's classes or
// invited learners may enrol.
func (h *Handler) publish(w http.ResponseWriter, r *http.Request) {
	var course courseJSON
	err := h.edit(r, nil, "course", func(tx pgx.Tx, id int64) error {
		c, err := load(r.Context(), tx, id)
		if err != nil {
			return err
		}
		switch {
		case c.Status == "review":
			return errInReview
		case !c.Checks.Ready:
			return errNotReady
		}
		if err := missingSetup(r.Context(), tx, c); err != nil {
			return err
		}
		changed, err := detailsChanged(r.Context(), tx, id)
		if err != nil {
			return err
		}
		switch {
		case c.Status == "published" && !changed:
			if _, err := catalogue(r.Context(), tx, c); err != nil {
				return err
			}
		default:
			if err := sendForReview(r.Context(), tx, c); err != nil {
				return err
			}
		}
		course, err = load(r.Context(), tx, id)
		return err
	})
	if err != nil {
		answer(w, "publish", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, h.present(course))
}

// detailsChanged reports whether a published course's words differ from those that passed its last quality check. Words put
// back as they were leave nothing to check.
func detailsChanged(ctx context.Context, tx pgx.Tx, course int64) (bool, error) {
	var changed bool
	if err := tx.QueryRow(ctx, `UPDATE teacher_courses SET approved = CASE WHEN approved = jsonb_build_object('title', title, 'description', description,
		'board', board, 'subject', subject) THEN NULL ELSE approved END WHERE id = $1 RETURNING approved IS NOT NULL`, course).Scan(&changed); err != nil {
		return false, fmt.Errorf("what changed since the course was approved: %w", err)
	}
	return changed, nil
}

// catalogue writes the course's catalogue item, tied to its curriculum, and returns its id.
func catalogue(ctx context.Context, tx pgx.Tx, c courseJSON) (int64, error) {
	item, err := listing(ctx, tx, c)
	if err != nil {
		return 0, err
	}
	// A course built for a class is for that class's curriculum, whatever board its teacher wrote; any other keeps
	// the curriculum its board stands for (migration 00288).
	if _, err := tx.Exec(ctx, `UPDATE catalogue_items i SET curriculum_id = el.track_id, curriculum_neutral = false
		FROM teacher_courses c JOIN curriculum_classlevel cl ON cl.id = c.class_level_id
		JOIN curriculum_educationlevel el ON el.id = cl.level_id
		WHERE c.id = $1 AND i.id = $2`, c.ID, item); err != nil {
		return 0, fmt.Errorf("tie the catalogue item to its curriculum: %w", err)
	}
	return item, nil
}

// listing writes the course's catalogue item and returns its id.
func listing(ctx context.Context, tx pgx.Tx, c courseJSON) (int64, error) {
	meta := strings.Join(slices.DeleteFunc([]string{c.Board, c.Subject}, func(s string) bool { return s == "" }), " • ")
	if c.PriceKind == "monthly" {
		meta = strings.TrimPrefix(meta+" • Monthly", " • ")
	}
	listed := c.Enrol == "anyone"
	var item int64
	if c.ItemID != nil {
		err := tx.QueryRow(ctx, `UPDATE catalogue_items SET title = $2, board = $3, subject = $4, meta = $5, price_ugx = $6, published = $7,
			teacher_name = (SELECT full_name FROM accounts_user WHERE id = teacher_id) WHERE id = $1 RETURNING id`,
			*c.ItemID, c.Title, c.Board, c.Subject, meta, c.PriceUGX, listed).Scan(&item)
		if err == nil {
			return item, nil
		}
		if !errors.Is(err, pgx.ErrNoRows) {
			return 0, fmt.Errorf("update the catalogue item: %w", err)
		}
	}
	if err := tx.QueryRow(ctx, `INSERT INTO catalogue_items (slug, kind, title, board, subject, meta, price_ugx, published, teacher_id, teacher_name)
		SELECT $1, 'course', $2, $3, $4, $5, $6, $7, c.teacher_id, u.full_name
		FROM teacher_courses c JOIN accounts_user u ON u.id = c.teacher_id WHERE c.id = $8 RETURNING id`,
		slug(c.ID, c.Title), c.Title, c.Board, c.Subject, meta, c.PriceUGX, listed, c.ID).Scan(&item); err != nil {
		return 0, fmt.Errorf("add the catalogue item: %w", err)
	}
	return item, nil
}

// slug is the catalogue's address for the course: its id, then its title in lower case.
func slug(id int64, title string) string {
	s := strings.Trim(fmt.Sprintf("teacher-course-%d-%s", id, notSlug.ReplaceAllString(strings.ToLower(title), "-")), "-")
	if len(s) > maxSlug {
		s = strings.TrimRight(s[:maxSlug], "-")
	}
	return s
}
