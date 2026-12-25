package squadstudy

import (
	"context"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"
)

// Source is the place in the squad's study a message is about. At is a page of a book, a second of a video or a
// recording, or a question of a paper; nil names the whole of it. Link is where any member opens it, or "" once the
// squad may no longer open it.
type Source struct {
	Ref   string `json:"ref"`
	Kind  string `json:"kind"`
	Title string `json:"title"`
	At    *int32 `json:"at"`
	Link  string `json:"link"`
	// OpensOn is the day the squad may talk about it, while somebody in it has the paper to sit alone against the clock.
	// It is "" where the day is not known yet, and nil when they may talk about it today.
	OpensOn *string `json:"opens_on"`
}

// Opens is the day the squad may talk about what a message is about: nil today, "" where the day is not known yet.
func Opens(ctx context.Context, db DB, squad int64, about string) (*string, error) {
	if !strings.HasPrefix(about, "paper:") {
		return nil, nil
	}
	var day *string
	if err := db.QueryRow(ctx, `SELECT CASE WHEN d = 'infinity' THEN '' ELSE d::text END FROM study_squad_talk_opens($1, $2) d`, squad, about).Scan(&day); err != nil {
		return nil, fmt.Errorf("when a squad may talk about a paper: %w", err)
	}
	return day, nil
}

// Point is a resource's ref and a place in it, as a message keeps them.
type Point struct {
	Ref string
	At  *int32
}

// Sources reads what the squad may open at each of these points today, by the point's position.
func Sources(ctx context.Context, db DB, squad int64, points []Point) ([]Source, error) {
	refs := make([]string, len(points))
	for i, p := range points {
		refs[i] = p.Ref
	}
	rows, err := db.Query(ctx, fits+` SELECT ref, kind, title, detail FROM fits WHERE ref = ANY($2)`, squad, refs)
	if err != nil {
		return nil, fmt.Errorf("read what messages point at: %w", err)
	}
	found, err := pgx.CollectRows(rows, pgx.RowToStructByPos[Resource])
	if err != nil {
		return nil, fmt.Errorf("read what messages point at: %w", err)
	}
	byRef := make(map[string]Resource, len(found))
	for _, r := range found {
		byRef[r.Ref] = r
	}
	out := make([]Source, len(points))
	for i, p := range points {
		r, ok := byRef[p.Ref]
		out[i] = Source{Ref: p.Ref, Kind: r.Kind, Title: r.Title, At: p.At}
		if ok {
			out[i].Link = link(r, p.At)
		}
		if out[i].OpensOn, err = Opens(ctx, db, squad, p.Ref); err != nil {
			return nil, err
		}
	}
	return out, nil
}

// link is the resource's page in the app, at the place where the page takes one.
func link(r Resource, at *int32) string {
	source, id, _ := strings.Cut(r.Ref, ":")
	place := func(base, sep, name string) string {
		if at == nil {
			return base
		}
		return fmt.Sprintf("%s%s%s=%d", base, sep, name, *at)
	}
	switch source {
	case "item":
		if r.Kind == "video" {
			return place("/learn/library/"+id, "?", "t")
		}
		return place("/learn/library/"+id, "?", "page")
	case "lesson":
		return place("/learn/lesson?id="+id, "&", "t")
	}
	return "/learn/past-papers"
}
