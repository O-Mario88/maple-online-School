// Package workfiles checks, cleans and serves the files a learner puts with their work: photographs of written pages
// and documents.
package workfiles

import (
	"bytes"
	"encoding/binary"
	"errors"
	"fmt"
	"image"
	"image/color"
	"image/draw"
	"image/jpeg"
	_ "image/png" // a page can be a PNG
)

const (
	// maxPageSide keeps handwriting sharp on a page of A4 without storing a camera's full picture.
	maxPageSide = 2400
	// maxPixels refuses a small file that would open into an enormous picture.
	maxPixels   = 60_000_000
	pageQuality = 85
	// A4 in points, a scan's page in the PDF.
	pageShort, pageLong = 595, 842
)

// ErrNotAPicture is a file that does not open as a JPEG or PNG.
var ErrNotAPicture = errors.New("not a JPEG or PNG picture")

// ScanPage is a photo of written work as it is kept: upright, no larger than a page needs, and without the details a
// camera adds, such as the place it was taken.
func ScanPage(data []byte) ([]byte, error) {
	cfg, _, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil || cfg.Width <= 0 || cfg.Height <= 0 || cfg.Width*cfg.Height > maxPixels {
		return nil, ErrNotAPicture
	}
	img, _, err := image.Decode(bytes.NewReader(data))
	if err != nil {
		return nil, ErrNotAPicture
	}
	var out bytes.Buffer
	if err := jpeg.Encode(&out, upright(smaller(img, maxPageSide), orientation(data)), &jpeg.Options{Quality: pageQuality}); err != nil {
		return nil, fmt.Errorf("store the page: %w", err)
	}
	return out.Bytes(), nil
}

// smaller scales img so its longer side is at most side, averaging the pixels each new one covers.
func smaller(img image.Image, side int) *image.RGBA {
	b := img.Bounds()
	src := image.NewRGBA(image.Rect(0, 0, b.Dx(), b.Dy()))
	draw.Draw(src, src.Bounds(), image.White, image.Point{}, draw.Src)
	draw.Draw(src, src.Bounds(), img, b.Min, draw.Over)
	longest := max(b.Dx(), b.Dy())
	if longest <= side {
		return src
	}
	w, h := max(1, b.Dx()*side/longest), max(1, b.Dy()*side/longest)
	dst := image.NewRGBA(image.Rect(0, 0, w, h))
	for y := range h {
		y0, y1 := y*b.Dy()/h, max(y*b.Dy()/h+1, (y+1)*b.Dy()/h)
		for x := range w {
			x0, x1 := x*b.Dx()/w, max(x*b.Dx()/w+1, (x+1)*b.Dx()/w)
			var r, g, bl, n int
			for sy := y0; sy < y1; sy++ {
				for sx := x0; sx < x1; sx++ {
					p := src.Pix[src.PixOffset(sx, sy):]
					r, g, bl, n = r+int(p[0]), g+int(p[1]), bl+int(p[2]), n+1
				}
			}
			dst.SetRGBA(x, y, color.RGBA{R: uint8(r / n), G: uint8(g / n), B: uint8(bl / n), A: 255})
		}
	}
	return dst
}

// upright turns a picture the way its camera says it was held (EXIF orientation 1 to 8).
func upright(src *image.RGBA, o int) *image.RGBA {
	w, h := src.Bounds().Dx(), src.Bounds().Dy()
	from := map[int]func(x, y int) (int, int){
		2: func(x, y int) (int, int) { return w - 1 - x, y },
		3: func(x, y int) (int, int) { return w - 1 - x, h - 1 - y },
		4: func(x, y int) (int, int) { return x, h - 1 - y },
		5: func(x, y int) (int, int) { return y, x },
		6: func(x, y int) (int, int) { return y, h - 1 - x },
		7: func(x, y int) (int, int) { return w - 1 - y, h - 1 - x },
		8: func(x, y int) (int, int) { return w - 1 - y, x },
	}[o]
	if from == nil {
		return src
	}
	dw, dh := w, h
	if o >= 5 {
		dw, dh = h, w
	}
	dst := image.NewRGBA(image.Rect(0, 0, dw, dh))
	for y := range dh {
		for x := range dw {
			sx, sy := from(x, y)
			dst.SetRGBA(x, y, src.RGBAAt(sx, sy))
		}
	}
	return dst
}

