package prospectus

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/media"
)

// Maple's side of the prospectus: what a school sent beside what its profile shows, and putting an approved one on the
// profile. Maple Command's Centre verification (internal/centrecheck) decides, and tells the school.

// keptPictures is where the site keeps a school's own pictures once Maple has approved them.
const keptPictures = "school-media/"

var (
	// ErrDecided is a prospectus that isn't waiting any more.
	ErrDecided = errors.New("prospectus: already decided")
	// ErrReplaced is one the school has sent again since it was read.
	ErrReplaced = errors.New("prospectus: sent again")
	// ErrNameTaken is a new name another school on Maple has.
	ErrNameTaken = errors.New("prospectus: name taken")
)

// Review is a prospectus waiting for Maple, with every link.
type Review struct {
	ID, School  int64
	SubmittedBy int64
	SubmittedAt time.Time
	Content     Content
	Shown       Content
}

// Shown is what the school's profile shows now, or nothing when Maple hasn't listed it.
func Shown(ctx context.Context, tx pgx.Tx, school int64) (Content, error) {
	st := state{Page: Page{School: school}}
	err := st.loadShown(ctx, tx)
	return st.shown, err
}

// Waiting are the prospectuses waiting for Maple, the longest waiting first, at most limit of them.
func Waiting(ctx context.Context, tx pgx.Tx, links *media.PhotoLinks, limit int) ([]Review, error) {
	rows, err := tx.Query(ctx, `SELECT id, school_id, COALESCE(submitted_by, 0), submitted_at, content FROM network_prospectus_submissions
		WHERE status = 'submitted' ORDER BY submitted_at, id LIMIT $1`, limit)
	if err != nil {
		return nil, fmt.Errorf("the prospectuses: %w", err)
	}
	list, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (Review, error) {
		var x Review
		var body []byte
		if err := row.Scan(&x.ID, &x.School, &x.SubmittedBy, &x.SubmittedAt, &body); err != nil {
			return x, err
		}
		var err error
		x.Content, err = read(body)
		return x, err
	})
	if err != nil {
		return nil, fmt.Errorf("the prospectuses: %w", err)
	}
	for i := range list {
		shown, err := Shown(ctx, tx, list[i].School)
		if err != nil {
			return nil, err
		}
		if list[i].Shown, err = dress(ctx, tx, links, shown); err != nil {
			return nil, err
		}
		if list[i].Content, err = dress(ctx, tx, links, list[i].Content); err != nil {
			return nil, err
		}
	}
	return list, nil
}

// hold takes the waiting prospectus for one decision.
func hold(ctx context.Context, tx pgx.Tx, id int64) (school int64, sent time.Time, c Content, err error) {
	var body []byte
	err = tx.QueryRow(ctx, `SELECT school_id, submitted_at, content FROM network_prospectus_submissions WHERE id = $1 AND status = 'submitted' FOR UPDATE`, id).
		Scan(&school, &sent, &body)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, sent, c, ErrDecided
	}
	if err != nil {
		return 0, sent, c, fmt.Errorf("the prospectus: %w", err)
	}
	c, err = read(body)
	return school, sent, c, err
}

func decide(ctx context.Context, tx pgx.Tx, id, by int64, status, note string) error {
	if _, err := tx.Exec(ctx, `UPDATE network_prospectus_submissions SET status = $2, note = $3, decided_by = $4, decided_at = now() WHERE id = $1`, id, status, note, by); err != nil {
		return fmt.Errorf("decide: %w", err)
	}
	return nil
}

// Return sends the prospectus back with what to put right; the profile and the school's draft stay as they are.
func Return(ctx context.Context, tx pgx.Tx, id, by int64, note string) (school int64, err error) {
	if school, _, _, err = hold(ctx, tx, id); err != nil {
		return 0, err
	}
	return school, decide(ctx, tx, id, by, "returned", note)
}

// Approve puts the prospectus on the school's public profile, as it was when read: seen is the time it was sent.
func Approve(ctx context.Context, tx pgx.Tx, blobs media.Blobs, id, by int64, seen time.Time) (school int64, err error) {
	school, sent, c, err := hold(ctx, tx, id)
	if err != nil {
		return 0, err
	}
	if !sent.Equal(seen) {
		return 0, ErrReplaced
	}
	if err := keepPictures(ctx, tx, blobs, c); err != nil {
		return 0, err
	}
	if err := publish(ctx, tx, school, onProfile(c)); err != nil {
		return 0, err
	}
	if err := settleDraft(ctx, tx, school, c); err != nil {
		return 0, err
	}
	return school, decide(ctx, tx, id, by, "approved", "")
}

