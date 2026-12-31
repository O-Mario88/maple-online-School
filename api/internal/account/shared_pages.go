package account

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

const (
	pathSharedCheckout  = "/api/v1/shared/checkout/"
	pathSharedConcerns  = "/api/v1/shared/concerns/"
	pathSharedClassroom = "/api/v1/shared/classroom/"
)

// ---- Checkout DTOs -----------------------------------------------------------

type CheckoutOrderRecord struct {
	ID            int64     `json:"id"`
	ReceiptRef    string    `json:"receipt_ref"`
	Item          string    `json:"item"`
	Seller        string    `json:"seller"`
	PriceUGX      int64     `json:"price_ugx"`
	WalletApplied int64     `json:"wallet_applied_ugx"`
	DueUGX        int64     `json:"due_ugx"`
	PaymentMethod string    `json:"payment_method"`
	PhoneNumber   string    `json:"phone_number"`
	Status        string    `json:"status"`
	CreatedAt     time.Time `json:"created_at"`
}

type SharedCheckoutResponse struct {
	Item      string                `json:"item"`
	Seller    string                `json:"seller"`
	PriceUGX  int64                 `json:"price_ugx"`
	WalletUGX int64                 `json:"wallet_ugx"`
	Methods   []string              `json:"methods"`
	Guarantee string                `json:"guarantee"`
	Orders    []CheckoutOrderRecord `json:"orders"`
}

type CheckoutPayInput struct {
	Item          string `json:"item"`
	Seller        string `json:"seller"`
	PriceUGX      int64  `json:"price_ugx"`
	UseWallet     bool   `json:"use_wallet"`
	PaymentMethod string `json:"payment_method"`
	PhoneNumber   string `json:"phone_number"`
}

// ---- Concerns DTOs -----------------------------------------------------------

type ConcernReportRecord struct {
	ID           int64     `json:"id"`
	Kind         string    `json:"kind"`
	Description  string    `json:"description"`
	AttachScreen bool      `json:"attach_screen"`
	ScreenPath   string    `json:"screen_path"`
	Status       string    `json:"status"`
	TicketRef    string    `json:"ticket_ref,omitempty"`
	CreatedAt    time.Time `json:"created_at"`
}

type SharedConcernsResponse struct {
	Kinds    []string              `json:"kinds"`
	Promise  string                `json:"promise"`
	Helpline string                `json:"helpline"`
	Reports  []ConcernReportRecord `json:"reports"`
}

type ConcernSubmitInput struct {
	Kind         string `json:"kind"`
	Description  string `json:"description"`
	AttachScreen bool   `json:"attach_screen"`
	ScreenPath   string `json:"screen_path"`
}

// ---- Classroom DTOs ----------------------------------------------------------

type ClassroomChatRecord struct {
	ID         int64     `json:"id"`
	SenderName string    `json:"sender_name"`
	Body       string    `json:"body"`
	CreatedAt  time.Time `json:"created_at"`
}

type SharedClassroomResponse struct {
	Slug         string                `json:"slug"`
	Room         json.RawMessage       `json:"room"`
	LiveMessages []ClassroomChatRecord `json:"live_messages"`
}

func (h *Handler) mountSharedPages(r chi.Router) {
	r.Group(func(r chi.Router) {
		r.Use(h.requireUser)
		r.Get(pathSharedClassroom+"{slug}/", h.getSharedClassroom)
		r.Get(pathSharedCheckout, h.getSharedCheckout)
		r.Post(pathSharedCheckout+"pay/", h.postSharedCheckoutPay)
		r.Get(pathSharedConcerns, h.getSharedConcerns)
		r.Post(pathSharedConcerns, h.postSharedConcern)
		r.Post(pathSharedClassroom+"{slug}/chat/", h.postClassroomChat)
		r.Post(pathWhatsAppSupport, h.postWhatsAppSupport)
		r.Post(pathExtension, h.postExtension)
	})
}

