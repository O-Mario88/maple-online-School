package main

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5/pgxpool"
)

// Parent Portal › Messages & Meeting Booker (portal.parent.messages):
// seeds threads, chat messages, booked parent-teacher meetings, school announcements,
// and remaining teacher/help images under site_assets parent/*.

type parentMsgThreadSeed struct {
	ID          string   `json:"id"`
	Kind        string   `json:"kind"`
	Name        string   `json:"name"`
	Avatar      assetRef `json:"avatar"`
	Subject     string   `json:"subject"`
	Child       string   `json:"child"`
	Preview     string   `json:"preview"`
	PreviewLong string   `json:"previewLong"`
	Time        string   `json:"time"`
	Unread      int      `json:"unread"`
	Online      bool     `json:"online"`
}

type parentChatMsgSeed struct {
	From  string `json:"from"`
	Text  string `json:"text"`
	Time  string `json:"time"`
	Voice string `json:"voice"`
	File  *struct {
		Name string `json:"name"`
		Size string `json:"size"`
	} `json:"file"`
}

type parentMeetingSeed struct {
	Teacher string   `json:"teacher"`
	Subject string   `json:"subject"`
	Child   string   `json:"child"`
	When    string   `json:"when"`
	Status  string   `json:"status"`
	Avatar  assetRef `json:"avatar"`
}

type parentAnnouncementSeed struct {
	Title string `json:"title"`
	Body  string `json:"body"`
	Date  string `json:"date"`
	Icon  string `json:"icon"`
	Tone  string `json:"tone"`
}

type parentMessagesSeed struct {
	Threads       []parentMsgThreadSeed    `json:"threads"`
	Chat          []parentChatMsgSeed      `json:"chat"`
	Meetings      []parentMeetingSeed      `json:"meetings"`
	Announcements []parentAnnouncementSeed `json:"announcements"`
	HelpArt       assetRef                 `json:"helpArt"`
}

func parentMessagesFromExport(raw json.RawMessage) (parentMessagesSeed, error) {
	var root struct {
		Parent struct {
			Messages parentMessagesSeed `json:"messages"`
		} `json:"parent"`
	}
	if err := json.Unmarshal(raw, &root); err != nil {
		return parentMessagesSeed{}, fmt.Errorf("parse portal.parent.messages: %w", err)
	}
	if len(root.Parent.Messages.Threads) == 0 {
		return parentMessagesSeed{}, fmt.Errorf("portal.parent.messages has no threads")
	}
	return root.Parent.Messages, nil
}

