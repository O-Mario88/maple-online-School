package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// The badge login page (/qr-login) in a real build draws the sample's photo panel and the children's drawing from
// the site's pictures. The sample's camera frame isn't stored: the real page has no camera, so a learner types the
// code printed on their badge instead.
var quickSignInPictureKeys = map[string]string{"panel": "qr-login/panel.jpg", "kids": "qr-login/kids.png"}

// sampleQuickSignIn reads the badge login page's pictures from the sample (site key → app file).
func sampleQuickSignIn(pages pagesExport) (map[string]string, error) {
	var public struct {
		QrLogin *struct {
			Art map[string]assetRef `json:"art"`
		} `json:"qrLogin"`
	}
	if err := json.Unmarshal(pages.Pages["publicPages"], &public); err != nil {
		return nil, fmt.Errorf("the sample's public pages: %w", err)
	}
	if public.QrLogin == nil {
		return nil, errors.New("the sample has no badge login page (publicPages.qrLogin)")
	}
	out := map[string]string{}
	for name, key := range quickSignInPictureKeys {
		pic := public.QrLogin.Art[name]
		if pic.Path == "" {
			return nil, fmt.Errorf("the sample's badge login page has no %s picture", name)
		}
		out[key] = pic.Path
	}
	return out, nil
}

// seedQuickSignIn stores the badge login page's pictures.
func seedQuickSignIn(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, appRoot string) error {
	pictures, err := sampleQuickSignIn(pages)
	if err != nil {
		return err
	}
	return pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error { return storeSiteAssets(ctx, tx, appRoot, pictures) })
}