// keepPictures copies the school's own pictures to the site's, where anyone can see them.
func keepPictures(ctx context.Context, tx pgx.Tx, blobs media.Blobs, c Content) error {
	for _, ref := range c.photos() {
		id, own := strings.CutPrefix(ref, mediaRef)
		if !own {
			continue
		}
		var key, kind string
		if err := tx.QueryRow(ctx, `SELECT storage_key, content_type FROM media_files WHERE id::text = $1 AND content_type LIKE 'image/%'`, id).Scan(&key, &kind); err != nil {
			return fmt.Errorf("the picture %s: %w", id, err)
		}
		data, err := blobs.Get(ctx, key)
		if err != nil {
			return fmt.Errorf("the picture %s: %w", id, err)
		}
		if _, err := tx.Exec(ctx, `INSERT INTO site_assets (key, content_type, bytes) VALUES ($1, $2, $3)
			ON CONFLICT (key) DO UPDATE SET content_type = EXCLUDED.content_type, bytes = EXCLUDED.bytes, updated_at = now()`, keptPictures+id, kind, data); err != nil {
			return fmt.Errorf("keep the picture %s: %w", id, err)
		}
	}
	return nil
}

// onProfile is the content naming its pictures where the site keeps them.
func onProfile(c Content) Content {
	kept := func(ref string) string {
		if id, own := strings.CutPrefix(ref, mediaRef); own {
			return assetRef + keptPictures + id
		}
		return ref
	}
	c.Cover = kept(c.Cover)
	c.Projects = each(c.Projects, func(p Project) Project { p.Photo = kept(p.Photo); return p })
	c.Facilities = each(c.Facilities, func(f Facility) Facility { f.Photo = kept(f.Photo); return f })
	return bare(c)
}

// assetKey is the site's own key of a picture, or nothing.
func assetKey(ref string) *string {
	key, ok := strings.CutPrefix(ref, assetRef)
	if !ok || key == "" {
		return nil
	}
	return &key
}

// publish writes the content over what the profile shows.
func publish(ctx context.Context, tx pgx.Tx, school int64, c Content) error {
	var taken bool
	if err := tx.QueryRow(ctx, `SELECT i.name <> $2 AND EXISTS (SELECT 1 FROM institutions_institution o WHERE o.id <> i.id AND lower(o.name) = lower($2))
		FROM institutions_institution i WHERE i.id = $1`, school, c.Name).Scan(&taken); err != nil {
		return fmt.Errorf("the school's name: %w", err)
	}
	if taken {
		return ErrNameTaken
	}
	if _, err := tx.Exec(ctx, `UPDATE institutions_institution SET name = $2 WHERE id = $1 AND name <> $2`, school, c.Name); err != nil {
		return fmt.Errorf("the school's name: %w", err)
	}
	if _, err := tx.Exec(ctx, `UPDATE network_profiles SET tagline = $2, blurb = $3, cover = $4, learners = $5, teachers = $6, sports = $7, clubs = $8, updated_at = now()
		WHERE school_id = $1`, school, c.Tagline, c.About, assetKey(c.Cover), c.Students, c.Staff, c.Sports, c.Clubs); err != nil {
		return fmt.Errorf("the profile: %w", err)
	}
	for _, list := range []func() error{
		func() error { return publishProjects(ctx, tx, school, c.Projects) },
		func() error { return publishFacilities(ctx, tx, school, c.Facilities) },
		func() error { return publishResources(ctx, tx, school, c.Resources) },
	} {
		if err := list(); err != nil {
			return err
		}
	}
	return nil
}

// publishProjects keeps the day a project was first shown.
func publishProjects(ctx context.Context, tx pgx.Tx, school int64, list []Project) error {
	if _, err := tx.Exec(ctx, `DELETE FROM network_projects WHERE school_id = $1 AND NOT title = ANY($2)`, school, names(list, func(p Project) string { return p.Title })); err != nil {
		return fmt.Errorf("its projects: %w", err)
	}
	for i, p := range list {
		if _, err := tx.Exec(ctx, `INSERT INTO network_projects AS n (school_id, title, area, class_label, photo, position, published_at)
			VALUES ($1, $2, $3, $4, $5, $6, CASE WHEN $7 THEN now() END)
			ON CONFLICT (school_id, title) DO UPDATE SET area = EXCLUDED.area, class_label = EXCLUDED.class_label, photo = EXCLUDED.photo, position = EXCLUDED.position,
			  published_at = CASE WHEN $7 THEN COALESCE(n.published_at, now()) END, updated_at = now()`,
			school, p.Title, p.Area, p.ClassLabel, assetKey(p.Photo), i+1, p.Published); err != nil {
			return fmt.Errorf("the project %q: %w", p.Title, err)
		}
	}
	return nil
}

