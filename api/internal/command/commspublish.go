// Maple Command › Communications › Announcements & Broadcasts:
// GET/POST /api/v1/command/comms/announcements/ (+ PATCH, publish, schedule, archive, duplicate)
// GET/POST /api/v1/command/comms/broadcasts/.
// Persists platform announcements, multi-channel broadcasts and reusable templates in PostgreSQL.
package command

import (
	"context"
	"errors"
	"fmt"
	"math"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

const (
	announcementsPath = "/api/v1/command/comms/announcements/"
	broadcastsPath    = "/api/v1/command/comms/broadcasts/"
)

type AnnouncementAttachmentDTO struct {
	Name string `json:"name"`
	Size string `json:"size"`
}

type AnnouncementDTO struct {
	N            int                        `json:"n"`
	ID           string                     `json:"id"`
	Title        string                     `json:"title"`
	Preview      string                     `json:"preview"`
	Body         string                     `json:"body"`
	Audience     string                     `json:"audience"`
	Category     string                     `json:"category"`
	CategoryIcon string                     `json:"category_icon"`
	Status       string                     `json:"status"`
	Date         string                     `json:"date"`
	PublishedAt  string                     `json:"published_at,omitempty"`
	Reach        *int                       `json:"reach"`
	Engagement   *int                       `json:"engagement"`
	Clicks       *int                       `json:"clicks"`
	Priority     string                     `json:"priority"`
	Thumb        string                     `json:"thumb"`
	Attachment   *AnnouncementAttachmentDTO `json:"attachment,omitempty"`
}

type AnnouncementsPage struct {
	Now           string            `json:"now"`
	Announcements []AnnouncementDTO `json:"announcements"`
	Totals        map[string]int64  `json:"totals"`
	AudienceSizes map[string]int64  `json:"audience_sizes"`
	Ranges        []string          `json:"ranges"`
	// Figures holds the users the published announcements reached, brought forward ("reach").
	Figures map[string]int64 `json:"figures"`
	// Changes are the tiles' changes on last month in whole percent, brought forward ("change:<tile>").
	Changes map[string]int64 `json:"changes"`
}

type BroadcastDTO struct {
	N        int      `json:"n"`
	ID       string   `json:"id"`
	Title    string   `json:"title"`
	Preview  string   `json:"preview"`
	Audience string   `json:"audience"`
	Channels []string `json:"channels"`
	Status   string   `json:"status"`
	When     string   `json:"when"`
	Reach    *int     `json:"reach"`
	Open     *int     `json:"open"`
	Click    *int     `json:"click"`
	Thumb    string   `json:"thumb"`
}

type BroadcastTemplateDTO struct {
	Title   string `json:"title"`
	Content string `json:"content"`
}

type BroadcastsPage struct {
	Now           string                 `json:"now"`
	Broadcasts    []BroadcastDTO         `json:"broadcasts"`
	Totals        map[string]int64       `json:"totals"`
	AudienceSizes map[string]int64       `json:"audience_sizes"`
	Schools       []string               `json:"schools"`
	Templates     []BroadcastTemplateDTO `json:"templates"`
	Ranges        []string               `json:"ranges"`
	// Figures are messages sent and the open and click rates, from the rows' deliveries plus the earlier ones
	// brought forward ("messages", "reach", "opens", "clicks").
	Figures map[string]int64 `json:"figures"`
	// Changes are the tiles' changes on last month in whole percent, brought forward ("change:<tile>").
	Changes map[string]int64 `json:"changes"`
}

// broadcastDeliveries adds up a sent broadcast's deliveries: one message per person per channel, and the people
// who opened and clicked from its rates.
func broadcastDeliveries(b BroadcastDTO, sum map[string]int64) {
	if b.Reach == nil {
		return
	}
	reach := int64(*b.Reach)
	sum["messages"] += reach * int64(len(b.Channels))
	sum["reach"] += reach
	if b.Open != nil {
		sum["opens"] += int64(math.Round(float64(reach) * float64(*b.Open) / 100))
	}
	if b.Click != nil {
		sum["clicks"] += int64(math.Round(float64(reach) * float64(*b.Click) / 100))
	}
}

// percentOf is n as a whole percent of all, or 0 when there is nothing to divide by.
func percentOf(n, all int64) int64 {
	if all <= 0 {
		return 0
	}
	return int64(math.Round(float64(100*n) / float64(all)))
}

func assetPath(key string) string {
	if key == "" || strings.HasPrefix(key, "/") || strings.HasPrefix(key, "http") {
		return key
	}
	return "/api/v1/site/assets/" + key
}

func (h *Handler) loadAnnouncements(ctx context.Context) (AnnouncementsPage, error) {
	page := AnnouncementsPage{
		Now:           "2026-10-26T07:40:00Z",
		Announcements: []AnnouncementDTO{},
		Totals:        map[string]int64{"all": 0, "Published": 0, "Scheduled": 0, "Draft": 0, "Archived": 0},
		AudienceSizes: map[string]int64{"Students": 31240, "Parents": 18620, "Teachers": 3480, "School Administrators": 412},
		Ranges:        []string{"Oct 1, 2026 – Oct 31, 2026", "Sep 1, 2026 – Sep 30, 2026", "Jul 1, 2026 – Sep 30, 2026"},
		Figures:       map[string]int64{"reach": 0},
		Changes:       map[string]int64{"all": 0, "published": 0, "scheduled": 0},
	}

	rows, err := h.pool.Query(ctx, `
		SELECT ref_id, seq_no, title, preview, body, audience, category, category_icon,
			status, date_label, published_at, reach, engagement, clicks, priority,
			thumb_key, attachment_name, attachment_size
		FROM command_announcements
		ORDER BY created_at DESC, id DESC`)
	if err != nil {
		return page, fmt.Errorf("load announcements: %w", err)
	}
	defer rows.Close()
	counts := map[string]int64{}
	for rows.Next() {
		var a AnnouncementDTO
		var thumbKey, attName, attSize string
		if err := rows.Scan(
			&a.ID, &a.N, &a.Title, &a.Preview, &a.Body, &a.Audience, &a.Category, &a.CategoryIcon,
			&a.Status, &a.Date, &a.PublishedAt, &a.Reach, &a.Engagement, &a.Clicks, &a.Priority,
			&thumbKey, &attName, &attSize,
		); err != nil {
			return page, fmt.Errorf("scan announcement: %w", err)
		}
		a.Thumb = assetPath(thumbKey)
		if attName != "" {
			a.Attachment = &AnnouncementAttachmentDTO{Name: attName, Size: attSize}
		}
		page.Announcements = append(page.Announcements, a)
		counts[a.Status]++
		counts["all"]++
	}
	if err := rows.Err(); err != nil {
		return page, err
	}

	bfRows, err := h.pool.Query(ctx, `
		SELECT measure, amount FROM maple_brought_forward
		WHERE page = 'announcements' AND period = 'all'`)
	if err != nil {
		return page, fmt.Errorf("load announcements brought forward: %w", err)
	}
	defer bfRows.Close()
	base := map[string]int64{}
	for bfRows.Next() {
		var m string
		var amt int64
		if err := bfRows.Scan(&m, &amt); err != nil {
			return page, fmt.Errorf("scan announcements bf: %w", err)
		}
		switch m {
		case "aud_students":
			page.AudienceSizes["Students"] = amt
		case "aud_parents":
			page.AudienceSizes["Parents"] = amt
		case "aud_teachers":
			page.AudienceSizes["Teachers"] = amt
		case "aud_school_admins":
			page.AudienceSizes["School Administrators"] = amt
		case "reach":
			page.Figures["reach"] = amt
		default:
			if strings.HasPrefix(m, "base_") {
				base[strings.TrimPrefix(m, "base_")] = amt
			} else if tile, ok := strings.CutPrefix(m, "change:"); ok {
				page.Changes[tile] = amt
			}
		}
	}
	if err := bfRows.Err(); err != nil {
		return page, err
	}
	for _, k := range []string{"all", "Published", "Scheduled", "Draft", "Archived"} {
		v := base[strings.ToLower(k)] + counts[k]
		if v < 0 {
			v = counts[k]
		}
		page.Totals[k] = v
	}

	return page, nil
}

func (h *Handler) announcements(w http.ResponseWriter, r *http.Request) {
	page, err := h.loadAnnouncements(r.Context())
	if err != nil {
		fail(w, "load announcements", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, page)
}

func (h *Handler) createAnnouncement(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Title string `json:"title"`
	}
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Invalid announcement payload.")
		return
	}
	title := strings.TrimSpace(req.Title)
	if title == "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_title", "Announcement title is required.")
		return
	}
	now := h.now().UTC()
	var created AnnouncementDTO
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		var nextSeq int
		if err := tx.QueryRow(r.Context(), `SELECT COALESCE(MAX(seq_no), 0) + 1 FROM command_announcements`).Scan(&nextSeq); err != nil {
			return err
		}
		refID := fmt.Sprintf("ann-%d-%d", now.UnixMilli(), nextSeq)
		thumbKey := fmt.Sprintf("comms/ann-thumb-%d.png", ((nextSeq-1)%10)+1)
		_, err := tx.Exec(r.Context(), `
			INSERT INTO command_announcements (
				ref_id, seq_no, title, preview, body, audience, category, category_icon,
				status, date_label, published_at, priority, thumb_key, created_at
			) VALUES ($1,$2,$3,'Write the announcement...','','All Users','Platform','screen','Draft','—','','Normal',$4,$5)`,
			refID, nextSeq, title, thumbKey, now)
		if err != nil {
			return err
		}
		created = AnnouncementDTO{
			N: nextSeq, ID: refID, Title: title, Preview: "Write the announcement...", Body: "",
			Audience: "All Users", Category: "Platform", CategoryIcon: "screen",
			Status: "Draft", Date: "—", Priority: "Normal", Thumb: assetPath(thumbKey),
		}
		return nil
	})
	if err != nil {
		fail(w, "create announcement", err)
		return
	}
	page, err := h.loadAnnouncements(r.Context())
	if err != nil {
		fail(w, "reload announcements", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"announcement": created, "page": page})
}

