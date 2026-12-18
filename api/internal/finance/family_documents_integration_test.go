package finance

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// pdf fetches path as user and returns its status and, for a PDF, its text.
func (s school) pdf(t *testing.T, user int64, path string) (int, string) {
	t.Helper()
	code, body := s.w.Raw(user, httptest.NewRequest(http.MethodGet, path, nil))
	if code == http.StatusOK && !strings.HasPrefix(body, "%PDF-") {
		t.Fatalf("%s is not a PDF: %.60q", path, body)
	}
	return code, body
}

// A family sees its own child's payments and downloads the invoice, each receipt, all receipts and the statement as
// PDFs from the Fees & learning progress page (Edwin, 18 Dec 2026); another family gets none of them.
func TestAFamilyDownloadsItsOwnInvoiceReceiptsAndStatement(t *testing.T) {
	s := newSchool(t)
	invoice := s.billed(t)
	code, paid := s.w.CallWithHeaders(s.bursar, http.MethodPost, "/api/v1/finance/payments/", map[string]any{
		"invoice": invoice, "amount_minor": 200000, "method": "cash",
	}, map[string]string{"Idempotency-Key": "family-docs-1"})
	if code != http.StatusCreated {
		t.Fatalf("cash payment: %d %v", code, paid)
	}
	receipt, _ := paid["receipt_number"].(string)
	payment := testkit.ID(paid)

	code, page := s.w.Call(s.parent, http.MethodGet, "/api/v1/finance/invoices/"+itoa(invoice)+"/payments/", nil)
	if code != http.StatusOK {
		t.Fatalf("the invoice's payments: %d %v", code, page)
	}
	rows, _ := page["results"].([]any)
	if len(rows) != 1 {
		t.Fatalf("one payment: %v", page)
	}
	if p, _ := rows[0].(map[string]any); p["receipt_number"] != receipt || p["method"] != "cash" || p["amount_minor"] != float64(200000) || p["completed_at"] == nil {
		t.Errorf("payment = %v", p)
	}

	docs := map[string][]string{
		"/api/v1/finance/invoices/" + itoa(invoice) + "/pdf/":                                  {"INVOICE", "Tuition", "Lunch", "650,000", "450,000"},
		"/api/v1/finance/payments/" + itoa(payment) + "/receipt/":                              {"RECEIPT", receipt, "200,000", "Cash"},
		"/api/v1/finance/invoices/" + itoa(invoice) + "/receipts/":                             {"RECEIPTS", receipt, "200,000"},
		"/api/v1/finance/students/" + itoa(s.student) + "/statement/pdf/?school=" + itoa(s.id): {"STATEMENT", "450,000"},
	}
	for path, want := range docs {
		code, text := s.pdf(t, s.parent, path)
		if code != http.StatusOK {
			t.Errorf("%s = %d", path, code)
			continue
		}
		for _, w := range want {
			if !strings.Contains(text, w) {
				t.Errorf("%s lacks %q", path, w)
			}
		}
		if code, _ := s.pdf(t, s.outsiderParent, path); code != http.StatusNotFound {
			t.Errorf("another family gets %s: %d", path, code)
		}
	}
	if code, _ := s.w.Call(s.outsiderParent, http.MethodGet, "/api/v1/finance/invoices/"+itoa(invoice)+"/payments/", nil); code != http.StatusNotFound {
		t.Errorf("another family sees the payments: %d", code)
	}
}