func (h *Handler) getSharedCheckout(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	resp := SharedCheckoutResponse{
		Item:      "P7 Mathematics Revision Bootcamp",
		Seller:    "Maple Online School",
		PriceUGX:  25000,
		WalletUGX: 10000,
		Methods:   []string{"MTN MoMo", "Airtel Money", "Card"},
		Guarantee: "Protected payment. Full refund within 7 days if a live class does not run.",
		Orders:    []CheckoutOrderRecord{},
	}

	var methodsRaw []byte
	err := h.pool.QueryRow(r.Context(), `
		SELECT item_title, seller_name, price_ugx, wallet_default_ugx, methods_json, guarantee_text
		  FROM shared_checkout_config WHERE id = 1`).Scan(
		&resp.Item, &resp.Seller, &resp.PriceUGX, &resp.WalletUGX, &methodsRaw, &resp.Guarantee)
	if err == nil && len(methodsRaw) > 0 {
		var m []string
		if json.Unmarshal(methodsRaw, &m) == nil && len(m) > 0 {
			resp.Methods = m
		}
	}

	// If user has a real wallet balance in tutoring_wallets, prefer it when positive.
	var realBalance int64
	if err := h.pool.QueryRow(r.Context(), `SELECT balance_minor FROM tutoring_wallets WHERE user_id = $1`, user.ID).Scan(&realBalance); err == nil && realBalance > 0 {
		resp.WalletUGX = realBalance
	}

	rows, err := h.pool.Query(r.Context(), `
		SELECT id, receipt_ref, item_title, seller_name, price_ugx, wallet_applied_ugx, due_ugx, payment_method, phone_number, status, created_at
		  FROM shared_checkout_orders
		 WHERE user_id = $1
		 ORDER BY created_at DESC LIMIT 10`, user.ID)
	if err == nil {
		defer rows.Close()
		for rows.Next() {
			var o CheckoutOrderRecord
			if rows.Scan(&o.ID, &o.ReceiptRef, &o.Item, &o.Seller, &o.PriceUGX, &o.WalletApplied, &o.DueUGX, &o.PaymentMethod, &o.PhoneNumber, &o.Status, &o.CreatedAt) == nil {
				resp.Orders = append(resp.Orders, o)
			}
		}
	}
	httpx.WriteJSON(w, http.StatusOK, resp)
}

func (h *Handler) postSharedCheckoutPay(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	if !h.testPayments {
		httpx.WriteError(w, http.StatusServiceUnavailable, "no_provider", "Paying here isn't connected yet. Nothing was charged.")
		return
	}
	var in CheckoutPayInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_json", "Send a valid checkout payment payload.")
		return
	}
	method := strings.TrimSpace(in.PaymentMethod)
	if method == "" {
		method = "MTN MoMo"
	}
	if method != "Card" && strings.TrimSpace(in.PhoneNumber) == "" {
		httpx.WriteError(w, http.StatusBadRequest, "missing_phone", "Enter your mobile money phone number.")
		return
	}

	var cfgItem, cfgSeller string
	var cfgPrice, cfgWallet int64
	if err := h.pool.QueryRow(r.Context(), `
		SELECT item_title, seller_name, price_ugx, wallet_default_ugx FROM shared_checkout_config WHERE id = 1`).Scan(
		&cfgItem, &cfgSeller, &cfgPrice, &cfgWallet); err != nil {
		cfgItem = "Maple Learning Pass"
		cfgSeller = "Maple Online School"
		cfgPrice = 25000
		cfgWallet = 10000
	}

	item := strings.TrimSpace(in.Item)
	if item == "" {
		item = cfgItem
	}
	seller := strings.TrimSpace(in.Seller)
	if seller == "" {
		seller = cfgSeller
	}
	// Always use authoritative server-side price; never trust client-supplied price_ugx.
	price := cfgPrice
	if price <= 0 {
		httpx.WriteError(w, http.StatusInternalServerError, "invalid_config", "Checkout pricing is unavailable.")
		return
	}
	walletApplied := int64(0)
	if in.UseWallet {
		var realBalance int64
		if err := h.pool.QueryRow(r.Context(), `SELECT balance_minor FROM tutoring_wallets WHERE user_id = $1`, user.ID).Scan(&realBalance); err == nil && realBalance > 0 {
			walletApplied = realBalance
		}
		if walletApplied > price {
			walletApplied = price
		}
	}
	due := price - walletApplied
	receiptRef := fmt.Sprintf("MPL-CHK-%d", time.Now().UnixNano()%1_000_000_000)

	var order CheckoutOrderRecord
	err := h.pool.QueryRow(r.Context(), `
		INSERT INTO shared_checkout_orders
		    (user_id, receipt_ref, item_title, seller_name, price_ugx, wallet_applied_ugx, due_ugx, payment_method, phone_number, status)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'completed')
		RETURNING id, receipt_ref, item_title, seller_name, price_ugx, wallet_applied_ugx, due_ugx, payment_method, phone_number, status, created_at`,
		user.ID, receiptRef, item, seller, price, walletApplied, due, method, strings.TrimSpace(in.PhoneNumber)).Scan(
		&order.ID, &order.ReceiptRef, &order.Item, &order.Seller, &order.PriceUGX, &order.WalletApplied,
		&order.DueUGX, &order.PaymentMethod, &order.PhoneNumber, &order.Status, &order.CreatedAt)
	if err != nil {
		serverError(w, fmt.Errorf("create checkout order: %w", err))
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, order)
}

