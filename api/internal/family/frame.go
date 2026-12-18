package family

import (
	"context"
	"net/http"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/identity"
)

// GET /api/v1/family/frame/: the parent frame's top bar on every parent page names the signed-in parent and
// shows a pill for each linked child.
const framePrefix = "/api/v1/family/frame/"

// ParentFrameResponse is what the parent top bar draws.
type ParentFrameResponse struct {
	Me       PortalMe      `json:"me"`
	Children []PortalChild `json:"children"`
}

// ParentFrame is the signed-in parent and their linked children.
func (s *PostgresStore) ParentFrame(ctx context.Context, userID int64) (ParentFrameResponse, error) {
	me, _, err := s.loadPortalMeAndPrefs(ctx, userID)
	if err != nil {
		return ParentFrameResponse{}, err
	}
	children, err := s.loadPortalChildren(ctx, userID)
	if err != nil {
		return ParentFrameResponse{}, err
	}
	return ParentFrameResponse{Me: me, Children: children}, nil
}

func (h *Handler) getFrame(w http.ResponseWriter, r *http.Request) {
	resp, err := h.store.ParentFrame(r.Context(), identity.UserFrom(r.Context()).ID)
	if err != nil {
		serverError(w, "load parent frame", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, resp)
}
