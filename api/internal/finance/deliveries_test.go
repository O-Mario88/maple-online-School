package finance

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
)

type delivery struct {
	source, event, issue string
	failed               bool
}

type deliveryLog struct{ got []delivery }

func (l *deliveryLog) record(_ context.Context, source, event string, failed bool, _ int64, issue string) {
	l.got = append(l.got, delivery{source, event, issue, failed})
}

// Every signed provider delivery is counted for Financial Integrations (webhook health and today's imports): one
// that can't be applied is counted as failed, with what went wrong; an unsigned one is no provider's and isn't counted.
func TestEachSignedWebhookDeliveryIsCounted(t *testing.T) {
	log := &deliveryLog{}
	r := chi.NewRouter()
	NewHandler(nil, func(next http.Handler) http.Handler { return next }, Payments{WebhookSecret: []byte(secret), Deliveries: log.record}).Mount(r)
	post := func(provider string, body map[string]any, sign bool) int {
		raw, _ := json.Marshal(body)
		req := httptest.NewRequest(http.MethodPost, "/api/v1/finance/webhooks/"+provider+"/", bytes.NewReader(raw))
		if sign {
			mac := hmac.New(sha256.New, []byte(secret))
			mac.Write(raw)
			req.Header.Set(signatureHeader, "sha256="+hex.EncodeToString(mac.Sum(nil)))
		}
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		return rec.Code
	}
	if code := post("mtn_momo", map[string]any{"reference": "MM-1", "status": "successful"}, false); code != http.StatusUnauthorized {
		t.Fatalf("unsigned: %d", code)
	}
	if code := post("mtn_momo", map[string]any{"status": "successful"}, true); code != http.StatusBadRequest {
		t.Fatalf("no reference: %d", code)
	}
	if len(log.got) != 1 {
		t.Fatalf("counted: %v", log.got)
	}
	d := log.got[0]
	if d.source != "MTN MoMo" || d.event != "payment.succeeded" || !d.failed || !strings.Contains(d.issue, "reference") {
		t.Errorf("the failed delivery: %+v", d)
	}
}