func (h *Handler) editAnnouncement(w http.ResponseWriter, r *http.Request) {
	refID := strings.TrimSpace(chi.URLParam(r, "id"))
	var req struct {
		Title string `json:"title"`
	}
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Invalid title update.")
		return
	}
	title := strings.TrimSpace(req.Title)
	if title == "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_title", "Announcement title is required.")
		return
	}
	tag, err := h.pool.Exec(r.Context(), `UPDATE command_announcements SET title = $1 WHERE ref_id = $2`, title, refID)
	if err != nil {
		fail(w, "edit announcement", err)
		return
	}
	if tag.RowsAffected() == 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Announcement not found.")
		return
	}
	page, err := h.loadAnnouncements(r.Context())
	if err != nil {
		fail(w, "reload announcements after edit", err)
		return
	}
	var updated AnnouncementDTO
	for _, a := range page.Announcements {
		if a.ID == refID {
			updated = a
			break
		}
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"announcement": updated, "page": page})
}

func (h *Handler) publishAnnouncement(w http.ResponseWriter, r *http.Request) {
	refID := strings.TrimSpace(chi.URLParam(r, "id"))
	u := identity.UserFrom(r.Context())
	by := strings.TrimSpace(u.FullName)
	if by == "" {
		by = "Global Administrator"
	}
	nowEat := h.now().In(eat)
	dateLabel := fmt.Sprintf("%s\n%s", nowEat.Format("Jan 2, 2006"), nowEat.Format("03:04 PM"))
	pubAt := fmt.Sprintf("%s, %s by %s", nowEat.Format("Jan 2, 2006"), nowEat.Format("03:04 PM"), by)

	// Publishing delivers the announcement to its audience once: an announcement already published is refused,
	// so it never reaches anyone twice. Reach is the number of people it was delivered to.
	var found, published bool
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		var title, body, audience, status string
		err := tx.QueryRow(r.Context(), `
			SELECT title, body, audience, status FROM command_announcements WHERE ref_id = $1 FOR UPDATE`, refID).
			Scan(&title, &body, &audience, &status)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		if err != nil {
			return err
		}
		found = true
		if status == "Published" {
			published = true
			return nil
		}
		reach, err := deliverToAudience(r.Context(), tx, audience, "announcement", title, body)
		if err != nil {
			return err
		}
		_, err = tx.Exec(r.Context(), `
			UPDATE command_announcements
			SET status = 'Published', date_label = $1, published_at = $2, reach = $3,
				engagement = COALESCE(engagement, 0), clicks = COALESCE(clicks, 0)
			WHERE ref_id = $4`, dateLabel, pubAt, reach, refID)
		return err
	})
	if err != nil {
		fail(w, "publish announcement", err)
		return
	}
	if !found {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Announcement not found.")
		return
	}
	if published {
		httpx.WriteError(w, http.StatusConflict, "already_published", "This announcement is already published.")
		return
	}
	page, err := h.loadAnnouncements(r.Context())
	if err != nil {
		fail(w, "reload announcements after publish", err)
		return
	}
	var updated AnnouncementDTO
	for _, a := range page.Announcements {
		if a.ID == refID {
			updated = a
			break
		}
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"announcement": updated, "page": page})
}

