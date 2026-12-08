package library

import (
	"bytes"
	"image"
	"image/png"
	"testing"
)

func pngBytes(t *testing.T, w, h int) []byte {
	t.Helper()
	var buf bytes.Buffer
	if err := png.Encode(&buf, image.NewRGBA(image.Rect(0, 0, w, h))); err != nil {
		t.Fatalf("encode png: %v", err)
	}
	return buf.Bytes()
}

func TestThumbnailOrientationRules(t *testing.T) {
	if msg := validateThumbnailOrientation("textbook", 600, 800); msg != "" {
		t.Errorf("portrait textbook thumbnail should pass, got: %s", msg)
	}
	if msg := validateThumbnailOrientation("notes", 600, 800); msg != "" {
		t.Errorf("portrait notes thumbnail should pass, got: %s", msg)
	}
	if msg := validateThumbnailOrientation("textbook", 1280, 720); msg == "" {
		t.Errorf("landscape textbook thumbnail should be rejected")
	}
	if msg := validateThumbnailOrientation("notes", 1280, 720); msg == "" {
		t.Errorf("landscape notes thumbnail should be rejected")
	}
	if msg := validateThumbnailOrientation("video", 1280, 720); msg != "" {
		t.Errorf("landscape video thumbnail should pass, got: %s", msg)
	}
	if msg := validateThumbnailOrientation("video", 600, 800); msg == "" {
		t.Errorf("portrait video thumbnail should be rejected")
	}
}

func TestImageDimensionsPNG(t *testing.T) {
	data := pngBytes(t, 300, 400)
	w, h, err := imageDimensions(data, "image/png")
	if err != nil || w != 300 || h != 400 {
		t.Fatalf("expected 300x400, got %dx%d err=%v", w, h, err)
	}
}

func TestCoverURLResolution(t *testing.T) {
	if got := cover("abc-123", "library/our-environment.png"); got == nil || *got != "/api/v1/site/assets/library/our-environment.png" {
		t.Errorf("site asset cover mismatch: %v", got)
	}
	if got := cover("abc-123", "thumb/deadbeef1234.png"); got == nil || *got != "/api/v1/library/items/abc-123/thumbnail/?v=deadbeef1234.png" {
		t.Errorf("uploaded thumbnail cover mismatch: %v", got)
	}
	if got := cover("abc-123", ""); got != nil {
		t.Errorf("empty thumbnail should return nil, got %v", *got)
	}
}
