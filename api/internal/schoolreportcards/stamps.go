package schoolreportcards

import (
	"context"
	"fmt"
	"net/http"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
)

// files turns an uploaded file into a signed link.
type files interface {
	File(id string) string
}

var (
	errNotSealKeeper = refusal{status: http.StatusForbidden, code: "permission_denied", detail: "Only the school's leaders set its seal."}
	errNotYourImage  = invalid("Upload the picture first, as yourself.")
)

type stampIn struct {
	Kind  string `json:"kind"` // signature or seal
	Media string `json:"media"`
}

// setStamp is PUT stamps/: the signed-in person's own signature, or (for a leader) the school's seal, which report
// cards print.
func (h *Handler) setStamp(w http.ResponseWriter, r *http.Request) {
	v, err := h.staff(r)
	if err != nil {
		answer(w, "stamp", err)
		return
	}
	var in stampIn
	if err := httpx.DecodeJSON(r, &in); err != nil {
		answer(w, "stamp", invalid("Send the kind and the uploaded picture."))
		return
	}
	var owner *int64
	switch in.Kind {
	case "signature":
		owner = &v.id
	case "seal":
		if !v.leader {
			answer(w, "stamp", errNotSealKeeper)
			return
		}
	default:
		answer(w, "stamp", invalid("The kind is signature or seal."))
		return
	}
	err = pgx.BeginFunc(r.Context(), h.pool, func(tx pgx.Tx) error { return v.stamp(r.Context(), tx, owner, in.Media) })
	if err != nil {
		answer(w, "stamp", err)
		return
	}
	httpx.WriteJSON(w, http.StatusOK, map[string]string{"kind": in.Kind})
}

func (v viewer) stamp(ctx context.Context, tx pgx.Tx, owner *int64, media string) error {
	var mine bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM media_files WHERE id::text = $1 AND owner_id = $2 AND content_type LIKE 'image/%')`,
		media, v.id).Scan(&mine); err != nil {
		return fmt.Errorf("the picture: %w", err)
	}
	if !mine {
		return errNotYourImage
	}
	if _, err := tx.Exec(ctx, `INSERT INTO school_report_stamps (school_id, user_id, media_id) VALUES ($1, $2, $3::uuid)
		ON CONFLICT (school_id, (coalesce(user_id, 0))) DO UPDATE SET media_id = EXCLUDED.media_id, updated_at = now()`,
		v.school, owner, media); err != nil {
		return fmt.Errorf("keep the picture: %w", err)
	}
	return nil
}
