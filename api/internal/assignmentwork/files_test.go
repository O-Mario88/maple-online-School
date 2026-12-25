package assignmentwork

import (
	"archive/zip"
	"bytes"
	"encoding/binary"
	"encoding/xml"
	"image"
	"image/color"
	"image/jpeg"
	"image/png"
	"io"
	"strings"
	"testing"
)

// picture is a landscape picture whose left half is red and right half is blue.
func picture(w, h int) image.Image {
	img := image.NewRGBA(image.Rect(0, 0, w, h))
	for y := range h {
		for x := range w {
			c := color.RGBA{R: 255, A: 255}
			if x >= w/2 {
				c = color.RGBA{B: 255, A: 255}
			}
			img.Set(x, y, c)
		}
	}
	return img
}

func jpegOf(t *testing.T, img image.Image) []byte {
	t.Helper()
	var b bytes.Buffer
	if err := jpeg.Encode(&b, img, &jpeg.Options{Quality: 95}); err != nil {
		t.Fatal(err)
	}
	return b.Bytes()
}

// turned puts an orientation (and a place) into a JPEG the way a phone's camera does.
func turned(jpg []byte, orientation uint16) []byte {
	tiff := []byte("II*\x00\x08\x00\x00\x00\x01\x00")
	entry := make([]byte, 12)
	binary.LittleEndian.PutUint16(entry, 0x0112)
	binary.LittleEndian.PutUint16(entry[2:], 3)
	binary.LittleEndian.PutUint32(entry[4:], 1)
	binary.LittleEndian.PutUint16(entry[8:], orientation)
	body := append(append([]byte("Exif\x00\x00"), append(tiff, entry...)...), []byte("\x00\x00\x00\x00GPS-KAMPALA")...)
	seg := []byte{0xFF, 0xE1, 0, 0}
	binary.BigEndian.PutUint16(seg[2:], uint16(len(body)+2))
	return append(append(append([]byte{}, jpg[:2]...), append(seg, body...)...), jpg[2:]...)
}

func TestAScanIsStoredUprightAndWithoutThePlaceItWasTaken(t *testing.T) {
	page, err := ScanPage(turned(jpegOf(t, picture(80, 40)), 6))
	if err != nil {
		t.Fatal(err)
	}
	if bytes.Contains(page, []byte("GPS-KAMPALA")) || bytes.Contains(page, []byte("Exif")) {
		t.Error("the scan still says where it was taken")
	}
	img, err := jpeg.Decode(bytes.NewReader(page))
	if err != nil {
		t.Fatal(err)
	}
	if b := img.Bounds(); b.Dx() != 40 || b.Dy() != 80 {
		t.Fatalf("page is %v, want it stood up to 40 by 80", b)
	}
	// Turned a quarter clockwise, what was on the left is at the top.
	if r, _, b, _ := img.At(20, 10).RGBA(); r < b {
		t.Error("the page is upside down")
	}
}

func TestAScanCanBeAPNGAndIsMadeNoLargerThanAPageNeeds(t *testing.T) {
	var b bytes.Buffer
	if err := png.Encode(&b, picture(3000, 1000)); err != nil {
		t.Fatal(err)
	}
	page, err := ScanPage(b.Bytes())
	if err != nil {
		t.Fatal(err)
	}
	cfg, err := jpeg.DecodeConfig(bytes.NewReader(page))
	if err != nil || cfg.Width != maxPageSide || cfg.Height != 800 {
		t.Fatalf("page is %dx%d (%v), want %dx800", cfg.Width, cfg.Height, err, maxPageSide)
	}
	if _, err := ScanPage([]byte("not a picture")); err == nil {
		t.Error("something that isn't a picture was taken as a page")
	}
}

func TestScannedPagesMakeOnePDF(t *testing.T) {
	pdf, err := PagesPDF([][]byte{jpegOf(t, picture(80, 40)), jpegOf(t, picture(40, 80))})
	if err != nil {
		t.Fatal(err)
	}
	s := string(pdf)
	if !strings.HasPrefix(s, "%PDF-1.4") || !strings.HasSuffix(s, "%%EOF\n") || strings.Count(s, "/Type /Page ") != 2 || strings.Count(s, "/DCTDecode") != 2 {
		t.Errorf("not a PDF of two pages: %d bytes", len(pdf))
	}
	if sniffed := sniff(pdf, "x.pdf"); sniffed != "application/pdf" {
		t.Errorf("sniffed as %q", sniffed)
	}
}

