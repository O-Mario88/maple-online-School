package main

import (
	"context"
	"encoding/json"
	"fmt"

	"github.com/jackc/pgx/v5/pgxpool"
)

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
	if c := shared.Classroom; len(c) > 0 {
		slug := asString(c["slug"])
		if slug == "" {
			slug = "p7-maths-revision-bootcamp"
		}
		notes, _ := c["notes"].(map[string]any)
		poll, _ := c["poll"].(map[string]any)

		if _, err := pool.Exec(ctx, `
			INSERT INTO shared_classroom_rooms (
				slug, title, board_label, students_count, teacher_name, elapsed_seconds, length_seconds,
				stage_asset, chat_count, notes_title, notes_steps, notes_key_point, notes_examples,
				poll_question, poll_options, poll_votes, recording_notice, updated_at
			) VALUES (
				$1, $2, $3, $4, $5, $6, $7,
				$8, $9, $10, $11, $12, $13,
				$14, $15, $16, $17, now()
			)
			ON CONFLICT (slug) DO UPDATE SET
				title = EXCLUDED.title, board_label = EXCLUDED.board_label, students_count = EXCLUDED.students_count,
				teacher_name = EXCLUDED.teacher_name, stage_asset = EXCLUDED.stage_asset, updated_at = now()`,
			slug, asString(c["title"]), asString(c["board"]), asInt(c["students"]), asString(c["teacher"]),
			asInt(c["elapsedSeconds"]), asInt(c["lengthSeconds"]), extractAssetURL(c["stage"], "classroom", assets),
			asInt(c["chatCount"]), asString(notes["title"]), asStrings(notes["steps"]),
			asString(notes["keyPoint"]), asStrings(notes["examples"]),
			asString(poll["question"]), asStrings(poll["options"]), asInts(poll["votes"]),
			asString(c["recording"]),
		); err != nil {
			return 0, fmt.Errorf("seed classroom room %s: %w", slug, err)
		}

		_, _ = pool.Exec(ctx, `DELETE FROM shared_classroom_tiles WHERE room_slug = $1`, slug)
		if list, ok := c["tiles"].([]any); ok {
			for i, r := range list {
				m, _ := r.(map[string]any)
				_, _ = pool.Exec(ctx, `
					INSERT INTO shared_classroom_tiles (room_slug, name, photo_asset, speaking, sort_order)
					VALUES ($1, $2, $3, $4, $5)`,
					slug, asString(m["name"]), extractAssetURL(m["photo"], "classroom", assets), asBool(m["speaking"]), i+1)
			}
		}

		_, _ = pool.Exec(ctx, `DELETE FROM shared_classroom_participants WHERE room_slug = $1`, slug)
		if list, ok := c["participants"].([]any); ok {
			for i, r := range list {
				m, _ := r.(map[string]any)
				_, _ = pool.Exec(ctx, `
					INSERT INTO shared_classroom_participants (room_slug, name, role, mic_state, hand_raised, note, photo_asset, sort_order)
					VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
					slug, asString(m["name"]), asString(m["role"]), asString(m["mic"]),
					asBool(m["hand"]), asString(m["note"]), extractAssetURL(m["photo"], "classroom", assets), i+1)
			}
		}

		_, _ = pool.Exec(ctx, `DELETE FROM shared_classroom_transcripts WHERE room_slug = $1`, slug)
		if list, ok := c["transcript"].([]any); ok {
			for i, r := range list {
				m, _ := r.(map[string]any)
				_, _ = pool.Exec(ctx, `
					INSERT INTO shared_classroom_transcripts (room_slug, at_label, speaker, body, sort_order)
					VALUES ($1, $2, $3, $4, $5)`,
					slug, asString(m["at"]), asString(m["who"]), asString(m["text"]), i+1)
			}
		}

		_, _ = pool.Exec(ctx, `DELETE FROM shared_classroom_assignments WHERE room_slug = $1`, slug)
		if list, ok := c["assignments"].([]any); ok {
			for i, r := range list {
				m, _ := r.(map[string]any)
				_, _ = pool.Exec(ctx, `
					INSERT INTO shared_classroom_assignments (room_slug, title, kind, due_label, tint_hex, soft_hex, status, sort_order)
					VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
					slug, asString(m["title"]), asString(m["kind"]), asString(m["due"]),
					asString(m["tint"]), asString(m["soft"]), asString(m["status"]), i+1)
			}
		}

		_, _ = pool.Exec(ctx, `DELETE FROM shared_classroom_resources WHERE room_slug = $1`, slug)
		if list, ok := c["resources"].([]any); ok {
			for i, r := range list {
				m, _ := r.(map[string]any)
				_, _ = pool.Exec(ctx, `
					INSERT INTO shared_classroom_resources (room_slug, title, meta, sort_order)
					VALUES ($1, $2, $3, $4)`, slug, asString(m["title"]), asString(m["meta"]), i+1)
			}
		}

		_, _ = pool.Exec(ctx, `DELETE FROM shared_classroom_breakouts WHERE room_slug = $1`, slug)
		if list, ok := c["rooms"].([]any); ok {
			for i, r := range list {
				m, _ := r.(map[string]any)
				_, _ = pool.Exec(ctx, `
					INSERT INTO shared_classroom_breakouts (room_slug, name, members_count, sort_order)
					VALUES ($1, $2, $3, $4)`, slug, asString(m["name"]), asInt(m["members"]), i+1)
			}
		}

		_, _ = pool.Exec(ctx, `DELETE FROM shared_classroom_chat WHERE room_slug = $1`, slug)
		if list, ok := c["chat"].([]any); ok {
			for _, r := range list {
				m, _ := r.(map[string]any)
				_, _ = pool.Exec(ctx, `
					INSERT INTO shared_classroom_chat (room_slug, sender_name, body, time_label, photo_asset, is_teacher)
					VALUES ($1, $2, $3, $4, $5, $6)`,
					slug, asString(m["who"]), asString(m["text"]), asString(m["at"]),
					extractAssetURL(m["photo"], "classroom", assets), asBool(m["teacher"]))
			}
		}
	}

	return uploadDesignAssets(ctx, pool, appRoot, "classroom", assets)
}
