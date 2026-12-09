package rosterimport

// Reading a school's roster file: a CSV (comma or semicolon) or the first worksheet of an Excel workbook (.xlsx),
// its first non-blank line the headings. An .xlsx is read with the standard library: a zip of XML parts, read with
// a cap on each part so a crafted file can't expand without end.

import (
	"archive/zip"
	"bytes"
	"encoding/csv"
	"encoding/xml"
	"fmt"
	"io"
	"path"
	"strconv"
	"strings"
)

const (
	// MaxFileBytes is the largest file a school may upload (the page says "Max 20MB").
	MaxFileBytes = 20 << 20
	// MaxRows and MaxColumns bound one import.
	MaxRows    = 5000
	MaxColumns = 40
	// maxPartBytes caps each part of an .xlsx once unzipped.
	maxPartBytes = 64 << 20
	maxCell      = 500
	maxRefLetter = 3
)

// ErrUnreadable is a file Maple can't read as a roster; its message says why, for the school.
type ErrUnreadable struct{ Why string }

func (e ErrUnreadable) Error() string { return e.Why }

func unreadable(format string, args ...any) error {
	return ErrUnreadable{Why: fmt.Sprintf(format, args...)}
}

// Sheet is a roster file's headings and its rows, each as long as the headings.
type Sheet struct {
	Columns []string
	Rows    [][]string
}

// ReadSheet reads a roster file by its name's extension: .csv or .xlsx.
func ReadSheet(name string, data []byte) (Sheet, error) {
	if len(data) > MaxFileBytes {
		return Sheet{}, unreadable("The file is larger than 20 MB.")
	}
	var lines [][]string
	var err error
	switch strings.ToLower(path.Ext(name)) {
	case ".csv":
		lines, err = readCSV(data)
	case ".xlsx":
		lines, err = readXLSX(data)
	default:
		return Sheet{}, unreadable("Upload a CSV or Excel (.xlsx) file.")
	}
	if err != nil {
		return Sheet{}, err
	}
	return sheetOf(lines)
}

// sheetOf takes the first non-blank line as the headings and keeps every later non-blank line, padded or cut to
// the headings' width.
func sheetOf(lines [][]string) (Sheet, error) {
	var s Sheet
	for _, line := range lines {
		cells, blank := cleanLine(line)
		if blank {
			continue
		}
		if s.Columns == nil {
			s.Columns = trimTrailingBlanks(cells)
			if len(s.Columns) > MaxColumns {
				return Sheet{}, unreadable("The file has more than %d columns.", MaxColumns)
			}
			continue
		}
		if len(s.Rows) == MaxRows {
			return Sheet{}, unreadable("The file has more than %d rows; split it into smaller files.", MaxRows)
		}
		row := make([]string, len(s.Columns))
		copy(row, cells)
		s.Rows = append(s.Rows, row)
	}
	if len(s.Columns) == 0 || len(s.Rows) == 0 {
		return Sheet{}, unreadable("The file has no rows under its headings.")
	}
	for i, c := range s.Columns {
		if c == "" {
			s.Columns[i] = "Column " + strconv.Itoa(i+1)
		}
	}
	return s, nil
}

func cleanLine(line []string) ([]string, bool) {
	cells := make([]string, len(line))
	blank := true
	for i, c := range line {
		cells[i] = cleanCell(c)
		blank = blank && cells[i] == ""
	}
	return cells, blank
}

func trimTrailingBlanks(cells []string) []string {
	n := len(cells)
	for n > 0 && cells[n-1] == "" {
		n--
	}
	return cells[:n]
}

func cleanCell(c string) string {
	c = strings.TrimSpace(strings.TrimPrefix(c, "\xef\xbb\xbf"))
	if len(c) > maxCell {
		c = c[:maxCell]
	}
	return c
}

func readCSV(data []byte) ([][]string, error) {
	data = bytes.TrimPrefix(data, []byte("\xef\xbb\xbf"))
	first, _, _ := bytes.Cut(data, []byte("\n"))
	r := csv.NewReader(bytes.NewReader(data))
	if bytes.Count(first, []byte(";")) > bytes.Count(first, []byte(",")) {
		r.Comma = ';'
	}
	r.FieldsPerRecord = -1
	r.LazyQuotes = true
	lines, err := r.ReadAll()
	if err != nil {
		return nil, unreadable("The CSV couldn't be read: %v.", err)
	}
	return lines, nil
}

// The parts of an .xlsx this reads.
type xlsxWorkbook struct {
	Sheets []struct {
		ID string `xml:"http://schemas.openxmlformats.org/officeDocument/2006/relationships id,attr"`
	} `xml:"sheets>sheet"`
}

