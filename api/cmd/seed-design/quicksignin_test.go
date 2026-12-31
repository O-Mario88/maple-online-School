package main

import "testing"

func TestTheBadgeLoginPicturesComeFromThePages(t *testing.T) {
	got, err := sampleQuickSignIn(pagesWith(`{"qrLogin": {"pinLength": 4, "art": {
		"panel": {"$asset": "assets/images/mock/qrlogin-panel.jpg"},
		"scanner": {"$asset": "assets/images/mock/qrlogin-scanner.jpg"},
		"kids": {"$asset": "assets/images/mock/qrlogin-kids.png"}}}}`))
	if err != nil {
		t.Fatal(err)
	}
	want := map[string]string{
		"qr-login/panel.jpg":   "assets/images/mock/qrlogin-panel.jpg",
		"qr-login/scanner.jpg": "assets/images/mock/qrlogin-scanner.jpg",
		"qr-login/kids.png":    "assets/images/mock/qrlogin-kids.png",
	}
	if len(got) != len(want) {
		t.Fatalf("pictures = %v; want only the ones the real page draws", got)
	}
	for key, path := range want {
		if got[key] != path {
			t.Errorf("picture %s = %q, want %q", key, got[key], path)
		}
	}
	if _, err := sampleQuickSignIn(pagesWith(`{"qrLogin": {"art": {"panel": {"$asset": "assets/images/mock/qrlogin-panel.jpg"}}}}`)); err == nil {
		t.Error("a sample missing the page's pictures is accepted")
	}
	if _, err := sampleQuickSignIn(pagesWith(`{}`)); err == nil {
		t.Error("a sample with no badge login page is accepted")
	}
}