func TestTheTypedSolutionIsAWordDocument(t *testing.T) {
	doc, err := solutionDocx("Garden <plan>", "# Solution\n**Let** $x$ & y be {red:hot} \\frac{1}{2} m^{2}\n$$ x = 10\n• a", "10 m × 10 m", "print(1)\n  x < 2", nil)
	if err != nil {
		t.Fatal(err)
	}
	z, err := zip.NewReader(bytes.NewReader(doc), int64(len(doc)))
	if err != nil {
		t.Fatal(err)
	}
	var body string
	for _, f := range z.File {
		r, err := f.Open()
		if err != nil {
			t.Fatal(err)
		}
		data, _ := io.ReadAll(r)
		if err := xml.Unmarshal(data, new(struct{ XMLName xml.Name })); err != nil {
			t.Errorf("%s is not well formed: %v", f.Name, err)
		}
		if f.Name == "word/document.xml" {
			body = string(data)
		}
	}
	for _, want := range []string{"Solution", "<w:b/>", "&amp; y be", "<m:f>", "Final answer", "10 m × 10 m", "x &lt; 2", `w:val="superscript"`, "<w:color "} {
		if !strings.Contains(body, want) {
			t.Errorf("the document has no %q", want)
		}
	}
	if got := sniff(doc, "a.docx"); !strings.Contains(got, "wordprocessingml") {
		t.Errorf("sniffed as %q", got)
	}
}

func TestTheSolutionsPictureGoesIntoTheDocument(t *testing.T) {
	jpg := jpegOf(t, picture(300, 200))
	doc, err := solutionDocx("Garden", "See the graph\n![The area & x](graph)", "", "", jpg)
	if err != nil {
		t.Fatal(err)
	}
	z, err := zip.NewReader(bytes.NewReader(doc), int64(len(doc)))
	if err != nil {
		t.Fatal(err)
	}
	found := false
	for _, f := range z.File {
		r, err := f.Open()
		if err != nil {
			t.Fatal(err)
		}
		data, _ := io.ReadAll(r)
		if f.Name == "word/media/figure.jpg" {
			found = bytes.Equal(data, jpg)
		} else if err := xml.Unmarshal(data, new(struct{ XMLName xml.Name })); err != nil {
			t.Errorf("%s is not well formed: %v", f.Name, err)
		}
	}
	if !found {
		t.Error("the picture isn't in the document")
	}
}

func TestSniffTakesWorkAndRefusesProgramsAndPages(t *testing.T) {
	jpg := jpegOf(t, picture(8, 8))
	zipped := []byte("PK\x03\x04rest")
	for _, tc := range []struct {
		name, data, want string
	}{
		{"photo.exe", string(jpg), "image/jpeg"},
		{"notes.pdf", "%PDF-1.7 x", "application/pdf"},
		{"plan.docx", string(zipped), "application/vnd.openxmlformats-officedocument.wordprocessingml.document"},
		{"results.xlsx", string(zipped), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"},
		{"bundle.zip", string(zipped), ""},
		{"old.doc", "\xD0\xCF\x11\xE0\xA1\xB1\x1A\xE1", "application/msword"},
		{"main.py", "print(1)", "text/plain; charset=utf-8"},
		{"data.csv", "a,b\n1,2", "text/plain; charset=utf-8"},
		{"page.html", "<html><script>alert(1)</script>", ""},
		{"page.txt", "<html><script>alert(1)</script>", "text/plain; charset=utf-8"},
		{"run.sh", "#!/bin/sh", ""},
		{"viva.webm", "\x1A\x45\xDF\xA3\x93\x42\x82\x88webm", "audio/webm"},
		{"viva.mp3", "ID3\x03\x00\x00", "audio/mpeg"},
		{"virus.pdf", "MZ\x90\x00", ""},
	} {
		if got := sniff([]byte(tc.data), tc.name); got != tc.want {
			t.Errorf("%s = %q, want %q", tc.name, got, tc.want)
		}
	}
}