// orientation is how a JPEG's camera was held, 1 (as it is) when it doesn't say.
func orientation(data []byte) int {
	const asItIs = 1
	if len(data) < 4 || data[0] != 0xFF || data[1] != 0xD8 {
		return asItIs
	}
	for i := 2; i+4 <= len(data) && data[i] == 0xFF && data[i+1] != 0xDA; {
		size := int(binary.BigEndian.Uint16(data[i+2:]))
		if size < 2 || i+2+size > len(data) {
			return asItIs
		}
		if seg := data[i+4 : i+2+size]; data[i+1] == 0xE1 && bytes.HasPrefix(seg, []byte("Exif\x00\x00")) {
			return tiffOrientation(seg[6:])
		}
		i += 2 + size
	}
	return asItIs
}

func tiffOrientation(tiff []byte) int {
	const asItIs, tag, entrySize = 1, 0x0112, 12
	if len(tiff) < 8 {
		return asItIs
	}
	var order binary.ByteOrder = binary.LittleEndian
	if tiff[0] == 'M' {
		order = binary.BigEndian
	}
	at := int64(order.Uint32(tiff[4:]))
	if at+2 > int64(len(tiff)) {
		return asItIs
	}
	entries := tiff[at+2:]
	for range order.Uint16(tiff[at:]) {
		if len(entries) < entrySize {
			break
		}
		if order.Uint16(entries) == tag {
			if o := int(order.Uint16(entries[8:])); o >= 1 && o <= 8 {
				return o
			}
			break
		}
		entries = entries[entrySize:]
	}
	return asItIs
}

// PagesPDF is the stored pages as one PDF, a page to a scan.
func PagesPDF(pages [][]byte) ([]byte, error) {
	var out bytes.Buffer
	offsets := []int{}
	object := func(head string, stream []byte) {
		offsets = append(offsets, out.Len())
		fmt.Fprintf(&out, "%d 0 obj\n%s\n", len(offsets), head)
		if stream != nil {
			out.WriteString("stream\n")
			out.Write(stream)
			out.WriteString("\nendstream\n")
		}
		out.WriteString("endobj\n")
	}
	out.WriteString("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n")
	object("<< /Type /Catalog /Pages 2 0 R >>", nil)
	var kids bytes.Buffer
	for i := range pages {
		fmt.Fprintf(&kids, "%d 0 R ", 3+i*3)
	}
	object(fmt.Sprintf("<< /Type /Pages /Count %d /Kids [ %s] >>", len(pages), kids.String()), nil)
	for i, page := range pages {
		cfg, err := jpeg.DecodeConfig(bytes.NewReader(page))
		if err != nil {
			return nil, fmt.Errorf("read page %d: %w", i+1, err)
		}
		pw, ph := float64(pageShort), float64(pageLong)
		if cfg.Width > cfg.Height {
			pw, ph = ph, pw
		}
		scale := min(pw/float64(cfg.Width), ph/float64(cfg.Height))
		w, h := float64(cfg.Width)*scale, float64(cfg.Height)*scale
		draw := fmt.Sprintf("q %.2f 0 0 %.2f %.2f %.2f cm /Scan Do Q", w, h, (pw-w)/2, (ph-h)/2)
		first := 3 + i*3
		object(fmt.Sprintf("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 %.0f %.0f] /Resources << /XObject << /Scan %d 0 R >> >> /Contents %d 0 R >>", pw, ph, first+2, first+1), nil)
		object(fmt.Sprintf("<< /Length %d >>", len(draw)), []byte(draw))
		object(fmt.Sprintf("<< /Type /XObject /Subtype /Image /Width %d /Height %d /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length %d >>", cfg.Width, cfg.Height, len(page)), page)
	}
	start := out.Len()
	fmt.Fprintf(&out, "xref\n0 %d\n0000000000 65535 f \n", len(offsets)+1)
	for _, at := range offsets {
		fmt.Fprintf(&out, "%010d 00000 n \n", at)
	}
	fmt.Fprintf(&out, "trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n", len(offsets)+1, start)
	return out.Bytes(), nil
}
