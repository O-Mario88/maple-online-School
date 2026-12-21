package assignmentwork

import (
	"archive/zip"
	"bytes"
	"encoding/xml"
	"fmt"
	"image"
	"strings"

	"github.com/O-Mario88/maple-online-School/api/internal/solutiontext"
)

const (
	docxHead  = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` + "\n"
	docxTypes = docxHead + `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
		`<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
		`<Default Extension="xml" ContentType="application/xml"/>` +
		`<Default Extension="png" ContentType="image/png"/><Default Extension="jpg" ContentType="image/jpeg"/>` +
		`<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`
	docxRels = docxHead + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
		`<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`
	docxPictures = docxHead + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
		`<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/%s"/></Relationships>`
	docxPicture = `<w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing">` +
		`<wp:extent cx="%[1]d" cy="%[2]d"/><wp:docPr id="1" name="Figure" descr="%[3]s"/>` +
		`<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
		`<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="1" name="Figure"/><pic:cNvPicPr/></pic:nvPicPr>` +
		`<pic:blipFill><a:blip xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
		`<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="%[1]d" cy="%[2]d"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>` +
		`</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`
	// pictureWidth is how wide a figure is drawn, in Word's units (914,400 to the inch).
	pictureWidth = 3_600_000
	docxBody     = docxHead + `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math"><w:body>%s</w:body></w:document>`

	// Letter sizes in half points.
	titleSize, headingSize, bodySize = 36, 28, 22
	mathFont, codeFont               = "Cambria Math", "Courier New"
)

// penColour is each pen's colour on paper.
var penColour = map[string]string{"blue": "1F5FBF", "red": "C0392B", "green": "2B7A4B", "orange": "B45F06", "purple": "6B3FA0", "grey": "5B6470"}

// solutionDocx is a learner's typed work as a Word document, with figure (a PNG or JPEG) where the work shows it.
func solutionDocx(title, work, finalAnswer, code string, figure []byte) ([]byte, error) {
	var body strings.Builder
	pic := pictureFrom(figure)
	blocks := solutiontext.Parse(work)
	if len(blocks) == 0 || blocks[0].Kind != solutiontext.Title {
		body.WriteString(paragraph(solutiontext.Block{Kind: solutiontext.Title, Runs: []solutiontext.Run{{Text: title}}}))
	}
	for _, b := range blocks {
		if b.Kind == solutiontext.Figure && pic.name != "" {
			fmt.Fprintf(&body, docxPicture, pictureWidth, pic.height, escape(b.Alt))
			continue
		}
		body.WriteString(paragraph(b))
	}
	if code = strings.TrimSpace(code); code != "" {
		body.WriteString(paragraph(solutiontext.Block{Kind: solutiontext.Heading, Runs: []solutiontext.Run{{Text: "Code"}}}))
		for _, line := range strings.Split(code, "\n") {
			fmt.Fprintf(&body, `<w:p><w:r><w:rPr><w:rFonts w:ascii="%s" w:hAnsi="%s"/><w:sz w:val="20"/></w:rPr><w:t xml:space="preserve">%s</w:t></w:r></w:p>`, codeFont, codeFont, escape(line))
		}
	}
	if finalAnswer = strings.TrimSpace(finalAnswer); finalAnswer != "" {
		body.WriteString(paragraph(solutiontext.Block{Kind: solutiontext.Heading, Runs: []solutiontext.Run{{Text: "Final answer"}}}))
		for _, b := range solutiontext.Parse(finalAnswer) {
			body.WriteString(paragraph(b))
		}
	}

	var out bytes.Buffer
	z := zip.NewWriter(&out)
	type part struct{ name, text string }
	parts := []part{{"[Content_Types].xml", docxTypes}, {"_rels/.rels", docxRels}, {"word/document.xml", fmt.Sprintf(docxBody, body.String())}}
	if pic.name != "" {
		parts = append(parts, part{"word/_rels/document.xml.rels", fmt.Sprintf(docxPictures, pic.name)}, part{"word/media/" + pic.name, string(figure)})
	}
	for _, f := range parts {
		w, err := z.Create(f.name)
		if err != nil {
			return nil, fmt.Errorf("write %s: %w", f.name, err)
		}
		if _, err := w.Write([]byte(f.text)); err != nil {
			return nil, fmt.Errorf("write %s: %w", f.name, err)
		}
	}
	if err := z.Close(); err != nil {
		return nil, fmt.Errorf("finish the document: %w", err)
	}
	return out.Bytes(), nil
}

