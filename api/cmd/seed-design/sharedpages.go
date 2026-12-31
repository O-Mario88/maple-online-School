package main

import (
	"context"
	"encoding/json"
	"fmt"

	"github.com/jackc/pgx/v5/pgxpool"
)

func seedSharedPublicPages(ctx context.Context, pool *pgxpool.Pool, exported pagesExport) error {
	raw, ok := exported.Pages["shared"]
	if !ok {
		return fmt.Errorf("pages export has no shared page")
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
	}
	if err := json.Unmarshal(raw, &shared); err != nil {
		return fmt.Errorf("parse shared export: %w", err)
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
		return fmt.Errorf("seed checkout config: %w", err)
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
		return fmt.Errorf("seed concern config: %w", err)
	}

	return nil
}
