package assignmentwork

import (
	"archive/zip"
	"bytes"
	"encoding/xml"
	"image"
	"image/color"
	"image/jpeg"
	"io"
	"strings"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/workfiles"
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
	if got := workfiles.TypeOf(doc, "a.docx"); !strings.Contains(got, "wordprocessingml") {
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
