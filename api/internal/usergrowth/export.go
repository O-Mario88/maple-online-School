package usergrowth

import (
	"encoding/csv"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/command"
)

// export answers the directory, as it is filtered, as a CSV with the addresses masked, once the export and its
// reason are in the platform's log.
func (h *Handler) export(w http.ResponseWriter, r *http.Request) {
	reason, err := readReason(r)
	if err != nil {
		fail(w, "export", err)
		return
	}
	f, err := filterFrom(r.URL.Query())
	if err != nil {
		fail(w, "export", err)
		return
	}
	where, args := f.where(h.now())
	var total int64
	if err := h.pool.QueryRow(r.Context(), "SELECT count(*) FROM account_directory d WHERE "+where, args...).Scan(&total); err != nil {
		fail(w, "export", fmt.Errorf("count accounts: %w", err))
		return
	}
	if err := h.inTx(r.Context(), func(tx pgx.Tx) error {
		_, err := command.RecordAudit(tx, r, "User", "Exported user list", fmt.Sprintf("%d accounts: %s", total, reason))
		return err
	}); err != nil {
		fail(w, "export", err)
		return
	}
	rows, err := h.pool.Query(r.Context(), userRowSQL+where+" ORDER BY "+f.order()+userRowEnd, args...)
	if err != nil {
		fail(w, "export", fmt.Errorf("read accounts: %w", err))
		return
	}
	defer rows.Close()
	w.Header().Set("Content-Type", "text/csv; charset=utf-8")
	w.Header().Set("Content-Disposition", `attachment; filename="maple-users-`+h.now().In(eat).Format(time.DateOnly)+`.csv"`)
	out := csv.NewWriter(w)
	if err := out.Write([]string{"ID", "Name", "Email", "Role", "School", "Status", "Country", "Plan", "Joined"}); err != nil {
		return
	}
	for rows.Next() {
		u, err := scanUser(rows)
		if err != nil {
			fail(w, "export", err)
			return
		}
		if err := out.Write([]string{u.Ref, cell(u.Name), cell(u.Email), u.Role, cell(u.School), u.Status, u.Country, u.Plan, u.Joined}); err != nil {
			return
		}
	}
	out.Flush()
}

// cell keeps a spreadsheet from running text someone typed as a formula.
func cell(text string) string {
	if text != "" && strings.ContainsRune("=+-@\t\r", rune(text[0])) {
		return "'" + text
	}
	return text
}
