package books

// Uganda's monthly payroll rules for residents, as Maple's own staff are paid: PAYE in bands with a 10% surcharge
// above UGX 10,000,000, NSSF of 5% from the employee and 10% from the employer, 8% employer benefits, and 6%
// withholding tax instead of PAYE and NSSF for contract staff. Amounts are whole shillings.

const (
	nssfEmployeeRate = 0.05
	nssfEmployerRate = 0.10
	withholdingRate  = 0.06
	benefitsRate     = 0.08
	surchargeFrom    = 10_000_000
	surchargeRate    = 0.10
)

type payeBand struct {
	from int64
	base float64
	rate float64
}

// payeBands are checked from the top: income above `from` pays `base` plus `rate` on the rest.
var payeBands = []payeBand{
	{from: 410_000, base: 25_000, rate: 0.30},
	{from: 335_000, base: 10_000, rate: 0.20},
	{from: 235_000, base: 0, rate: 0.10},
}

// Payslip is one month's pay for one person, or the sum of many.
type Payslip struct {
	Gross        int64 `json:"gross"`
	Paye         int64 `json:"paye"`
	NssfEmployee int64 `json:"nssf_employee"`
	Wht          int64 `json:"wht"`
	Deductions   int64 `json:"deductions"`
	Net          int64 `json:"net"`
	NssfEmployer int64 `json:"nssf_employer"`
	Benefits     int64 `json:"benefits"`
	Cost         int64 `json:"cost"`
}

func round(x float64) int64 {
	if x < 0 {
		return -int64(-x + 0.5)
	}
	return int64(x + 0.5)
}

// paye is the monthly PAYE on a gross salary.
func paye(gross int64) int64 {
	for _, b := range payeBands {
		if gross > b.from {
			tax := b.base + float64(gross-b.from)*b.rate
			if gross > surchargeFrom {
				tax += float64(gross-surchargeFrom) * surchargeRate
			}
			return round(tax)
		}
	}
	return 0
}

// payslipFor is a month's pay on a gross salary for permanent or contract employment.
func payslipFor(gross int64, employment string) Payslip {
	p := Payslip{Gross: gross}
	if employment == "permanent" {
		p.Paye = paye(gross)
		p.NssfEmployee = round(float64(gross) * nssfEmployeeRate)
		p.NssfEmployer = round(float64(gross) * nssfEmployerRate)
		p.Benefits = round(float64(gross) * benefitsRate)
	} else {
		p.Wht = round(float64(gross) * withholdingRate)
	}
	p.Deductions = p.Paye + p.NssfEmployee + p.Wht
	p.Net = gross - p.Deductions
	p.Cost = gross + p.NssfEmployer + p.Benefits
	return p
}

func (p Payslip) plus(o Payslip) Payslip {
	return Payslip{
		Gross: p.Gross + o.Gross, Paye: p.Paye + o.Paye, NssfEmployee: p.NssfEmployee + o.NssfEmployee, Wht: p.Wht + o.Wht,
		Deductions: p.Deductions + o.Deductions, Net: p.Net + o.Net, NssfEmployer: p.NssfEmployer + o.NssfEmployer,
		Benefits: p.Benefits + o.Benefits, Cost: p.Cost + o.Cost,
	}
}