// drawn is a picture's name in the document and how tall it is there; no name when it can't be drawn.
type drawn struct {
	name   string
	height int
}

func pictureFrom(data []byte) drawn {
	cfg, format, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil || cfg.Width <= 0 {
		return drawn{}
	}
	ext := map[string]string{"png": "png", "jpeg": "jpg"}[format]
	if ext == "" {
		return drawn{}
	}
	return drawn{name: "figure." + ext, height: pictureWidth * cfg.Height / cfg.Width}
}

func paragraph(b solutiontext.Block) string {
	size, bold, props := bodySize, false, `<w:spacing w:after="120"/>`
	lead := ""
	switch b.Kind {
	case solutiontext.Title:
		size, bold = titleSize, true
	case solutiontext.Heading:
		size, bold = headingSize, true
	case solutiontext.Equation:
		props += `<w:jc w:val="center"/>`
	case solutiontext.Bullet:
		props, lead = props+`<w:ind w:left="360"/>`, "• "
	case solutiontext.Number:
		props, lead = props+`<w:ind w:left="360"/>`, b.Label+". "
	case solutiontext.Figure:
		b.Runs = []solutiontext.Run{{Text: "[" + b.Alt + "]", Style: solutiontext.Style{Italic: true}}}
	}
	var runs strings.Builder
	if lead != "" {
		runs.WriteString(run(solutiontext.Run{Text: lead}, size, bold))
	}
	for _, r := range b.Runs {
		if r.Num != nil || r.Den != nil {
			fmt.Fprintf(&runs, `<m:oMath><m:f><m:num><m:r><m:t>%s</m:t></m:r></m:num><m:den><m:r><m:t>%s</m:t></m:r></m:den></m:f></m:oMath>`,
				escape(solutiontext.PlainRuns(r.Num)), escape(solutiontext.PlainRuns(r.Den)))
			continue
		}
		runs.WriteString(run(r, size, bold))
	}
	return "<w:p><w:pPr>" + props + "</w:pPr>" + runs.String() + "</w:p>"
}

// run is text drawn one way; Word wants its properties in this order.
func run(r solutiontext.Run, size int, bold bool) string {
	var p strings.Builder
	if r.Math {
		fmt.Fprintf(&p, `<w:rFonts w:ascii="%s" w:hAnsi="%s"/>`, mathFont, mathFont)
	}
	if bold || r.Bold {
		p.WriteString("<w:b/>")
	}
	if r.Italic || r.Math {
		p.WriteString("<w:i/>")
	}
	if c := penColour[r.Colour]; c != "" {
		fmt.Fprintf(&p, `<w:color w:val="%s"/>`, c)
	}
	fmt.Fprintf(&p, `<w:sz w:val="%d"/>`, size)
	if r.Underline || r.Href != "" {
		p.WriteString(`<w:u w:val="single"/>`)
	}
	if r.Sup {
		p.WriteString(`<w:vertAlign w:val="superscript"/>`)
	}
	if r.Sub {
		p.WriteString(`<w:vertAlign w:val="subscript"/>`)
	}
	return `<w:r><w:rPr>` + p.String() + `</w:rPr><w:t xml:space="preserve">` + escape(r.Text) + `</w:t></w:r>`
}

func escape(s string) string {
	var b strings.Builder
	// Writing to a strings.Builder never fails.
	_ = xml.EscapeText(&b, []byte(s))
	return b.String()
}