func (h *Handler) scheduleAnnouncement(w http.ResponseWriter, r *http.Request) {
	refID := strings.TrimSpace(chi.URLParam(r, "id"))
	var req struct {
		DateLabel string `json:"date_label"`
	}
	_ = httpx.DecodeJSON(r, &req)
	dateLabel := strings.TrimSpace(req.DateLabel)
	if dateLabel == "" {
		dateLabel = "Oct 30, 2026\n09:00 AM"
	}
	tag, err := h.pool.Exec(r.Context(), `
		UPDATE command_announcements
		SET status = 'Scheduled', date_label = $1
		WHERE ref_id = $2`, dateLabel, refID)
	if err != nil {
		fail(w, "schedule announcement", err)
		return
	}
	if tag.RowsAffected() == 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Announcement not found.")
		return
	}
	page, err := h.loadAnnouncements(r.Context())
	if err != nil {
		fail(w, "reload announcements after schedule", err)
		return
	}
	var updated AnnouncementDTO
	for _, a := range page.Announcements {
		if a.ID == refID {
			updated = a
			break
		}
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"announcement": updated, "page": page})
}

func (h *Handler) archiveAnnouncement(w http.ResponseWriter, r *http.Request) {
	refID := strings.TrimSpace(chi.URLParam(r, "id"))
	tag, err := h.pool.Exec(r.Context(), `
		UPDATE command_announcements SET status = 'Archived' WHERE ref_id = $1`, refID)
	if err != nil {
		fail(w, "archive announcement", err)
		return
	}
	if tag.RowsAffected() == 0 {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Announcement not found.")
		return
	}
	page, err := h.loadAnnouncements(r.Context())
	if err != nil {
		fail(w, "reload announcements after archive", err)
		return
	}
	var updated AnnouncementDTO
	for _, a := range page.Announcements {
		if a.ID == refID {
			updated = a
			break
		}
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"announcement": updated, "page": page})
}

