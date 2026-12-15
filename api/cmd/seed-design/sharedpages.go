package main

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"github.com/jackc/pgx/v5/pgxpool"
)

func rewriteSharedAssets(v any, collected map[string]struct{}) any {
	switch x := v.(type) {
	case map[string]any:
		if rel, ok := x["$asset"].(string); ok && len(x) == 1 {
			if rel != "" {
				collected[rel] = struct{}{}
				return "/api/v1/site/assets/classroom/" + filepath.Base(rel)
			}
			return ""
		}
		out := make(map[string]any, len(x))
		for k, val := range x {
			out[k] = rewriteSharedAssets(val, collected)
		}
		return out
	case []any:
		out := make([]any, len(x))
		for i, item := range x {
			out[i] = rewriteSharedAssets(item, collected)
		}
		return out
	default:
		return v
	}
}

func seedSharedPublicPages(ctx context.Context, pool *pgxpool.Pool, exported pagesExport, appRoot string) (int, error) {
	raw, ok := exported.Pages["shared"]
	if !ok {
		return 0, fmt.Errorf("pages export has no shared page")
	}
	var shared struct {
		Checkout struct {
			Item      string   `json:"item"`
			Seller    string   `json:"seller"`
			PriceUGX  int64    `json:"priceUGX"`
			WalletUGX int64    `json:"walletUGX"`
			Methods   []string `json:"methods"`
			Guarantee string   `json:"guarantee"`
		} `json:"checkout"`
		Concern struct {
			Kinds   []string `json:"kinds"`
			Promise string   `json:"promise"`
		} `json:"concern"`
		Classroom map[string]any `json:"classroom"`
	}
	if err := json.Unmarshal(raw, &shared); err != nil {
		return 0, fmt.Errorf("parse shared export: %w", err)
	}

	methodsBytes, _ := json.Marshal(shared.Checkout.Methods)
	if _, err := pool.Exec(ctx, `
		INSERT INTO shared_checkout_config (id, item_title, seller_name, price_ugx, wallet_default_ugx, methods_json, guarantee_text, updated_at)
		VALUES (1, $1, $2, $3, $4, $5, $6, now())
		ON CONFLICT (id) DO UPDATE SET
		    item_title = EXCLUDED.item_title,
		    seller_name = EXCLUDED.seller_name,
		    price_ugx = EXCLUDED.price_ugx,
		    wallet_default_ugx = EXCLUDED.wallet_default_ugx,
		    methods_json = EXCLUDED.methods_json,
		    guarantee_text = EXCLUDED.guarantee_text,
		    updated_at = now()`,
		shared.Checkout.Item, shared.Checkout.Seller, shared.Checkout.PriceUGX,
		shared.Checkout.WalletUGX, methodsBytes, shared.Checkout.Guarantee); err != nil {
		return 0, fmt.Errorf("seed checkout config: %w", err)
	}

	kindsBytes, _ := json.Marshal(shared.Concern.Kinds)
	if _, err := pool.Exec(ctx, `
		INSERT INTO shared_concern_config (id, kinds_json, promise_text, helpline_text, updated_at)
		VALUES (1, $1, $2, 'Call the Uganda child helpline on 116 (free).', now())
		ON CONFLICT (id) DO UPDATE SET
		    kinds_json = EXCLUDED.kinds_json,
		    promise_text = EXCLUDED.promise_text,
		    updated_at = now()`,
		kindsBytes, shared.Concern.Promise); err != nil {
		return 0, fmt.Errorf("seed concern config: %w", err)
	}

	assets := map[string]struct{}{}
	if len(shared.Classroom) > 0 {
		rewritten := rewriteSharedAssets(shared.Classroom, assets).(map[string]any)
		slug := fmt.Sprint(rewritten["slug"])
		if slug == "" || slug == "<nil>" {
			slug = "fractions-live"
		}
		roomBytes, err := json.Marshal(rewritten)
		if err != nil {
			return 0, err
		}
		if _, err := pool.Exec(ctx, `
			INSERT INTO shared_classroom_rooms (slug, payload_json, updated_at)
			VALUES ($1, $2, now())
			ON CONFLICT (slug) DO UPDATE SET payload_json = EXCLUDED.payload_json, updated_at = now()`,
			slug, roomBytes); err != nil {
			return 0, fmt.Errorf("seed classroom room: %w", err)
		}
	}

	uploaded := 0
	if appRoot != "" {
		for rel := range assets {
			clean := strings.TrimPrefix(rel, "@/")
			data, err := os.ReadFile(filepath.Join(appRoot, clean))
			if err != nil {
				data, err = os.ReadFile(filepath.Join(appRoot, "src", clean))
			}
			if err != nil {
				continue
			}
			base := filepath.Base(clean)
			ct := "image/png"
			low := strings.ToLower(base)
			if strings.HasSuffix(low, ".jpg") || strings.HasSuffix(low, ".jpeg") {
				ct = "image/jpeg"
			} else if strings.HasSuffix(low, ".webp") {
				ct = "image/webp"
			}
			if _, err := pool.Exec(ctx, `
				INSERT INTO site_assets (key, content_type, bytes)
				VALUES ($1, $2, $3)
				ON CONFLICT (key) DO UPDATE SET content_type = EXCLUDED.content_type, bytes = EXCLUDED.bytes, updated_at = now()`,
				"classroom/"+base, ct, data); err != nil {
				return 0, fmt.Errorf("store classroom asset %s: %w", base, err)
			}
			uploaded++
		}
	}
	return uploaded, nil
}