func (h *Handler) getSharedConcerns(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	resp := SharedConcernsResponse{
		Kinds:    []string{"Child safety", "Wrong or harmful content", "Harassment", "Payment or billing", "Technical issue"},
		Promise:  "Our Trust & Safety team reviews every report within 2 hours.",
		Helpline: "Call the Uganda child helpline on 116 (free).",
		Reports:  []ConcernReportRecord{},
	}
	var kindsRaw []byte
	err := h.pool.QueryRow(r.Context(), `SELECT kinds_json, promise_text, helpline_text FROM shared_concern_config WHERE id = 1`).Scan(
		&kindsRaw, &resp.Promise, &resp.Helpline)
	if err == nil && len(kindsRaw) > 0 {
		var ks []string
		if json.Unmarshal(kindsRaw, &ks) == nil && len(ks) > 0 {
			resp.Kinds = ks
		}
	}
	rows, err := h.pool.Query(r.Context(), `
		SELECT id, kind, description, attach_screen, screen_path, status, created_at
		  FROM shared_concern_reports
		 WHERE reporter_user_id = $1
		 ORDER BY created_at DESC LIMIT 20`, user.ID)
	if err == nil {
		defer rows.Close()
		for rows.Next() {
			var rec ConcernReportRecord
			if rows.Scan(&rec.ID, &rec.Kind, &rec.Description, &rec.AttachScreen, &rec.ScreenPath, &rec.Status, &rec.CreatedAt) == nil {
				resp.Reports = append(resp.Reports, rec)
			}
		}
	}
	httpx.WriteJSON(w, http.StatusOK, resp)
}

// ordinaryConcerns are the reasons that aren't about how someone was treated.
var ordinaryConcerns = []string{"payment", "billing", "technical", "something else"}

// urgentConcern says a report is about someone's safety, to be answered within four hours. A reason Maple doesn't know
// is urgent, so one added later isn't missed.
func urgentConcern(kind string) bool {
	low := strings.ToLower(kind)
	return !slices.ContainsFunc(ordinaryConcerns, func(word string) bool { return strings.Contains(low, word) })
}

func (h *Handler) postSharedConcern(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	var in ConcernSubmitInput
	if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_json", "Send a valid concern payload.")
		return
	}
	kind := strings.TrimSpace(in.Kind)
	if kind == "" {
		httpx.WriteError(w, http.StatusBadRequest, "missing_kind", "Pick what the concern is about.")
		return
	}
	var rec ConcernReportRecord
	desc := strings.TrimSpace(in.Description)
	screenPath := strings.TrimSpace(in.ScreenPath)
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		if err := tx.QueryRow(r.Context(), `
			INSERT INTO shared_concern_reports (reporter_user_id, kind, description, attach_screen, screen_path, status)
			VALUES ($1, $2, $3, $4, $5, 'received')
			RETURNING id, kind, description, attach_screen, screen_path, status, created_at`,
			user.ID, kind, desc, in.AttachScreen, screenPath).Scan(
			&rec.ID, &rec.Kind, &rec.Description, &rec.AttachScreen, &rec.ScreenPath, &rec.Status, &rec.CreatedAt); err != nil {
			return fmt.Errorf("insert concern report: %w", err)
		}

		// Escalate directly into Command Support Escalations so Platform Admins see safeguarding reports immediately.
		ticketRef := fmt.Sprintf("SAFE-%d", rec.ID)
		status := "Open"
		slaHours := 24
		if urgentConcern(kind) {
			status = "Escalated"
			slaHours = 4
		}
		subject := fmt.Sprintf("Concern report: %s", kind)
		if len(subject) > 200 {
			subject = subject[:200]
		}
		requester := strings.TrimSpace(user.FullName)
		if requester == "" {
			requester = strings.TrimSpace(user.Email)
		}
		if requester == "" {
			requester = fmt.Sprintf("User #%d", user.ID)
		}
		if len(requester) > 120 {
			requester = requester[:120]
		}
		body := desc
		if body == "" {
			body = fmt.Sprintf("Submitted %s concern.", kind)
		}
		if in.AttachScreen && screenPath != "" {
			body = fmt.Sprintf("%s\n\nAttached page: %s", body, screenPath)
		}
		if len(body) > 4000 {
			body = body[:4000]
		}
		room := screenPath
		if len(room) > 200 {
			room = room[:200]
		}

		var ticketID int64
		if err := tx.QueryRow(r.Context(), `
			INSERT INTO command_support_tickets (
				ref, position, subject, category, requester, email, tenant,
				priority, status, created_at, sla_hours, level, description, room
			) VALUES (
				$1, COALESCE((SELECT MAX(position) FROM command_support_tickets), 0) + 1,
				$2, 'Safeguarding', $3, $4, 'Platform',
				'High', $5, $6, $7, 'L2 Safeguarding', $8, $9
			) RETURNING id`,
			ticketRef, subject, requester, strings.TrimSpace(user.Email), status, rec.CreatedAt, slaHours, body, room).Scan(&ticketID); err != nil {
			return fmt.Errorf("create safeguarding support ticket: %w", err)
		}
		if _, err := tx.Exec(r.Context(), `
			INSERT INTO command_support_messages (ticket_id, position, at, author, body)
			VALUES ($1, 1, $2, $3, $4)`,
			ticketID, rec.CreatedAt, requester, body); err != nil {
			return fmt.Errorf("create safeguarding support message: %w", err)
		}
		rec.TicketRef = ticketRef
		return nil
	})
	if err != nil {
		serverError(w, fmt.Errorf("submit concern report: %w", err))
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, rec)
}

