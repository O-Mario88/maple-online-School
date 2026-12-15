package account

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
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
	// Public read for live classroom preview/room payload (works for signed-in or guest viewers).
	r.Get(pathSharedClassroom+"{slug}/", h.getSharedClassroom)

	r.Group(func(r chi.Router) {
		r.Use(h.requireUser)
		r.Get(pathSharedCheckout, h.getSharedCheckout)
		r.Post(pathSharedCheckout+"pay/", h.postSharedCheckoutPay)
		r.Get(pathSharedConcerns, h.getSharedConcerns)
		r.Post(pathSharedConcerns, h.postSharedConcern)
		r.Post(pathSharedClassroom+"{slug}/chat/", h.postClassroomChat)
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
	price := in.PriceUGX
	if price <= 0 {
		price = cfgPrice
	}
	walletApplied := int64(0)
	if in.UseWallet {
		walletApplied = cfgWallet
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
	err := h.pool.QueryRow(r.Context(), `
		INSERT INTO shared_concern_reports (reporter_user_id, kind, description, attach_screen, screen_path, status)
		VALUES ($1, $2, $3, $4, $5, 'received')
		RETURNING id, kind, description, attach_screen, screen_path, status, created_at`,
		user.ID, kind, strings.TrimSpace(in.Description), in.AttachScreen, strings.TrimSpace(in.ScreenPath)).Scan(
		&rec.ID, &rec.Kind, &rec.Description, &rec.AttachScreen, &rec.ScreenPath, &rec.Status, &rec.CreatedAt)
	if err != nil {
		serverError(w, fmt.Errorf("submit concern report: %w", err))
		return
	}
	httpx.WriteJSON(w, http.StatusCreated, rec)
}

func (h *Handler) getSharedClassroom(w http.ResponseWriter, r *http.Request) {
	slug := strings.TrimSpace(chi.URLParam(r, "slug"))
	if slug == "" {
		slug = "default"
	}
	var raw []byte
	var foundSlug string
	err := h.pool.QueryRow(r.Context(), `
		SELECT slug, payload_json FROM shared_classroom_rooms WHERE slug = $1`, slug).Scan(&foundSlug, &raw)
	if errors.Is(err, pgx.ErrNoRows) {
		err = h.pool.QueryRow(r.Context(), `
			SELECT slug, payload_json FROM shared_classroom_rooms ORDER BY slug ASC LIMIT 1`).Scan(&foundSlug, &raw)
	}
	if errors.Is(err, pgx.ErrNoRows) {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "This live classroom is not available.")
		return
	}
	if err != nil {
		serverError(w, fmt.Errorf("load classroom %s: %w", slug, err))
		return
	}

	msgs := []ClassroomChatRecord{}
	rows, err := h.pool.Query(r.Context(), `
		SELECT id, sender_name, body, created_at
		  FROM shared_classroom_chat
		 WHERE room_slug = $1
		 ORDER BY id ASC LIMIT 50`, foundSlug)
	if err == nil {
		defer rows.Close()
		for rows.Next() {
			var m ClassroomChatRecord
			if rows.Scan(&m.ID, &m.SenderName, &m.Body, &m.CreatedAt) == nil {
				msgs = append(msgs, m)
			}
		}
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
