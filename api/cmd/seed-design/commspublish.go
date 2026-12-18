package main

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Maple Command › Communications › Announcements & Broadcasts (commandCenter.comms):
// seeds announcements, broadcasts, reusable templates, their 10 thumbnail images in site_assets
// under comms/ann-thumb-*.png, and brought-forward totals for both pages.

type annSeed struct {
	N            int         `json:"n"`
	ID           string      `json:"id"`
	Title        string      `json:"title"`
	Preview      string      `json:"preview"`
	Body         string      `json:"body"`
	Audience     string      `json:"audience"`
	Category     string      `json:"category"`
	CategoryIcon string      `json:"categoryIcon"`
	Status       string      `json:"status"`
	Date         string      `json:"date"`
	PublishedAt  string      `json:"publishedAt"`
	Reach        *int        `json:"reach"`
	Engagement   *int        `json:"engagement"`
	Clicks       *int        `json:"clicks"`
	Priority     string      `json:"priority"`
	Thumb        ovAssetPath `json:"thumb"`
	Attachment   *struct {
		Name string `json:"name"`
		Size string `json:"size"`
	} `json:"attachment"`
}

type bcSeed struct {
	N        int         `json:"n"`
	ID       string      `json:"id"`
	Title    string      `json:"title"`
	Preview  string      `json:"preview"`
	Audience string      `json:"audience"`
	Channels []string    `json:"channels"`
	Status   string      `json:"status"`
	When     string      `json:"when"`
	Reach    *int        `json:"reach"`
	Open     *int        `json:"open"`
	Click    *int        `json:"click"`
	Thumb    ovAssetPath `json:"thumb"`
}

type bcTemplateSeed struct {
	Title   string `json:"title"`
	Content string `json:"content"`
}

type commsPublishSeed struct {
	announcements      []annSeed
	announcementTotals map[string]int64
	broadcasts         []bcSeed
	broadcastTotals    map[string]int64
	audienceSizes      map[string]int64
	templates          []bcTemplateSeed
}

// The tiles the Announcements and Broadcasts designs show over their sample rows. The rows are only the latest
// messages, so the earlier deliveries are stored brought forward and the API adds the rows to them.
const (
	designMessagesSent  = 1_200_000
	designBroadcastSeen = 300_000 // people the broadcasts reached, so the rates come out whole
	designOpenRate      = 86
	designClickRate     = 24
	designAnnReach      = 42_560
)

// The designs' changes on last month, in whole percent, for the tiles that show one.
var (
	announcementDesignChanges = map[string]int64{"all": 42, "published": 28, "scheduled": 100}
	broadcastDesignChanges    = map[string]int64{"all": 28, "messages": 42, "open_rate": 12, "click_rate": 8}
)

// broadcastsBroughtForward is the deliveries before the sample rows: what the design's tiles need less what the
// rows hold, counted as the API counts them.
func broadcastsBroughtForward(rows []bcSeed) map[string]int64 {
	var messages, reach, opens, clicks int64
	for _, b := range rows {
		if b.Reach == nil {
			continue
		}
		r := int64(*b.Reach)
		messages += r * int64(len(b.Channels))
		reach += r
		if b.Open != nil {
			opens += int64(math.Round(float64(r) * float64(*b.Open) / 100))
		}
		if b.Click != nil {
			clicks += int64(math.Round(float64(r) * float64(*b.Click) / 100))
		}
	}
	return map[string]int64{
		"messages": designMessagesSent - messages,
		"reach":    designBroadcastSeen - reach,
		"opens":    designBroadcastSeen*designOpenRate/100 - opens,
		"clicks":   designBroadcastSeen*designClickRate/100 - clicks,
	}
}

func commsPublishFromExport(raw json.RawMessage) (commsPublishSeed, error) {
	var m struct {
		Announcements      []annSeed        `json:"announcements"`
		AnnouncementTotals map[string]int64 `json:"announcementTotals"`
		Broadcasts         []bcSeed         `json:"broadcasts"`
		BroadcastTotals    map[string]int64 `json:"broadcastTotals"`
		AudienceSizes      map[string]int64 `json:"audienceSizes"`
		Templates          []bcTemplateSeed `json:"templates"`
	}
	if err := json.Unmarshal(raw, &m); err != nil {
		return commsPublishSeed{}, fmt.Errorf("read comms publish export: %w", err)
	}
	if len(m.Announcements) == 0 {
		return commsPublishSeed{}, fmt.Errorf("comms export has no announcements")
	}
	if len(m.Broadcasts) == 0 {
		return commsPublishSeed{}, fmt.Errorf("comms export has no broadcasts")
	}
	return commsPublishSeed{
		announcements:      m.Announcements,
		announcementTotals: m.AnnouncementTotals,
		broadcasts:         m.Broadcasts,
		broadcastTotals:    m.BroadcastTotals,
		audienceSizes:      m.AudienceSizes,
		templates:          m.Templates,
	}, nil
}