func (h *Handler) getSharedClassroom(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	slug := strings.TrimSpace(chi.URLParam(r, "slug"))
	if slug == "" {
		slug = "default"
	}

	var foundSlug, title, board, teacher, stageAsset, notesTitle, notesKeyPoint, pollQuestion, recording string
	var studentsCount, elapsedSec, lengthSec, chatCount int
	var notesSteps, notesExamples, pollOptions []string
	var pollVotes []int32

	err := h.pool.QueryRow(ctx, `
		SELECT slug, title, board_label, students_count, teacher_name, elapsed_seconds, length_seconds,
		       stage_asset, chat_count, notes_title, notes_steps, notes_key_point, notes_examples,
		       poll_question, poll_options, poll_votes, recording_notice
		  FROM shared_classroom_rooms
		 WHERE slug = $1`, slug).Scan(
		&foundSlug, &title, &board, &studentsCount, &teacher, &elapsedSec, &lengthSec,
		&stageAsset, &chatCount, &notesTitle, &notesSteps, &notesKeyPoint, &notesExamples,
		&pollQuestion, &pollOptions, &pollVotes, &recording,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "This live classroom is not available.")
		return
	}
	if err != nil {
		serverError(w, fmt.Errorf("load classroom %s: %w", slug, err))
		return
	}

	tiles := []map[string]any{}
	if rows, err := h.pool.Query(ctx, `
		SELECT name, photo_asset, speaking FROM shared_classroom_tiles
		 WHERE room_slug = $1 ORDER BY sort_order ASC, id ASC`, foundSlug); err == nil {
		for rows.Next() {
			var name, photo string
			var speaking bool
			if rows.Scan(&name, &photo, &speaking) == nil {
				tiles = append(tiles, map[string]any{"name": name, "photo": photo, "speaking": speaking})
			}
		}
		rows.Close()
	}

	participants := []map[string]any{}
	if rows, err := h.pool.Query(ctx, `
		SELECT name, role, mic_state, hand_raised, note, photo_asset
		  FROM shared_classroom_participants
		 WHERE room_slug = $1 ORDER BY sort_order ASC, id ASC`, foundSlug); err == nil {
		for rows.Next() {
			var name, role, mic, note, photo string
			var hand bool
			if rows.Scan(&name, &role, &mic, &hand, &note, &photo) == nil {
				participants = append(participants, map[string]any{
					"name": name, "role": role, "mic": mic, "hand": hand, "note": note, "photo": photo,
				})
			}
		}
		rows.Close()
	}

	transcript := []map[string]any{}
	if rows, err := h.pool.Query(ctx, `
		SELECT at_label, speaker, body FROM shared_classroom_transcripts
		 WHERE room_slug = $1 ORDER BY sort_order ASC, id ASC`, foundSlug); err == nil {
		for rows.Next() {
			var at, who, body string
			if rows.Scan(&at, &who, &body) == nil {
				transcript = append(transcript, map[string]any{"at": at, "who": who, "text": body})
			}
		}
		rows.Close()
	}

	assignments := []map[string]any{}
	if rows, err := h.pool.Query(ctx, `
		SELECT title, kind, due_label, tint_hex, soft_hex, status
		  FROM shared_classroom_assignments
		 WHERE room_slug = $1 ORDER BY sort_order ASC, id ASC`, foundSlug); err == nil {
		for rows.Next() {
			var t, k, due, tint, soft, st string
			if rows.Scan(&t, &k, &due, &tint, &soft, &st) == nil {
				assignments = append(assignments, map[string]any{
					"title": t, "kind": k, "due": due, "tint": tint, "soft": soft, "status": st,
				})
			}
		}
		rows.Close()
	}

	resources := []map[string]any{}
	if rows, err := h.pool.Query(ctx, `
		SELECT title, meta FROM shared_classroom_resources
		 WHERE room_slug = $1 ORDER BY sort_order ASC, id ASC`, foundSlug); err == nil {
		for rows.Next() {
			var t, meta string
			if rows.Scan(&t, &meta) == nil {
				resources = append(resources, map[string]any{"title": t, "meta": meta})
			}
		}
		rows.Close()
	}

	breakouts := []map[string]any{}
	if rows, err := h.pool.Query(ctx, `
		SELECT name, members_count FROM shared_classroom_breakouts
		 WHERE room_slug = $1 ORDER BY sort_order ASC, id ASC`, foundSlug); err == nil {
		for rows.Next() {
			var name string
			var cnt int
			if rows.Scan(&name, &cnt) == nil {
				breakouts = append(breakouts, map[string]any{"name": name, "members": cnt})
			}
		}
		rows.Close()
	}

	chat := []map[string]any{}
	msgs := []ClassroomChatRecord{}
	if rows, err := h.pool.Query(ctx, `
		SELECT id, sender_name, body, time_label, photo_asset, is_teacher, created_at
		  FROM shared_classroom_chat
		 WHERE room_slug = $1
		 ORDER BY id ASC LIMIT 50`, foundSlug); err == nil {
		for rows.Next() {
			var m ClassroomChatRecord
			var tl, photo string
			var isTeacher bool
			if rows.Scan(&m.ID, &m.SenderName, &m.Body, &tl, &photo, &isTeacher, &m.CreatedAt) == nil {
				msgs = append(msgs, m)
				if tl == "" {
					tl = m.CreatedAt.Format("3:04 PM")
				}
				chat = append(chat, map[string]any{
					"who": m.SenderName, "at": tl, "text": m.Body, "photo": photo, "teacher": isTeacher,
				})
			}
		}
		rows.Close()
	}

	roomObj := map[string]any{
		"slug":           foundSlug,
		"title":          title,
		"board":          board,
		"students":       studentsCount,
		"teacher":        teacher,
		"elapsedSeconds": elapsedSec,
		"lengthSeconds":  lengthSec,
		"stage":          stageAsset,
		"tiles":          tiles,
		"participants":   participants,
		"chat":           chat,
		"chatCount":      chatCount,
		"transcript":     transcript,
		"notes": map[string]any{
			"title":    notesTitle,
			"steps":    nonNilStrings(notesSteps),
			"keyPoint": notesKeyPoint,
			"examples": nonNilStrings(notesExamples),
		},
		"assignments": assignments,
		"resources":   resources,
		"poll": map[string]any{
			"question": pollQuestion,
			"options":  nonNilStrings(pollOptions),
			"votes":    int32ToInt(pollVotes),
		},
		"rooms":     breakouts,
		"recording": recording,
	}
	raw, err := json.Marshal(roomObj)
	if err != nil {
		serverError(w, err)
		return
	}

	httpx.WriteJSON(w, http.StatusOK, SharedClassroomResponse{
		Slug:         foundSlug,
		Room:         raw,
		LiveMessages: msgs,
	})
}

func (h *Handler) postClassroomChat(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	slug := strings.TrimSpace(chi.URLParam(r, "slug"))
	var body struct {
		Body string `json:"body"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || strings.TrimSpace(body.Body) == "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid_body", "Message text is required.")
		return
	}
	sender := strings.TrimSpace(user.FullName)
	if sender == "" {
		sender = "Learner"
	}
	var rec ClassroomChatRecord
	err := h.pool.QueryRow(r.Context(), `
		INSERT INTO shared_classroom_chat (room_slug, sender_name, body)
		VALUES ($1, $2, $3)
		RETURNING id, sender_name, body, created_at`,
		slug, sender, strings.TrimSpace(body.Body)).Scan(&rec.ID, &rec.SenderName, &rec.Body, &rec.CreatedAt)
	if err != nil {
		serverError(w, fmt.Errorf("post classroom chat: %w", err))
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, rec)
}
