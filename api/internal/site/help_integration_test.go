package site

import (
	"context"
	"net/http"
	"testing"
)

const helpBody = `{"topics": [
  {"topic": "Getting started", "articles": [
    {"title": "Use Maple with very little data", "answer": "Turn on Low-data mode in Settings."},
    {"title": "Join your school's class", "answer": "Ask your teacher for the class code.", "href": "/qr-login"}
  ]},
  {"topic": "Safety", "articles": [
    {"title": "Privacy for parents", "answer": "We never sell personal data.", "href": "/privacy"},
    {"title": "A script", "answer": "Not a page.", "href": "javascript:alert(1)"},
    {"title": "Another site", "answer": "Not a Maple page.", "href": "//example.com/x"}
  ]}
]}`

func TestTheHelpCentreComesFromTheDatabase(t *testing.T) {
	w := newWorld(t)
	ctx := context.Background()
	clear := func() {
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM site_content WHERE key = 'help'`)
	}
	clear()
	t.Cleanup(clear)

	if code, _ := w.Call(0, http.MethodGet, "/api/v1/site/help/", nil); code != http.StatusNotFound {
		t.Fatalf("no help written yet: want 404, got %d", code)
	}

	if _, err := w.Pool.Exec(ctx, `INSERT INTO site_content (key, body) VALUES ('help', $1)`, helpBody); err != nil {
		t.Fatal(err)
	}
	code, help := w.Call(0, http.MethodGet, "/api/v1/site/help/", nil)
	if code != http.StatusOK {
		t.Fatalf("a visitor reads the help centre without signing in: %d %v", code, help)
	}
	topics := help["topics"].([]any)
	if len(topics) != 2 || topics[0].(map[string]any)["topic"] != "Getting started" {
		t.Fatalf("the topics in the order Maple wrote them: %v", topics)
	}
	started := topics[0].(map[string]any)["articles"].([]any)
	if a := started[0].(map[string]any); a["title"] != "Use Maple with very little data" || a["answer"] != "Turn on Low-data mode in Settings." || a["href"] != nil {
		t.Errorf("an article with no page to open: %v", a)
	}
	if a := started[1].(map[string]any); a["href"] != "/qr-login" {
		t.Errorf("an article that opens a Maple page: %v", a)
	}
	safety := topics[1].(map[string]any)["articles"].([]any)
	if a := safety[0].(map[string]any); a["href"] != "/privacy" {
		t.Errorf("a Maple page is kept: %v", a)
	}
	for _, x := range safety[1:] {
		if a := x.(map[string]any); a["href"] != nil {
			t.Errorf("an article only ever opens a Maple page: %v", a)
		}
	}
}

// D-38: the help centre carries the service status Maple posts and how WhatsApp support answers, so the real page
// shows the design's status panel and WhatsApp button; with neither written, both are empty.
func TestTheHelpCentreCarriesServiceStatusAndWhatsAppSupport(t *testing.T) {
	w := newWorld(t)
	ctx := context.Background()
	clear := func() {
		_, _ = w.Pool.Exec(context.Background(), `DELETE FROM site_content WHERE key = 'help'`)
	}
	clear()
	t.Cleanup(clear)

	if _, err := w.Pool.Exec(ctx, `INSERT INTO site_content (key, body) VALUES ('help', $1)`, helpBody); err != nil {
		t.Fatal(err)
	}
	_, help := w.Call(0, http.MethodGet, "/api/v1/site/help/", nil)
	if s, ok := help["status"].([]any); !ok || len(s) != 0 || help["whatsapp"] != nil {
		t.Fatalf("nothing posted yet: an empty status and no WhatsApp support: %v %v", help["status"], help["whatsapp"])
	}

	body := `{"topics": [{"topic": "Getting started", "articles": [{"title": "A", "answer": "B"}]}],
	  "status": [{"service": "App and API", "state": "Working", "working": true}, {"service": "Mobile money", "state": "Airtel slow (provider)", "working": false}],
	  "whatsapp": {"reply": "within an hour", "hours": "8am to 8pm EAT"}}`
	if _, err := w.Pool.Exec(ctx, `UPDATE site_content SET body = $1 WHERE key = 'help'`, body); err != nil {
		t.Fatal(err)
	}
	_, help = w.Call(0, http.MethodGet, "/api/v1/site/help/", nil)
	status := help["status"].([]any)
	if len(status) != 2 || status[0].(map[string]any)["service"] != "App and API" || status[1].(map[string]any)["working"] != false ||
		status[1].(map[string]any)["state"] != "Airtel slow (provider)" {
		t.Errorf("the services in the order Maple posted them: %v", status)
	}
	if wa, _ := help["whatsapp"].(map[string]any); wa["reply"] != "within an hour" || wa["hours"] != "8am to 8pm EAT" {
		t.Errorf("how WhatsApp support answers: %v", help["whatsapp"])
	}
}
