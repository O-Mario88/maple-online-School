package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/O-Mario88/maple-online-School/api/internal/subjects"
)

// The design's family digest link (/p/digest/<token>): the design parent's link to the design learner's week.
// A real link's token is random and sent once by WhatsApp or SMS; the design's is fixed, so the real-build crawl
// can open it (e2e/real/routes.json). It is derived from a phrase, never used outside a *_design database, and
// only its hash is stored. The digest itself is read live from the learner's register, work and fees; the
// page's picture is stored with the site's (site_assets, digestHeroKey).
const designDigestToken = "ZTPixHOOMqaSVSNVh50NRjqQ5BSFkSqpP5htPxn0_hk"

// digestHeroKey is the digest page's banner picture, as the app asks for it.
const digestHeroKey = "digest/hero.jpg"

// digestHero is the sample digest's banner picture: the app file it comes from.
func digestHero(pages pagesExport) (string, error) {
	var public struct {
		ParentDigest *struct {
			HeroPhoto assetRef `json:"heroPhoto"`
		} `json:"parentDigest"`
	}
	if err := json.Unmarshal(pages.Pages["publicPages"], &public); err != nil {
		return "", fmt.Errorf("the sample's public pages: %w", err)
	}
	if public.ParentDigest == nil || public.ParentDigest.HeroPhoto.Path == "" {
		return "", errors.New("the sample has no digest picture (publicPages.parentDigest.heroPhoto)")
	}
	return public.ParentDigest.HeroPhoto.Path, nil
}

// digestLife is how long a digest link opens: two weeks, like a real one.
const digestLife = 14 * 24 * time.Hour

var schoolZone = time.FixedZone("EAT", 3*60*60)

// mondayOf is the Monday of the school week t falls in.
func mondayOf(t time.Time) time.Time {
	t = t.In(schoolZone)
	back := (int(t.Weekday()) + 6) % 7
	return time.Date(t.Year(), t.Month(), t.Day()-back, 0, 0, 0, 0, time.UTC)
}

// seedDigest stores the design parent's digest link for the design learner's current week, and the page's picture.
func seedDigest(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, appRoot, parentEmail, learnerEmail string, now time.Time) (time.Time, error) {
	hero, err := digestHero(pages)
	if err != nil {
		return time.Time{}, err
	}
	week := mondayOf(now)
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if err := storeSiteAssets(ctx, tx, appRoot, map[string]string{digestHeroKey: hero}); err != nil {
			return err
		}
		return addDesignDigest(ctx, tx, week, now, parentEmail, learnerEmail)
	})
	if err != nil {
		return time.Time{}, err
	}
	return week, nil
}

func addDesignDigest(ctx context.Context, tx pgx.Tx, week, now time.Time, parentEmail, learnerEmail string) error {
	tag, err := tx.Exec(ctx, `
		INSERT INTO digest_links (token_hash, parent_id, student_id, week_start, expires_at)
		SELECT $1, pu.id, su.id, $2, $3
		FROM accounts_user pu, accounts_user su
		WHERE pu.email = $4 AND su.email = $5
		  AND EXISTS (SELECT 1 FROM parent_portal_parentstudentlink l
		              JOIN accounts_parentprofile pp ON pp.id = l.parent_profile_id
		              JOIN accounts_studentprofile sp ON sp.id = l.student_profile_id
		              WHERE pp.user_id = pu.id AND sp.user_id = su.id AND l.consent_status = 'approved')
		ON CONFLICT (token_hash) DO UPDATE SET parent_id = EXCLUDED.parent_id, student_id = EXCLUDED.student_id,
		  week_start = EXCLUDED.week_start, expires_at = EXCLUDED.expires_at`,
		subjects.HashDigestToken(designDigestToken), week, now.Add(digestLife), parentEmail, learnerEmail)
	if err != nil {
		return fmt.Errorf("the design digest link: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return fmt.Errorf("the design parent %s has no approved link to the design learner %s", parentEmail, learnerEmail)
	}
	return nil
}