func seedCommsPublish(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, appRoot string) (int, int, error) {
	var cc struct {
		Comms json.RawMessage `json:"comms"`
	}
	if err := json.Unmarshal(pages.Pages["commandCenter"], &cc); err != nil || len(cc.Comms) == 0 {
		return 0, 0, fmt.Errorf("the export has no commandCenter.comms: %v", err)
	}
	seed, err := commsPublishFromExport(cc.Comms)
	if err != nil {
		return 0, 0, err
	}
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		for _, q := range []string{
			`DELETE FROM command_announcements`,
			`DELETE FROM command_broadcasts`,
			`DELETE FROM command_broadcast_templates`,
			`DELETE FROM maple_brought_forward WHERE page IN ('announcements', 'broadcasts')`,
		} {
			if _, err := tx.Exec(ctx, q); err != nil {
				return err
			}
		}

		// Store ann-thumb-1..10.png into site_assets if available on disk
		if appRoot != "" {
			for i := 1; i <= 10; i++ {
				name := fmt.Sprintf("ann-thumb-%d.png", i)
				data, readErr := os.ReadFile(filepath.Join(appRoot, "assets", "images", "mock", name))
				if readErr != nil {
					continue
				}
				if _, err := tx.Exec(ctx, `
					INSERT INTO site_assets (key, content_type, bytes)
					VALUES ($1, 'image/png', $2)
					ON CONFLICT (key) DO UPDATE SET bytes = EXCLUDED.bytes, updated_at = now()`,
					"comms/"+name, data); err != nil {
					return err
				}
			}
		}

		baseTime := time.Date(2026, 10, 26, 10, 0, 0, 0, time.UTC)
		annByStatus := map[string]int64{}
		for i, a := range seed.announcements {
			key := fmt.Sprintf("comms/ann-thumb-%d.png", (i%10)+1)
			attName, attSize := "", ""
			if a.Attachment != nil {
				attName, attSize = a.Attachment.Name, a.Attachment.Size
			}
			prio := a.Priority
			if prio == "" {
				prio = "Normal"
			}
			if _, err := tx.Exec(ctx, `
				INSERT INTO command_announcements (
					ref_id, seq_no, title, preview, body, audience, category, category_icon,
					status, date_label, published_at, reach, engagement, clicks, priority,
					thumb_key, attachment_name, attachment_size, created_at
				) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)`,
				a.ID, a.N, a.Title, a.Preview, a.Body, a.Audience, a.Category, a.CategoryIcon,
				a.Status, a.Date, a.PublishedAt, a.Reach, a.Engagement, a.Clicks, prio,
				key, attName, attSize, baseTime.Add(-time.Duration(i)*time.Hour)); err != nil {
				return err
			}
			annByStatus[a.Status]++
		}

		bcByBucket := map[string]int64{}
		for i, b := range seed.broadcasts {
			key := fmt.Sprintf("comms/ann-thumb-%d.png", (i%10)+1)
			if _, err := tx.Exec(ctx, `
				INSERT INTO command_broadcasts (
					ref_id, seq_no, title, preview, content, audience, channels, status,
					when_label, reach, open_rate, click_rate, thumb_key, created_by, created_at
				) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'Mary N.',$14)`,
				b.ID, b.N, b.Title, b.Preview, strings.ReplaceAll(b.Preview, "...", "."), b.Audience, b.Channels, b.Status,
				b.When, b.Reach, b.Open, b.Click, key, baseTime.Add(-time.Duration(i)*time.Hour)); err != nil {
				return err
			}
			switch b.Status {
			case "Sent", "Completed":
				bcByBucket["Completed"]++
			default:
				bcByBucket[b.Status]++
			}
		}

		for i, tpl := range seed.templates {
			if _, err := tx.Exec(ctx, `
				INSERT INTO command_broadcast_templates (title, content, sort_order)
				VALUES ($1, $2, $3)`, tpl.Title, tpl.Content, i+1); err != nil {
				return err
			}
		}

		putBF := func(page, measure string, val int64) error {
			_, err := tx.Exec(ctx, `
				INSERT INTO maple_brought_forward (page, measure, period, amount)
				VALUES ($1, $2, 'all', $3)`, page, measure, val)
			return err
		}
		for _, k := range []string{"all", "Published", "Scheduled", "Draft", "Archived"} {
			total := seed.announcementTotals[k]
			seeded := int64(len(seed.announcements))
			if k != "all" {
				seeded = annByStatus[k]
			}
			if err := putBF("announcements", "base_"+strings.ToLower(k), total-seeded); err != nil {
				return err
			}
		}
		audKeys := map[string]string{
			"Students":              "aud_students",
			"Parents":               "aud_parents",
			"Teachers":              "aud_teachers",
			"School Administrators": "aud_school_admins",
		}
		for k, v := range seed.audienceSizes {
			if m, ok := audKeys[k]; ok {
				if err := putBF("announcements", m, v); err != nil {
					return err
				}
			}
		}
		if err := putBF("announcements", "reach", designAnnReach); err != nil {
			return err
		}
		for tile, v := range announcementDesignChanges {
			if err := putBF("announcements", "change:"+tile, v); err != nil {
				return err
			}
		}
		for m, v := range broadcastsBroughtForward(seed.broadcasts) {
			if err := putBF("broadcasts", m, v); err != nil {
				return err
			}
		}
		for tile, v := range broadcastDesignChanges {
			if err := putBF("broadcasts", "change:"+tile, v); err != nil {
				return err
			}
		}
		for _, k := range []string{"all", "Scheduled", "Sending", "Completed", "Failed"} {
			total := seed.broadcastTotals[k]
			seeded := int64(len(seed.broadcasts))
			if k != "all" {
				seeded = bcByBucket[k]
			}
			if err := putBF("broadcasts", "base_"+strings.ToLower(k), total-seeded); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return 0, 0, err
	}
	return len(seed.announcements), len(seed.broadcasts), nil
}
