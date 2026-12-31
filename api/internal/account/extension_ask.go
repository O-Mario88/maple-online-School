package account

// "Request a short extension" on the Plans page: the person whose free month or plan has ended asks Maple for more
// time. The ask is a ticket in Command › Security › Support & Escalations. One open ask per account.

import (
	"context"
	"errors"
	"fmt"
	"net/http"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/roles"
)

const (
	pathExtension     = "/api/v1/access/extension/"
	extensionSubject  = "Asked for a short extension"
	extensionCategory = "Billing"
	// extensionSLAHours is how soon the team answers an ask for more time.
	extensionSLAHours = 24
)

// extensionPlans names the plan each payer asks about.
var extensionPlans = map[string]string{"learner": "learner plan", "teacher": "teacher plan", "school": "school's plan"}

var errNotTheirSchool = errors.New("not on the staff of a school")

func (h *Handler) postExtension(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Payer string `json:"payer"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || extensionPlans[in.Payer] == "" {
		httpx.WriteError(w, http.StatusBadRequest, "invalid", "Say which plan needs more time.")
		return
	}
	user := identity.UserFrom(r.Context())
	var ref string
	created := false
	err := pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error {
		var err error
		ref, created, err = askForExtension(r.Context(), tx, user, in.Payer)
		return err
	})
	if errors.Is(err, errNotTheirSchool) {
		httpx.WriteError(w, http.StatusForbidden, "forbidden", "A school's staff ask about its plan.")
		return
	}
	if err != nil {
		serverError(w, fmt.Errorf("ask for an extension: %w", err))
		return
	}
	code := http.StatusOK
	if created {
		code = http.StatusCreated
	}
	httpx.WriteJSON(w, code, supportAsk{TicketRef: ref})
}

// askForExtension answers the account's open ask, or opens one.
func askForExtension(ctx context.Context, tx pgx.Tx, user identity.User, payer string) (string, bool, error) {
	// The account's row is held, so two presses open one ticket.
	if _, err := tx.Exec(ctx, `SELECT 1 FROM accounts_user WHERE id = $1 FOR UPDATE`, user.ID); err != nil {
		return "", false, fmt.Errorf("hold the account: %w", err)
	}
	tenant := platformTenant
	if payer == "school" {
		err := tx.QueryRow(ctx, `SELECT i.name FROM institutions_institutionmembership m JOIN institutions_institution i ON i.id = m.institution_id
			WHERE m.user_id = $1 AND m.status = 'active' AND m.role = ANY($2) ORDER BY m.id LIMIT 1`, user.ID, roles.Staff).Scan(&tenant)
		if errors.Is(err, pgx.ErrNoRows) {
			return "", false, errNotTheirSchool
		}
		if err != nil {
			return "", false, fmt.Errorf("the school asking: %w", err)
		}
	}
	var ref string
	err := tx.QueryRow(ctx, `SELECT ref FROM command_support_tickets
		WHERE subject = $1 AND email = $2 AND tenant = $3 AND status <> 'Resolved' ORDER BY id DESC LIMIT 1`, extensionSubject, user.Email, tenant).Scan(&ref)
	if err == nil {
		return ref, false, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return "", false, fmt.Errorf("find an open ask: %w", err)
	}
	ref, err = openTicket(ctx, tx, user, ticketIn{prefix: "EXT", subject: extensionSubject, category: extensionCategory, tenant: tenant, slaHours: extensionSLAHours,
		body: fmt.Sprintf("%s asked for a short extension of their %s, from the Plans page.", requesterName(user), extensionPlans[payer])})
	return ref, err == nil, err
}
