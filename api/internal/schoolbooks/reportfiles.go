package schoolbooks

// GET books/reports/{kind}/?term=&format=pdf|csv: one of the six financial reports for a term, as a printable PDF
// (the default) or a CSV a spreadsheet opens.

import (
	"bytes"
	"encoding/csv"
	"github.com/O-Mario88/maple-online-School/api/internal/finaccess"
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/O-Mario88/maple-online-School/api/internal/httpx"
	"github.com/O-Mario88/maple-online-School/api/internal/platform/pdfdoc"
)

const (
	reportTitleSize, reportBodySize = 16, 9
	reportRowGap, reportHeadGap     = 14, 22
	longAgo                         = 1900
	humanDay                        = "2 Jan 2006"
)

func (h *Handler) financialReport(w http.ResponseWriter, r *http.Request) {
	school, ok := h.finance(w, r, finaccess.Export)
	if !ok {
		return
	}
	kind := chi.URLParam(r, "kind")
	build, known := reports[kind]
	format := r.URL.Query().Get("format")
	if !known || (format != "" && format != "pdf" && format != "csv") {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "Maple makes the trial balance, income & expenditure, balance sheet, general ledger, cash flow and budget vs actual.")
		return
	}
	ctx := r.Context()
	term, found, err := h.term(r, school)
	if err != nil {
		serverError(w, "term", err)
		return
	}
	if !found {
		httpx.WriteError(w, http.StatusNotFound, "not_found", "The school has no such term.")
		return
	}
	today := time.Now().In(kampala)
	today = time.Date(today.Year(), today.Month(), today.Day(), 0, 0, 0, 0, time.UTC)
	p := period{from: time.Date(longAgo, 1, 1, 0, 0, 0, 0, time.UTC), end: today, term: term}
	if term != nil {
		p.from = term.StartDate.Time
		if term.EndDate.Time.Before(today) {
			p.end = term.EndDate.Time
		}
	}
	books, err := h.loadLedgerBooks(ctx, school, p)
	if err != nil {
		serverError(w, "report", err)
		return
	}
	name, err := h.q.SchoolName(ctx, school)
	if err != nil {
		serverError(w, "school", err)
		return
	}
	rep := build(books)
	file := kind + "-" + p.from.Format(dateLayout) + "-to-" + p.end.Format(dateLayout)
	if term == nil {
		file = kind + "-to-" + p.end.Format(dateLayout)
	}
	if format == "" {
		format = "pdf"
	}
	h.record(r, school, "report_exported", "report", 0, file+"."+format, nil, map[string]any{"report": kind, "format": format})
	if format == "csv" {
		w.Header().Set("Content-Type", "text/csv; charset=utf-8")
		w.Header().Set("Content-Disposition", `attachment; filename="`+file+`.csv"`)
		_, _ = w.Write(reportCSV(rep))
		return
	}
	covers := "To " + p.end.Format(humanDay)
	if term != nil {
		covers = p.from.Format(humanDay) + " to " + p.end.Format(humanDay)
	}
	w.Header().Set("Content-Type", "application/pdf")
	w.Header().Set("Content-Disposition", `attachment; filename="`+file+`.pdf"`)
	_, _ = w.Write(reportPDF(rep, name, covers))
}

func cellText(c cell, grouped bool) string {
	switch {
	case !c.isNum:
		return c.text
	case grouped:
		return pdfdoc.Grouped(c.n)
	}
	return strconv.FormatInt(c.n, 10)
}

func reportCSV(rep report) []byte {
	var buf bytes.Buffer
	out := csv.NewWriter(&buf)
	head := make([]string, len(rep.cols))
	for i, c := range rep.cols {
		head[i] = c.label
	}
	_ = out.Write(head)
	for _, row := range rep.rows {
		line := make([]string, len(rep.cols))
		for i := range rep.cols {
			if i < len(row.cells) {
				line[i] = cellText(row.cells[i], false)
			}
		}
		_ = out.Write(line)
	}
	out.Flush()
	return buf.Bytes()
}

// spanChars is how many characters a text cell may take: its own column's, and those of the empty text columns
// after it, so a label like "Total liabilities and equity" runs on instead of being cut at the Code column.
func spanChars(cols []reportCol, cells []cell, i int) int {
	n := cols[i].chars
	for j := i + 1; j < len(cols) && !cols[j].right; j++ {
		if j < len(cells) && (cells[j].isNum || cells[j].text != "") {
			break
		}
		n += cols[j].chars
	}
	return n
}

func clip(s string, chars int) string {
	if r := []rune(s); chars > 0 && len(r) > chars {
		return string(r[:chars-1]) + "…"
	}
	return s
}

func reportPDF(rep report, school, covers string) []byte {
	p := pdfdoc.New()
	p.Text(pdfdoc.MarginX, rep.title, true, reportTitleSize)
	p.Next(reportHeadGap)
	p.Text(pdfdoc.MarginX, school+" · "+covers, false, reportBodySize+1)
	p.Next(reportHeadGap)
	row := func(cells []cell, bold bool) {
		for i, c := range rep.cols {
			if i >= len(cells) {
				break
			}
			s := cellText(cells[i], true)
			if c.right {
				p.TextRight(c.x, s, bold, reportBodySize)
				continue
			}
			p.Text(c.x, clip(s, spanChars(rep.cols, cells, i)), bold, reportBodySize)
		}
	}
	labels := make([]cell, len(rep.cols))
	for i, c := range rep.cols {
		labels[i] = txt(c.label)
	}
	row(labels, true)
	p.Next(reportRowGap)
	p.Rule()
	for _, r := range rep.rows {
		switch r.kind {
		case rowHeading:
			p.Next(reportRowGap / 2)
			p.Text(pdfdoc.MarginX, cellText(r.cells[0], true), true, reportBodySize+1)
		case rowTotal:
			p.Rule()
			row(r.cells, true)
		default:
			row(r.cells, false)
		}
		p.Next(reportRowGap)
	}
	p.Next(reportRowGap)
	p.Text(pdfdoc.MarginX, "Prepared by Maple from the school's ledger on "+time.Now().In(kampala).Format(humanDay)+".", false, reportBodySize-1)
	return p.Bytes()
}