type xlsxRels struct {
	Rels []struct {
		ID     string `xml:"Id,attr"`
		Target string `xml:"Target,attr"`
	} `xml:"Relationship"`
}

type xlsxText struct {
	T    string `xml:"t"`
	Runs []struct {
		T string `xml:"t"`
	} `xml:"r"`
}

func (x xlsxText) String() string {
	if len(x.Runs) == 0 {
		return x.T
	}
	var b strings.Builder
	for _, r := range x.Runs {
		b.WriteString(r.T)
	}
	return b.String()
}

type xlsxShared struct {
	Items []xlsxText `xml:"si"`
}

type xlsxCell struct {
	Ref    string   `xml:"r,attr"`
	Type   string   `xml:"t,attr"`
	Value  string   `xml:"v"`
	Inline xlsxText `xml:"is"`
}

type xlsxSheet struct {
	Rows []struct {
		Cells []xlsxCell `xml:"c"`
	} `xml:"sheetData>row"`
}

const excelAgain = "The Excel file couldn't be read; save it again as .xlsx or CSV."

func readXLSX(data []byte) ([][]string, error) {
	z, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		return nil, unreadable(excelAgain)
	}
	parts := map[string]*zip.File{}
	for _, f := range z.File {
		parts[f.Name] = f
	}
	sheetPath, err := firstSheet(parts)
	if err != nil {
		return nil, err
	}
	var shared xlsxShared
	if f := parts["xl/sharedStrings.xml"]; f != nil {
		if err := readPart(f, &shared); err != nil {
			return nil, err
		}
	}
	f := parts[sheetPath]
	if f == nil {
		return nil, unreadable("The Excel file has no worksheet.")
	}
	var sheet xlsxSheet
	if err := readPart(f, &sheet); err != nil {
		return nil, err
	}
	return sheetLines(sheet, shared), nil
}

// firstSheet is the path of the workbook's first worksheet, by its relationship, or sheet1.xml.
func firstSheet(parts map[string]*zip.File) (string, error) {
	fallback := "xl/worksheets/sheet1.xml"
	wb, rels := parts["xl/workbook.xml"], parts["xl/_rels/workbook.xml.rels"]
	if wb == nil || rels == nil {
		return fallback, nil
	}
	var w xlsxWorkbook
	var r xlsxRels
	if err := readPart(wb, &w); err != nil {
		return "", err
	}
	if err := readPart(rels, &r); err != nil {
		return "", err
	}
	if len(w.Sheets) == 0 {
		return "", unreadable("The Excel file has no worksheet.")
	}
	for _, rel := range r.Rels {
		if rel.ID != w.Sheets[0].ID {
			continue
		}
		if strings.HasPrefix(rel.Target, "/") {
			return strings.TrimPrefix(rel.Target, "/"), nil
		}
		return path.Join("xl", rel.Target), nil
	}
	return fallback, nil
}

func readPart(f *zip.File, into any) error {
	rc, err := f.Open()
	if err != nil {
		return unreadable(excelAgain)
	}
	defer rc.Close()
	body, err := io.ReadAll(io.LimitReader(rc, maxPartBytes+1))
	if err != nil || len(body) > maxPartBytes {
		return unreadable("The Excel file is too large to read.")
	}
	if err := xml.Unmarshal(body, into); err != nil {
		return unreadable(excelAgain)
	}
	return nil
}

// sheetLines lays each row's cells out by their column letters, so a skipped cell stays an empty one.
func sheetLines(sheet xlsxSheet, shared xlsxShared) [][]string {
	lines := make([][]string, 0, len(sheet.Rows))
	for _, row := range sheet.Rows {
		var line []string
		for i, c := range row.Cells {
			col, ok := columnIndex(c.Ref)
			if !ok {
				col = i
			}
			if col >= MaxColumns {
				continue
			}
			for len(line) <= col {
				line = append(line, "")
			}
			line[col] = cellText(c, shared)
		}
		lines = append(lines, line)
	}
	return lines
}

func cellText(c xlsxCell, shared xlsxShared) string {
	switch c.Type {
	case "s":
		i, err := strconv.Atoi(c.Value)
		if err != nil || i < 0 || i >= len(shared.Items) {
			return ""
		}
		return shared.Items[i].String()
	case "inlineStr":
		return c.Inline.String()
	case "b":
		if c.Value == "1" {
			return "TRUE"
		}
		return "FALSE"
	default:
		return c.Value
	}
}

// columnIndex reads a cell reference such as "C12" as its column, from 0.
func columnIndex(ref string) (int, bool) {
	n, letters := 0, 0
	for _, r := range ref {
		if r < 'A' || r > 'Z' {
			break
		}
		n = n*26 + int(r-'A'+1)
		letters++
	}
	if letters == 0 || letters > maxRefLetter {
		return 0, false
	}
	return n - 1, true
}