func (h *Handler) duplicateAnnouncement(w http.ResponseWriter, r *http.Request) {
	refID := strings.TrimSpace(chi.URLParam(r, "id"))
	now := h.now().UTC()
	var dup AnnouncementDTO
	var notFound bool
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		var title, preview, body, audience, category, catIcon, priority, thumbKey, attName, attSize string
		err := tx.QueryRow(r.Context(), `
			SELECT title, preview, body, audience, category, category_icon, priority, thumb_key, attachment_name, attachment_size
			FROM command_announcements WHERE ref_id = $1`, refID).
			Scan(&title, &preview, &body, &audience, &category, &catIcon, &priority, &thumbKey, &attName, &attSize)
		if err == pgx.ErrNoRows {
			notFound = true
			return nil
		}
		if err != nil {
			return err
		}
		var nextSeq int
		if err := tx.QueryRow(r.Context(), `SELECT COALESCE(MAX(seq_no), 0) + 1 FROM command_announcements`).Scan(&nextSeq); err != nil {
			return err
		}
		newID := fmt.Sprintf("ann-copy-%d-%d", now.UnixMilli(), nextSeq)
		dupTitle := title + " (Copy)"
		_, err = tx.Exec(r.Context(), `
			INSERT INTO command_announcements (
				ref_id, seq_no, title, preview, body, audience, category, category_icon,
				status, date_label, published_at, priority, thumb_key, attachment_name, attachment_size, created_at
			) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'Draft','—','',$9,$10,$11,$12,$13)`,
			newID, nextSeq, dupTitle, preview, body, audience, category, catIcon, priority, thumbKey, attName, attSize, now)
		if err != nil {
			return err
		}
		dup = AnnouncementDTO{
			N: nextSeq, ID: newID, Title: dupTitle, Preview: preview, Body: body,
			Audience: audience, Category: category, CategoryIcon: catIcon,
			Status: "Draft", Date: "—", Priority: priority, Thumb: assetPath(thumbKey),
		}
		if attName != "" {
			dup.Attachment = &AnnouncementAttachmentDTO{Name: attName, Size: attSize}
		}
		return nil
	})
	if err != nil {
		fail(w, "duplicate announcement", err)
		return
	}
	if notFound {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Announcement not found.")
		return
	}
	page, err := h.loadAnnouncements(r.Context())
	if err != nil {
		fail(w, "reload announcements after duplicate", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"announcement": dup, "page": page})
}

