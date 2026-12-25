package books

import (
	"strings"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/ledger"
)

// D-35: every obligation's alert names it.
func TestEveryTaxObligationHasAName(t *testing.T) {
	for _, kind := range []string{ledger.ObligationWHT, ledger.ObligationVAT, ledger.ObligationCITM6, ledger.ObligationCITM12, ledger.ObligationCITFinal} {
		title := alertTitle(ledger.TaxAlert{Type: kind, Level: ledger.LevelInfoPrep, Period: "2026-12", DaysRemaining: 24})
		if strings.Contains(title, ": ,") {
			t.Errorf("%s has no name in its alert: %q", kind, title)
		}
	}
}
