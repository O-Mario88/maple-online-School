package media

import (
	"context"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

// PhotoLinks turns people into signed links to their profile photos, for pages that show faces
// (a tutor's card, a class's teacher). People without a photo are left out; the app draws an initial.
type PhotoLinks struct {
	q      *dbgen.Queries
	signer *Signer
}

func NewPhotoLinks(pool *pgxpool.Pool, signer *Signer) *PhotoLinks {
	return &PhotoLinks{q: dbgen.New(pool), signer: signer}
}

// File is a signed link to one stored file (a post's photo or attachment).
func (p *PhotoLinks) File(id string) string {
	return p.signer.URL(id, time.Now())
}

// Links maps each person who has a photo to a signed link to it.
func (p *PhotoLinks) Links(ctx context.Context, users []int64) (map[int64]string, error) {
	return p.LinksOn(ctx, p.q, users)
}

// LinksOn is Links read on the connection of q. A page made inside a transaction uses it: asking the pool for a second
// connection there can leave every request waiting for the others (internal/platform/txcheck).
func (p *PhotoLinks) LinksOn(ctx context.Context, q *dbgen.Queries, users []int64) (map[int64]string, error) {
	out := map[int64]string{}
	if len(users) == 0 {
		return out, nil
	}
	rows, err := q.ProfilePhotoMedia(ctx, users)
	if err != nil {
		return nil, fmt.Errorf("profile photos: %w", err)
	}
	now := time.Now()
	for _, r := range rows {
		out[r.UserID] = p.signer.URL(idOf(r.MediaID), now)
	}
	return out, nil
}