func (h *Handler) loadBroadcasts(ctx context.Context) (BroadcastsPage, error) {
	page := BroadcastsPage{
		Now:           "2026-10-26T07:40:00Z",
		Broadcasts:    []BroadcastDTO{},
		Totals:        map[string]int64{"all": 0, "Scheduled": 0, "Sending": 0, "Completed": 0, "Failed": 0},
		AudienceSizes: map[string]int64{"Students": 31240, "Parents": 18620, "Teachers": 3480, "School Administrators": 412},
		Schools:       []string{},
		Templates:     []BroadcastTemplateDTO{},
		Ranges:        []string{"Oct 1, 2026 – Oct 31, 2026", "Sep 1, 2026 – Sep 30, 2026", "Jul 1, 2026 – Sep 30, 2026"},
		Changes:       map[string]int64{"all": 0, "messages": 0, "open_rate": 0, "click_rate": 0},
	}
	sent := map[string]int64{}

	bRows, err := h.pool.Query(ctx, `
		SELECT ref_id, seq_no, title, preview, audience, channels, status, when_label, reach, open_rate, click_rate, thumb_key
		FROM command_broadcasts
		ORDER BY created_at DESC, id DESC`)
	if err != nil {
		return page, fmt.Errorf("load broadcasts: %w", err)
	}
	defer bRows.Close()
	counts := map[string]int64{}
	for bRows.Next() {
		var b BroadcastDTO
		var thumbKey string
		if err := bRows.Scan(&b.ID, &b.N, &b.Title, &b.Preview, &b.Audience, &b.Channels, &b.Status, &b.When, &b.Reach, &b.Open, &b.Click, &thumbKey); err != nil {
			return page, fmt.Errorf("scan broadcast: %w", err)
		}
		b.Thumb = assetPath(thumbKey)
		page.Broadcasts = append(page.Broadcasts, b)
		broadcastDeliveries(b, sent)
		counts["all"]++
		switch b.Status {
		case "Sent", "Completed":
			counts["Completed"]++
		default:
			counts[b.Status]++
		}
	}
	if err := bRows.Err(); err != nil {
		return page, err
	}

	tRows, err := h.pool.Query(ctx, `
		SELECT title, content FROM command_broadcast_templates ORDER BY sort_order ASC, id ASC`)
	if err != nil {
		return page, fmt.Errorf("load broadcast templates: %w", err)
	}
	defer tRows.Close()
	for tRows.Next() {
		var tpl BroadcastTemplateDTO
		if err := tRows.Scan(&tpl.Title, &tpl.Content); err != nil {
			return page, fmt.Errorf("scan broadcast template: %w", err)
		}
		page.Templates = append(page.Templates, tpl)
	}
	if err := tRows.Err(); err != nil {
		return page, err
	}

	sRows, err := h.pool.Query(ctx, `SELECT name FROM schools_school ORDER BY name ASC LIMIT 40`)
	if err == nil {
		defer sRows.Close()
		for sRows.Next() {
			var name string
			if scanErr := sRows.Scan(&name); scanErr == nil && strings.TrimSpace(name) != "" {
				page.Schools = append(page.Schools, name)
			}
		}
	}
	if len(page.Schools) == 0 {
		page.Schools = []string{"Green Valley Academy", "Bright Future School", "St. Mark's College", "Hope International", "Sunrise Primary", "Cornerstone Academy"}
	}

	bfRows, err := h.pool.Query(ctx, `
		SELECT page, measure, amount FROM maple_brought_forward
		WHERE page IN ('broadcasts', 'announcements') AND period = 'all'`)
	if err != nil {
		return page, fmt.Errorf("load broadcasts bf: %w", err)
	}
	defer bfRows.Close()
	base := map[string]int64{}
	for bfRows.Next() {
		var p, m string
		var amt int64
		if err := bfRows.Scan(&p, &m, &amt); err != nil {
			return page, fmt.Errorf("scan broadcasts bf: %w", err)
		}
		if p == "broadcasts" {
			switch tile, isChange := strings.CutPrefix(m, "change:"); {
			case strings.HasPrefix(m, "base_"):
				base[strings.TrimPrefix(m, "base_")] = amt
			case isChange:
				page.Changes[tile] = amt
			case m == "messages" || m == "reach" || m == "opens" || m == "clicks":
				sent[m] += amt
			}
		} else if p == "announcements" {
			switch m {
			case "aud_students":
				page.AudienceSizes["Students"] = amt
			case "aud_parents":
				page.AudienceSizes["Parents"] = amt
			case "aud_teachers":
				page.AudienceSizes["Teachers"] = amt
			case "aud_school_admins":
				page.AudienceSizes["School Administrators"] = amt
			}
		}
	}
	if err := bfRows.Err(); err != nil {
		return page, err
	}
	for _, k := range []string{"all", "Scheduled", "Sending", "Completed", "Failed"} {
		v := base[strings.ToLower(k)] + counts[k]
		if v < 0 {
			v = counts[k]
		}
		page.Totals[k] = v
	}
	page.Figures = map[string]int64{
		"messages":   sent["messages"],
		"open_rate":  percentOf(sent["opens"], sent["reach"]),
		"click_rate": percentOf(sent["clicks"], sent["reach"]),
	}

	return page, nil
}

