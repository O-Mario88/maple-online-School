package account

// "Chat with support on WhatsApp" on the help page (audit D-38): the account asks Maple's support team to message
// it on WhatsApp. The ask is a ticket in Command › Security › Support & Escalations, carrying the number to message,
// so the team answers it like any other ticket. One open ask per account: asking again answers with the open one.

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

const (
	pathWhatsAppSupport = "/api/v1/shared/whatsapp-support/"
	whatsAppCategory    = "WhatsApp"
	// whatsAppSLAHours is how soon support answers, as the help page promises.
	whatsAppSLAHours = 1
	maxRequester     = 120
	// platformTenant is who a ticket is for when no school is asking.
	platformTenant = "Platform"
)

// supportAsk answers an ask with the ticket it opened, or the one already open.
type supportAsk struct {
	TicketRef string `json:"ticket_ref"`
}

var errNoPhone = errors.New("the account has no phone number")

func (h *Handler) postWhatsAppSupport(w http.ResponseWriter, r *http.Request) {
	user := identity.UserFrom(r.Context())
	var ref string
	created := false
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		var phone string
		if err := tx.QueryRow(r.Context(), `SELECT COALESCE(phone, '') FROM accounts_user WHERE id = $1 FOR UPDATE`, user.ID).Scan(&phone); err != nil {
			return fmt.Errorf("read the account's phone: %w", err)
		}
		if phone = strings.TrimSpace(phone); phone == "" {
			return errNoPhone
		}
		err := tx.QueryRow(r.Context(), `SELECT ref FROM command_support_tickets
			WHERE category = $1 AND email = $2 AND status <> 'Resolved' ORDER BY id DESC LIMIT 1`, whatsAppCategory, user.Email).Scan(&ref)
		if err == nil {
			return nil
		}
		if !errors.Is(err, pgx.ErrNoRows) {
			return fmt.Errorf("find an open WhatsApp ask: %w", err)
		}
		ref, err = openWhatsAppTicket(r.Context(), tx, user, phone)
		created = err == nil
		return err
	})
	if errors.Is(err, errNoPhone) {
		httpx.WriteError(w, http.StatusBadRequest, "no_phone", "Add your phone number on your account page so support can message you on WhatsApp.")
		return
	}
	if err != nil {
		serverError(w, fmt.Errorf("ask to chat on WhatsApp: %w", err))
		return
	}
	code := http.StatusOK
	if created {
		code = http.StatusCreated
	}
	httpx.WriteJSON(w, code, supportAsk{TicketRef: ref})
}

// openWhatsAppTicket opens the ticket and its first message, and answers its reference.
func openWhatsAppTicket(ctx context.Context, tx pgx.Tx, user identity.User, phone string) (string, error) {
	return openTicket(ctx, tx, user, ticketIn{prefix: "WA", subject: "Asked to chat on WhatsApp", category: whatsAppCategory, tenant: platformTenant,
		slaHours: whatsAppSLAHours, body: fmt.Sprintf("%s asked to chat with support on WhatsApp. Message them at %s.", requesterName(user), phone)})
}

// ticketIn is a ticket an account opens for itself in Command's Support & Escalations.
type ticketIn struct {
	prefix, subject, category, tenant, body string
	slaHours                                int
}

// openTicket opens the ticket and its first message, and answers its reference.
func openTicket(ctx context.Context, tx pgx.Tx, user identity.User, in ticketIn) (string, error) {
	var id int64
	if err := tx.QueryRow(ctx, `SELECT nextval(pg_get_serial_sequence('command_support_tickets', 'id'))`).Scan(&id); err != nil {
		return "", fmt.Errorf("number the ticket: %w", err)
	}
	ref := fmt.Sprintf("%s-%d", in.prefix, id)
	name := requesterName(user)
	now := time.Now()
	if _, err := tx.Exec(ctx, `INSERT INTO command_support_tickets (
			id, ref, position, subject, category, requester, email, tenant, priority, status, created_at, sla_hours, level, description
		) VALUES ($1, $2, COALESCE((SELECT MAX(position) FROM command_support_tickets), 0) + 1,
			$3, $4, $5, $6, $7, 'Medium', 'Open', $8, $9, 'L1', $10)`,
		id, ref, in.subject, in.category, name, strings.TrimSpace(user.Email), in.tenant, now, in.slaHours, in.body); err != nil {
		return "", fmt.Errorf("open the %s ticket: %w", in.prefix, err)
	}
	if _, err := tx.Exec(ctx, `INSERT INTO command_support_messages (ticket_id, position, at, author, body) VALUES ($1, 1, $2, $3, $4)`,
		id, now, name, in.body); err != nil {
		return "", fmt.Errorf("the %s ticket's message: %w", in.prefix, err)
	}
	return ref, nil
}

// requesterName is who the ticket is from: their name, else their email, else their account number.
func requesterName(user identity.User) string {
	name := strings.TrimSpace(user.FullName)
	if name == "" {
		name = strings.TrimSpace(user.Email)
	}
	if name == "" {
		name = fmt.Sprintf("User #%d", user.ID)
	}
	if len(name) > maxRequester {
		name = name[:maxRequester]
	}
	return name
}
