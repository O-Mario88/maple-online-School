package schoolbooks

// Independent authorization (institutional roles spec §7): the Director or Head Teacher records that a high-risk item
// may go ahead (a bill at or above the approval threshold, a refund, a fee discount above the limit, reopening a
// financial period). Recording it changes no accounting record; the Bursar then executes the item once.

import (
	"context"
	"errors"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/O-Mario88/maple-online-School/api/internal/finaccess"
	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/dbgen"
)

type authorizationOut struct {
	ID           int64   `json:"id"`
	Object       string  `json:"object"`
	ObjectID     int64   `json:"object_id"`
	Note         string  `json:"note"`
	AuthorizedBy string  `json:"authorized_by"`
	AuthorizedAt string  `json:"authorized_at"`
	UsedFor      string  `json:"used_for"`
	UsedBy       string  `json:"used_by"`
	UsedAt       *string `json:"used_at"`
}

// authorizations answers GET books/authorizations/ (?object=&id= narrows it): newest first.
func (h *Handler) authorizations(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.View)
	if !ok {
		return
	}
	object := r.URL.Query().Get("object")
	if object != "" && !slices.Contains(finaccess.Objects, object) {
		badRequest(w, "Authorizations are on a bill, payment, invoice or period.")
		return
	}
	id, _ := strconv.ParseInt(r.URL.Query().Get("id"), 10, 64)
	rows, err := h.q.SchoolAuthorizations(r.Context(), dbgen.SchoolAuthorizationsParams{SchoolID: school, Object: object, ObjectID: id})
	if err != nil {
		serverError(w, "authorizations", err)
		return
	}
	list := make([]authorizationOut, 0, len(rows))
	for _, a := range rows {
		list = append(list, authorizationOut{
			ID: a.ID, Object: a.Object, ObjectID: a.ObjectID, Note: a.Note, AuthorizedBy: a.AuthorizedBy,
			AuthorizedAt: a.AuthorizedAt.Time.UTC().Format(time.RFC3339), UsedFor: a.Action.String, UsedBy: a.UsedBy, UsedAt: stamp(a.UsedAt),
		})
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]any{"results": list})
}

// objectExists reports whether the item an authorization names is the school's.
func (h *Handler) objectExists(ctx context.Context, school int64, object string, id int64) (bool, error) {
	switch object {
	case finaccess.OnBill:
		return h.q.SchoolBillExists(ctx, dbgen.SchoolBillExistsParams{SchoolID: school, ID: id})
	case finaccess.OnPayment:
		return h.q.SchoolPaymentExists(ctx, dbgen.SchoolPaymentExistsParams{SchoolID: school, ID: id})
	case finaccess.OnInvoice:
		return h.q.SchoolInvoiceExists(ctx, dbgen.SchoolInvoiceExistsParams{SchoolID: school, ID: id})
	case finaccess.OnPeriod:
		return h.q.SchoolPeriodExists(ctx, dbgen.SchoolPeriodExistsParams{SchoolID: school, ID: id})
	}
	return false, nil
}

// authorize answers POST books/authorizations/: the signed-in Director or Head Teacher authorizes an item.
func (h *Handler) authorize(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.Approve)
	if !ok {
		return
	}
	var in struct {
		Object   string `json:"object"`
		ObjectID int64  `json:"id"`
		Note     string `json:"note"`
	}
	if err := httpx.DecodeJSON(r, &in); err != nil || !slices.Contains(finaccess.Objects, in.Object) || in.ObjectID <= 0 {
		badRequest(w, "Name the bill, payment, invoice or period authorized, and why.")
		return
	}
	note := strings.TrimSpace(in.Note)
	if n := len([]rune(note)); n < minReason || n > maxReason {
		badRequest(w, "Say what is authorized, and on what grounds, in 5 to 300 characters.")
		return
	}
	ctx := r.Context()
	found, err := h.objectExists(ctx, school, in.Object, in.ObjectID)
	if err != nil {
		serverError(w, "authorized item", err)
		return
	}
	if !found {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "The school has no such "+in.Object+".")
		return
	}
	id, err := h.q.AddAuthorization(ctx, dbgen.AddAuthorizationParams{
		SchoolID: school, Object: in.Object, ObjectID: in.ObjectID, Note: note, AuthorizedBy: identity.UserFrom(ctx).ID,
	})
	if err != nil {
		serverError(w, "authorize", err)
		return
	}
	h.record(r, school, "authorization_recorded", in.Object, in.ObjectID, "", nil, map[string]any{"authorization": id, "note": note})
	httpx.WriteJSON(w, http.StatusCreated, map[string]any{"id": id, "object": in.Object, "object_id": in.ObjectID, "note": note})
}

// spendAuthorization lets a high-risk step through once on an independent authorization, or answers why not.
func spendAuthorization(ctx context.Context, q *dbgen.Queries, school int64, object string, id int64, action string, by int64, what string) (string, int, error) {
	err := finaccess.UseAuthorization(ctx, q, school, object, id, action, by)
	switch {
	case errors.Is(err, finaccess.ErrNotAuthorized):
		return what + " needs the Director's or Head Teacher's authorization first.", http.StatusConflict, nil
	case errors.Is(err, finaccess.ErrOwnAuthorization):
		return "Someone other than the person executing " + what + " authorizes it.", http.StatusForbidden, nil
	}
	return "", 0, err
}
