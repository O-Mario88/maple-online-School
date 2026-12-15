package main

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestIntegrationsFromExportValidatesAndMasksSecrets(t *testing.T) {
	raw := json.RawMessage(`{
		"integrations": [{"id":"INT-01","name":"Stanbic Bank (UG)","type":"Bank Feed","badge":"SB","color":"#1E6BFF","status":"Connected","lastSync":"Oct 31","today":120,"secret":"sbg_demo_secret_2201","lastRotated":"2026-09-12"}],
		"intStats": {"syncedYtd":10000,"banks":1,"gateways":1,"exports":1,"webhooks":2,"exceptions":1},
		"imports": {"ok":100,"warnings":2,"failed":1},
		"webhooks": [{"name":"payment.succeeded","healthy":true,"ms":210,"success":0.9999}],
		"exceptions": [{"id":"EX-01","at":"Oct 31","source":"MTN MoMo","issue":"Dup","status":"Open","attempts":1,"log":[]}],
		"syncLog": [{"at":"Oct 31","integration":"Stanbic","activity":"Imported","records":120}]
	}`)
	got, err := integrationsFromExport(raw)
	if err != nil {
		t.Fatalf("unexpected err: %v", err)
	}
	if len(got.integrations) != 1 || got.integrations[0].ID != "INT-01" {
		t.Fatalf("unexpected seed: %+v", got)
	}
	masked := maskSeedSecret(got.integrations[0].Secret)
	if !strings.HasSuffix(masked, "2201") || strings.Contains(masked, "sbg_demo") {
		t.Fatalf("expected masked secret, got %q", masked)
	}
	if _, err := integrationsFromExport(json.RawMessage(`{"integrations":[]}`)); err == nil {
		t.Fatal("expected error for empty integrations")
	}
}
