package family

import (
	"context"
	"fmt"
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

// Children lists the parent's children as the parent frame names them: their own portal rows and every approved
// family link. The menu (account package) checks a chosen child against it.
func (s *PostgresStore) Children(ctx context.Context, userID int64) ([]PortalChild, error) {
	return s.loadPortalChildren(ctx, userID)
}

// MenuCounts are the parent menu's badges: the parent's unread messages (the Messages page's threads) and, for the
// chosen child, their open homework this term (the Academics page's Assignments). A child of "" counts no homework.
func (s *PostgresStore) MenuCounts(ctx context.Context, userID int64, child PortalChild) (map[string]int64, error) {
	counts := map[string]int64{}
	var unread int64
	if err := s.pool.QueryRow(ctx, `
		SELECT COALESCE(SUM(unread_count), 0) FROM parent_message_threads WHERE parent_user_id = $1`, userID).Scan(&unread); err != nil {
		return nil, fmt.Errorf("count unread messages: %w", err)
	}
	counts["messages"] = unread
	if child.ID == "" {
		return counts, nil
	}
	var homework int64
	if err := s.pool.QueryRow(ctx, `
		SELECT COUNT(*) FROM parent_child_homework WHERE parent_user_id = $1 AND child_key = $2 AND term_label = $3`,
		userID, child.ID, child.ActiveTerm).Scan(&homework); err != nil {
		return nil, fmt.Errorf("count homework: %w", err)
	}
	counts["assignments"] = homework
	return counts, nil
}
