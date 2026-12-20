//go:build integration

package teacherhome

import (
	"context"
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

func TestTeacherShortModerationPublishAndReject(t *testing.T) {
	w := testkit.New(t)
	h := NewHandler(w.Pool, nil, w.Auth.RequireUser)
	r := chi.NewRouter()
	h.Mount(r)
	w.Router = r

	ctx := context.Background()
	teacherID := w.Person("teacher", "", 0)
	adminID := w.Person("admin", "", 0)
	studentID := w.Person("student", "", 0)

	slug := fmt.Sprintf("short-mod-%d", time.Now().UnixNano())
	rejectSlug := slug + "-reject"
	t.Cleanup(func() {
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM maple_shorts WHERE slug IN ($1, $2)`, slug, rejectSlug)
	})

	// 1. Teacher submits two shorts -> both start as pending_review.
	code, body := w.Call(teacherID, http.MethodPost, pathTeacherShorts, map[string]any{
		"clip_ref":      slug,
		"title":         "Quick Quadratics Tip",
		"subject_label": "Mathematics · S3",
	})
	if code != http.StatusCreated || body["status"] != "pending_review" {
		t.Fatalf("POST teacher short = %d: %v", code, body)
	}
	code, _ = w.Call(teacherID, http.MethodPost, pathTeacherShorts, map[string]any{
		"clip_ref": rejectSlug,
		"title":    "Draft To Reject",
	})
	if code != http.StatusCreated {
		t.Fatalf("POST second teacher short = %d", code)
	}

	// 2. Non-admins (teacher and student) are forbidden from moderating shorts.
	for _, uid := range []int64{teacherID, studentID} {
		code, _ = w.Call(uid, http.MethodGet, pathCommandShorts, nil)
		if code != http.StatusForbidden {
			t.Fatalf("non-admin GET command shorts: want 403, got %d", code)
		}
		code, _ = w.Call(uid, http.MethodPost, pathCommandShorts+slug+"/publish/", nil)
		if code != http.StatusForbidden {
			t.Fatalf("non-admin publish short: want 403, got %d", code)
		}
	}

	// 3. Admin lists pending shorts and finds both.
	code, body = w.Call(adminID, http.MethodGet, pathCommandShorts+"?status=pending_review", nil)
	if code != http.StatusOK {
		t.Fatalf("admin GET command shorts = %d: %v", code, body)
	}
	rawList, _ := body["shorts"].([]any)
	found := false
	for _, it := range rawList {
		if m, ok := it.(map[string]any); ok && m["slug"] == slug {
			found = true
			break
		}
	}
	if !found {
		t.Fatalf("expected %s in admin pending shorts list: %v", slug, body)
	}

	// 4. Admin publishes the first short -> maple_shorts.status becomes 'published'.
	code, body = w.Call(adminID, http.MethodPost, pathCommandShorts+slug+"/publish/", nil)
	if code != http.StatusOK || body["status"] != "published" {
		t.Fatalf("admin publish short = %d: %v", code, body)
	}
	var dbStatus string
	if err := w.Pool.QueryRow(ctx, `SELECT status FROM maple_shorts WHERE slug = $1`, slug).Scan(&dbStatus); err != nil || dbStatus != "published" {
		t.Fatalf("expected published in DB, got status=%q err=%v", dbStatus, err)
	}

	// 5. Admin rejects the second short -> maple_shorts.status becomes 'rejected'.
	code, body = w.Call(adminID, http.MethodPost, pathCommandShorts+rejectSlug+"/reject/", map[string]any{
		"reason": "Audio unclear",
	})
	if code != http.StatusOK || body["status"] != "rejected" {
		t.Fatalf("admin reject short = %d: %v", code, body)
	}
	if err := w.Pool.QueryRow(ctx, `SELECT status FROM maple_shorts WHERE slug = $1`, rejectSlug).Scan(&dbStatus); err != nil || dbStatus != "rejected" {
		t.Fatalf("expected rejected in DB, got status=%q err=%v", dbStatus, err)
	}
}
