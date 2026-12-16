// Package payroll computes a school employee's monthly pay (Edwin's school payroll spec, 12 Dec 2026; phase 29):
// Local Service Tax first, then PAYE on what is left by the effective-dated schedule, NSSF on gross (5% employee,
// 10% employer, no cap), and net pay. The schedules and rates come from the database, so each July's Finance Act
// changes data, not code.
package payroll

import (
	"errors"
	"fmt"
)

const basisPoints = 10_000

// Band is one PAYE band: tax is Base plus RateBP of the excess over Lower.
type Band struct {
	Lower  int64
	Base   int64
	RateBP int64
}

// Schedule is a residency's PAYE bands in rising order of Lower, the first at 0.
type Schedule []Band

// Tax is the PAYE on a month's chargeable pay.
func (s Schedule) Tax(chargeable int64) int64 {
	var tax int64
	for _, b := range s {
		if chargeable <= b.Lower {
			break
		}
		tax = b.Base + ofBP(chargeable-b.Lower, b.RateBP)
	}
	return tax
}

// ofBP is bp basis points of n, rounded half up.
func ofBP(n, bp int64) int64 { return (n*bp + basisPoints/2) / basisPoints }

// Rates are the NSSF contributions in basis points of gross.
type Rates struct {
	EmployeeNSSFBP int64
	EmployerNSSFBP int64
}

// Input is a month's pay before deductions: gross chargeable pay (basic and cash allowances), the month's Local
// Service Tax instalment and other agreed deductions (advances, loans).
type Input struct {
	Gross int64
	LST   int64
	Other int64
}

// Line is a month's computed pay.
type Line struct {
	Gross        int64 `json:"gross_ugx"`
	LST          int64 `json:"lst_ugx"`
	Chargeable   int64 `json:"chargeable_ugx"`
	PAYE         int64 `json:"paye_ugx"`
	EmployeeNSSF int64 `json:"employee_nssf_ugx"`
	Other        int64 `json:"other_deductions_ugx"`
	Net          int64 `json:"net_ugx"`
	EmployerNSSF int64 `json:"employer_nssf_ugx"`
	// Cost is what the month costs the school: gross plus the employer's NSSF.
	Cost int64 `json:"cost_ugx"`
}

var (
	ErrNoSchedule = errors.New("payroll: no PAYE schedule for this employee's residency and month")
	ErrNegative   = errors.New("payroll: amounts can't be negative")
)

// Compute works out the month's pay; it refuses a line whose net pay would fall below zero.
func Compute(in Input, s Schedule, r Rates) (Line, error) {
	if len(s) == 0 || s[0].Lower != 0 {
		return Line{}, ErrNoSchedule
	}
	if in.Gross < 0 || in.LST < 0 || in.Other < 0 || in.LST > in.Gross {
		return Line{}, ErrNegative
	}
	l := Line{Gross: in.Gross, LST: in.LST, Chargeable: in.Gross - in.LST, Other: in.Other,
		EmployeeNSSF: ofBP(in.Gross, r.EmployeeNSSFBP), EmployerNSSF: ofBP(in.Gross, r.EmployerNSSFBP)}
	l.PAYE = s.Tax(l.Chargeable)
	l.Net = l.Gross - l.LST - l.PAYE - l.EmployeeNSSF - l.Other
	l.Cost = l.Gross + l.EmployerNSSF
	if l.Net < 0 {
		return l, fmt.Errorf("payroll: deductions of %d leave net pay below zero", l.Gross-l.Net)
	}
	return l, nil
}

// LSTBand is one step of the Local Service Tax scale: the year's tax for a monthly gross from Lower up.
type LSTBand struct {
	Lower  int64
	Annual int64
}

// LSTScale is the scale in rising order of Lower.
type LSTScale []LSTBand

// lstInstalments is the four months, July to October, the year's tax is spread over by default.
const lstInstalments = 4

// Annual is the year's Local Service Tax for a monthly gross.
func (s LSTScale) Annual(gross int64) int64 {
	var annual int64
	for _, b := range s {
		if gross < b.Lower {
			break
		}
		annual = b.Annual
	}
	return annual
}

// Instalment is the month's Local Service Tax: a quarter of the year's in July to October, or all of it in the month
// the school chose (chosen 1–12; 0 for the four instalments).
func (s LSTScale) Instalment(gross int64, month, chosen int) int64 {
	annual := s.Annual(gross)
	if chosen != 0 {
		if month == chosen {
			return annual
		}
		return 0
	}
	if month >= 7 && month <= 10 {
		return annual / lstInstalments
	}
	return 0
}