func (h *Handler) broadcasts(w http.ResponseWriter, r *http.Request) {
	page, err := h.loadBroadcasts(r.Context())
	if err != nil {
		fail(w, "load broadcasts", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, page)
}

func (h *Handler) createBroadcast(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Title     string   `json:"title"`
		Content   string   `json:"content"`
		Audience  string   `json:"audience"`
		Channels  []string `json:"channels"`
		When      string   `json:"when"`
		WhenLabel string   `json:"when_label"`
		Reach     int      `json:"reach"` // sent by the page, ignored: reach is counted from the deliveries
	}
	if err := httpx.DecodeJSON(r, &req); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "bad_request", "Invalid broadcast payload.")
		return
	}
	title := strings.TrimSpace(req.Title)
	content := strings.TrimSpace(req.Content)
	if title == "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_title", "Add a message title.")
		return
	}
	if content == "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_content", "Write the message content.")
		return
	}
	if len(req.Channels) == 0 {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_channels", "Choose at least one channel.")
		return
	}
	audience := strings.TrimSpace(req.Audience)
	switch audience {
	case "Students", "All Users", "Parents", "Teachers":
	default:
		audience = "All Users"
	}
	later := req.When == "later"
	status := "Sending"
	whenLabel := "Sending now"
	if later {
		status = "Scheduled"
		whenLabel = strings.TrimSpace(req.WhenLabel)
		if whenLabel == "" {
			whenLabel = "Oct 28, 2026\n10:00 AM"
		}
	}
	preview := content
	if len(preview) > 44 {
		preview = preview[:44] + "..."
	}
	u := identity.UserFrom(r.Context())
	by := strings.TrimSpace(u.FullName)
	if by == "" {
		by = "Global Administrator"
	}
	now := h.now().UTC()

	var created BroadcastDTO
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		var nextSeq int
		if err := tx.QueryRow(r.Context(), `SELECT COALESCE(MAX(seq_no), 0) + 1 FROM command_broadcasts`).Scan(&nextSeq); err != nil {
			return err
		}
		refID := fmt.Sprintf("bc-%d-%d", now.UnixMilli(), nextSeq)
		thumbKey := fmt.Sprintf("comms/ann-thumb-%d.png", ((nextSeq+2)%10)+1)
		// A broadcast sent now reaches its audience's inboxes at once; its reach is the people it reached, never
		// the figure the page sent. A scheduled one has no reach until it is sent.
		var reachPtr *int
		if !later {
			reached, err := deliverToAudience(r.Context(), tx, audience, "broadcast", title, content)
			if err != nil {
				return err
			}
			n := int(reached)
			reachPtr = &n
		}
		_, err := tx.Exec(r.Context(), `
			INSERT INTO command_broadcasts (
				ref_id, seq_no, title, preview, content, audience, channels, status,
				when_label, reach, thumb_key, created_by, created_at
			) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
			refID, nextSeq, title, preview, content, audience, req.Channels, status,
			whenLabel, reachPtr, thumbKey, by, now)
		if err != nil {
			return err
		}
		created = BroadcastDTO{
			N: nextSeq, ID: refID, Title: title, Preview: preview, Audience: audience,
			Channels: req.Channels, Status: status, When: whenLabel, Reach: reachPtr,
			Thumb: assetPath(thumbKey),
		}
		return nil
	})
	if err != nil {
		fail(w, "create broadcast", err)
		return
	}
	page, err := h.loadBroadcasts(r.Context())
	if err != nil {
		fail(w, "reload broadcasts", err)
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"broadcast": created, "page": page})
}