func publishFacilities(ctx context.Context, tx pgx.Tx, school int64, list []Facility) error {
	if _, err := tx.Exec(ctx, `DELETE FROM network_campus_spaces WHERE school_id = $1 AND NOT title = ANY($2)`, school, names(list, func(f Facility) string { return f.Title })); err != nil {
		return fmt.Errorf("its campus: %w", err)
	}
	for i, f := range list {
		if _, err := tx.Exec(ctx, `INSERT INTO network_campus_spaces (school_id, title, photo, available, position) VALUES ($1, $2, $3, $4, $5)
			ON CONFLICT (school_id, title) DO UPDATE SET photo = EXCLUDED.photo, available = EXCLUDED.available, position = EXCLUDED.position`,
			school, f.Title, assetKey(f.Photo), f.Available, i+1); err != nil {
			return fmt.Errorf("the facility %q: %w", f.Title, err)
		}
	}
	return nil
}

func publishResources(ctx context.Context, tx pgx.Tx, school int64, list []Resource) error {
	if _, err := tx.Exec(ctx, `DELETE FROM network_resources WHERE school_id = $1 AND NOT title = ANY($2)`, school, names(list, func(r Resource) string { return r.Title })); err != nil {
		return fmt.Errorf("its files: %w", err)
	}
	for i, r := range list {
		if _, err := tx.Exec(ctx, `INSERT INTO network_resources (school_id, title, media, file_name, position, updated_at) VALUES ($1, $2, $3::uuid, $4, $5, $6)
			ON CONFLICT (school_id, title) DO UPDATE SET media = EXCLUDED.media, file_name = EXCLUDED.file_name, position = EXCLUDED.position, updated_at = EXCLUDED.updated_at`,
			school, r.Title, r.Media, r.FileName, i+1, r.UpdatedAt); err != nil {
			return fmt.Errorf("the file %q: %w", r.Title, err)
		}
	}
	return nil
}

// settleDraft drops the draft that was approved. Words changed since it was sent stay, on the pictures the profile now has.
func settleDraft(ctx context.Context, tx pgx.Tx, school int64, approved Content) error {
	var body []byte
	err := tx.QueryRow(ctx, `SELECT content FROM network_prospectus_drafts WHERE school_id = $1 FOR UPDATE`, school).Scan(&body)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("the draft: %w", err)
	}
	draft, err := read(body)
	if err != nil {
		return err
	}
	if same(draft, approved) {
		if _, err := tx.Exec(ctx, `DELETE FROM network_prospectus_drafts WHERE school_id = $1`, school); err != nil {
			return fmt.Errorf("clear the draft: %w", err)
		}
		return nil
	}
	if body, err = json.Marshal(renamed(draft, approved.photos())); err != nil {
		return fmt.Errorf("the draft: %w", err)
	}
	if _, err := tx.Exec(ctx, `UPDATE network_prospectus_drafts SET content = $2, revision = revision + 1 WHERE school_id = $1`, school, body); err != nil {
		return fmt.Errorf("keep the draft: %w", err)
	}
	return nil
}

// renamed is the draft with the pictures just approved named where the site keeps them; newer ones stay the school's.
func renamed(draft Content, approved []string) Content {
	moved := onProfile(draft)
	pick := func(was, now string) string {
		if slices.Contains(approved, was) {
			return now
		}
		return was
	}
	out := draft
	out.Cover = pick(draft.Cover, moved.Cover)
	out.Projects = slices.Clone(draft.Projects)
	for i := range out.Projects {
		out.Projects[i].Photo = pick(draft.Projects[i].Photo, moved.Projects[i].Photo)
	}
	out.Facilities = slices.Clone(draft.Facilities)
	for i := range out.Facilities {
		out.Facilities[i].Photo = pick(draft.Facilities[i].Photo, moved.Facilities[i].Photo)
	}
	return bare(out)
}