func seedParentMessages(ctx context.Context, pool *pgxpool.Pool, exported pagesExport, appRoot, parentEmail string) (int, int, error) {
	raw, ok := exported.Pages["portal"]
	if !ok {
		return 0, 0, fmt.Errorf("pages export has no portal page")
	}
	data, err := parentMessagesFromExport(raw)
	if err != nil {
		return 0, 0, err
	}

	var parentID int64
	if err := pool.QueryRow(ctx, `SELECT id FROM accounts_user WHERE email = $1`, parentEmail).Scan(&parentID); err != nil {
		return 0, 0, fmt.Errorf("find parent user %q: %w", parentEmail, err)
	}

	// Upload teacher avatars and helpArt illustration into site_assets under parent/*.
	seen := map[string]struct{}{}
	upload := func(ref assetRef) error {
		if ref.Path == "" {
			return nil
		}
		if _, ok := seen[ref.Path]; ok {
			return nil
		}
		seen[ref.Path] = struct{}{}
		return upsertParentAsset(ctx, pool, appRoot, ref.Path)
	}
	for _, t := range data.Threads {
		if err := upload(t.Avatar); err != nil {
			return 0, 0, err
		}
	}
	for _, m := range data.Meetings {
		if err := upload(m.Avatar); err != nil {
			return 0, 0, err
		}
	}
	if err := upload(data.HelpArt); err != nil {
		return 0, 0, err
	}

	tx, err := pool.Begin(ctx)
	if err != nil {
		return 0, 0, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	for idx, t := range data.Threads {
		var threadID int64
		if err := tx.QueryRow(ctx, `
			INSERT INTO parent_message_threads (
				parent_user_id, thread_key, kind, name, avatar_asset, subject, child_label,
				preview, preview_long, time_label, unread_count, online, sort_order
			) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
			ON CONFLICT (parent_user_id, thread_key) DO UPDATE SET
				kind = EXCLUDED.kind,
				name = EXCLUDED.name,
				avatar_asset = EXCLUDED.avatar_asset,
				subject = EXCLUDED.subject,
				child_label = EXCLUDED.child_label,
				preview = EXCLUDED.preview,
				preview_long = EXCLUDED.preview_long,
				time_label = EXCLUDED.time_label,
				unread_count = EXCLUDED.unread_count,
				online = EXCLUDED.online,
				sort_order = EXCLUDED.sort_order,
				updated_at = NOW()
			RETURNING id`,
			parentID, t.ID, t.Kind, t.Name, parentAssetKey(t.Avatar), t.Subject, t.Child,
			t.Preview, t.PreviewLong, t.Time, t.Unread, t.Online, idx+1,
		).Scan(&threadID); err != nil {
			return 0, 0, fmt.Errorf("seed thread %s: %w", t.ID, err)
		}

		// Replace messages for idempotent seeding.
		if _, err := tx.Exec(ctx, `DELETE FROM parent_chat_messages WHERE thread_id = $1`, threadID); err != nil {
			return 0, 0, err
		}
		if t.ID == "sarah" {
			for mIdx, msg := range data.Chat {
				fName, fSize := "", ""
				if msg.File != nil {
					fName = msg.File.Name
					fSize = msg.File.Size
				}
				if _, err := tx.Exec(ctx, `
					INSERT INTO parent_chat_messages (thread_id, sender_side, body, time_label, voice_duration, file_name, file_size, sort_order)
					VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
					threadID, msg.From, msg.Text, msg.Time, msg.Voice, fName, fSize, mIdx+1,
				); err != nil {
					return 0, 0, fmt.Errorf("seed chat message %d: %w", mIdx, err)
				}
			}
		} else {
			body := strings.TrimSuffix(t.PreviewLong, "...")
			if !strings.HasSuffix(body, ".") {
				body += "."
			}
			if _, err := tx.Exec(ctx, `
				INSERT INTO parent_chat_messages (thread_id, sender_side, body, time_label, sort_order)
				VALUES ($1, 'teacher', $2, $3, 1)`,
				threadID, body, t.Time,
			); err != nil {
				return 0, 0, err
			}
		}
	}

	for _, m := range data.Meetings {
		if _, err := tx.Exec(ctx, `
			INSERT INTO parent_teacher_meetings (
				parent_user_id, teacher_name, subject, child_label, meeting_type, mode, when_label, status, avatar_asset
			) VALUES ($1, $2, $3, $4, 'Parent–Teacher Meeting', 'video', $5, $6, $7)
			ON CONFLICT (parent_user_id, teacher_name, when_label) DO UPDATE SET
				subject = EXCLUDED.subject,
				child_label = EXCLUDED.child_label,
				status = EXCLUDED.status,
				avatar_asset = EXCLUDED.avatar_asset,
				updated_at = NOW()`,
			parentID, m.Teacher, m.Subject, m.Child, m.When, m.Status, parentAssetKey(m.Avatar),
		); err != nil {
			return 0, 0, fmt.Errorf("seed meeting: %w", err)
		}
	}

	for idx, a := range data.Announcements {
		if _, err := tx.Exec(ctx, `
			INSERT INTO parent_school_announcements (
				parent_user_id, title, body, date_label, icon, tone, sort_order
			) VALUES ($1, $2, $3, $4, $5, $6, $7)
			ON CONFLICT (parent_user_id, title) DO UPDATE SET
				body = EXCLUDED.body,
				date_label = EXCLUDED.date_label,
				icon = EXCLUDED.icon,
				tone = EXCLUDED.tone,
				sort_order = EXCLUDED.sort_order`,
			parentID, a.Title, a.Body, a.Date, a.Icon, a.Tone, idx+1,
		); err != nil {
			return 0, 0, fmt.Errorf("seed announcement: %w", err)
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return 0, 0, err
	}
	return len(data.Threads), len(data.Meetings), nil
}
