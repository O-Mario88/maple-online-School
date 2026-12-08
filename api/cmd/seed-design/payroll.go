package main

import (
	"context"
	"encoding/json"
	"fmt"
	"path"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// The design's Payroll (commandCenter.platformFinance.corporate) becomes Maple's own payroll: its sample staff
// (maple_staff, their photos in site_assets under staff/<ref, lowercase>) with their salary history (maple_salary_changes), and
// its monthly runs (maple_payroll_runs), moved so the draft falls on the seed's month and the approved run on the
// month before. The approved run keeps the sample's previous pay as its lines (maple_payroll_lines) and its two
// approvers (maple_payroll_approvals), so the page's variance check has a run to compare with. The sample's
// whole-company totals (251 employees), its trend, its calendar and the year-end bonus run aren't stored: the page
// counts its figures from the stored staff and runs, and Maple's payroll has no bonus runs.

type sampleSalary struct {
	EffectiveOn string
	GrossUGX    int64
	Reason      string
}

type sampleStaff struct {
	Ref        string
	Name       string
	Department string
	Employment string
	GrossUGX   int64
	Photo      string
	History    []sampleSalary
}

type samplePayrollRun struct {
	Period     string
	Status     string
	PreparedBy string
	Approvals  []string
	// Each person's pay on a submitted run, by ref; empty for a draft.
	Lines map[string]int64
}

type payrollSeed struct {
	staff    []sampleStaff
	runs     []samplePayrollRun
	pictures map[string]string
}

var samplePayrollStatus = map[string]string{"Draft": "draft", "Pending": "pending", "Approved": "approved", "Paid": "paid"}

type exportedPayroll struct {
	Staff []struct {
		ID         string   `json:"id"`
		Name       string   `json:"name"`
		Department string   `json:"department"`
		Employment string   `json:"employment"`
		Gross      int64    `json:"gross"`
		Photo      assetRef `json:"photo"`
		History    []struct {
			Effective string `json:"effective"`
			Gross     int64  `json:"gross"`
			Reason    string `json:"reason"`
		} `json:"history"`
	} `json:"staff"`
	PreviousGross map[string]int64 `json:"previousGross"`
	Runs          []struct {
		Period     string   `json:"period"`
		PreparedBy string   `json:"preparedBy"`
		Approvals  []string `json:"approvals"`
		Status     string   `json:"status"`
	} `json:"runs"`
}

// payrollFromExport reads the sample's staff and monthly runs, in the API's words, with the runs moved to now.
func payrollFromExport(pages pagesExport, now time.Time) (payrollSeed, error) {
	var center struct {
		PlatformFinance struct {
			Corporate exportedPayroll `json:"corporate"`
		} `json:"platformFinance"`
	}
	if err := json.Unmarshal(pages.Pages["commandCenter"], &center); err != nil {
		return payrollSeed{}, fmt.Errorf("read the sample command centre: %w", err)
	}
	c := center.PlatformFinance.Corporate
	if len(c.Staff) == 0 {
		return payrollSeed{}, fmt.Errorf("the sample has no payroll staff")
	}
	out := payrollSeed{pictures: map[string]string{}}
	for _, s := range c.Staff {
		person, err := sampleStaffMember(s.ID, s.Name, s.Department, s.Employment, s.Gross, s.Photo.Path)
		if err != nil {
			return payrollSeed{}, err
		}
		out.pictures[person.Photo] = s.Photo.Path
		for _, h := range s.History {
			person.History = append(person.History, sampleSalary{EffectiveOn: h.Effective, GrossUGX: h.Gross, Reason: h.Reason})
		}
		out.staff = append(out.staff, person)
	}
	runs, err := samplePayrollRuns(c, now)
	if err != nil {
		return payrollSeed{}, err
	}
	out.runs = runs
	return out, nil
}

func sampleStaffMember(ref, name, department, employment string, gross int64, photo string) (sampleStaff, error) {
	if ref == "" || name == "" || photo == "" || gross <= 0 {
		return sampleStaff{}, fmt.Errorf("sample staff %q has no ref, name, photo or pay", name)
	}
	return sampleStaff{Ref: ref, Name: name, Department: department, Employment: strings.ToLower(employment),
		GrossUGX: gross, Photo: "staff/" + strings.ToLower(ref) + path.Ext(photo)}, nil
}

// samplePayrollRuns reads the monthly runs, leaving out the bonus run, moved so the last draft falls on now's month.
func samplePayrollRuns(c exportedPayroll, now time.Time) ([]samplePayrollRun, error) {
	type month struct {
		at  time.Time
		idx int
	}
	var months []month
	var draft time.Time
	for i, r := range c.Runs {
		if strings.Contains(r.Period, "Bonus") {
			continue
		}
		at, err := time.Parse("Jan 2006", r.Period)
		if err != nil {
			return nil, fmt.Errorf("sample run %q: %w", r.Period, err)
		}
		if r.Status == "Draft" && at.After(draft) {
			draft = at
		}
		months = append(months, month{at: at, idx: i})
	}
	if draft.IsZero() {
		return nil, fmt.Errorf("the sample has no draft payroll run")
	}
	local := now.In(eat)
	shift := (local.Year()-draft.Year())*12 + int(local.Month()) - int(draft.Month())
	out := make([]samplePayrollRun, 0, len(months))
	for _, m := range months {
		r := c.Runs[m.idx]
		status, ok := samplePayrollStatus[r.Status]
		if !ok {
			return nil, fmt.Errorf("sample run %s: unknown status %q", r.Period, r.Status)
		}
		run := samplePayrollRun{Period: m.at.AddDate(0, shift, 0).Format(time.DateOnly), Status: status, Approvals: r.Approvals, Lines: map[string]int64{}}
		if status != "draft" {
			run.PreparedBy = r.PreparedBy
			for ref, gross := range c.PreviousGross {
				run.Lines[ref] = gross
			}
		}
		out = append(out, run)
	}
	return out, nil
}

// seedPayroll replaces the sample staff, their history and the sample's runs.
func seedPayroll(ctx context.Context, pool *pgxpool.Pool, pages pagesExport, appRoot string, now time.Time) (int, error) {
	p, err := payrollFromExport(pages, now)
	if err != nil {
		return 0, err
	}
	refs := make([]string, len(p.staff))
	for i, s := range p.staff {
		refs[i] = s.Ref
	}
	periods := make([]string, len(p.runs))
	for i, r := range p.runs {
		periods[i] = r.Period
	}
	err = pgx.BeginFunc(ctx, pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `DELETE FROM maple_payroll_runs WHERE period = ANY($1::date[])`, periods); err != nil {
			return fmt.Errorf("clear the sample runs: %w", err)
		}
		if _, err := tx.Exec(ctx, `DELETE FROM maple_staff WHERE ref = ANY($1)`, refs); err != nil {
			return fmt.Errorf("clear the sample staff: %w", err)
		}
		if err := storeSiteAssets(ctx, tx, appRoot, p.pictures); err != nil {
			return err
		}
		ids, err := insertSampleStaff(ctx, tx, p.staff)
		if err != nil {
			return err
		}
		return insertSampleRuns(ctx, tx, p.runs, ids)
	})
	if err != nil {
		return 0, err
	}
	return len(p.staff), nil
}

func insertSampleStaff(ctx context.Context, tx pgx.Tx, staff []sampleStaff) (map[string]int64, error) {
	ids := map[string]int64{}
	for _, s := range staff {
		var id int64
		if err := tx.QueryRow(ctx, `INSERT INTO maple_staff (ref, name, department, employment, gross_ugx, photo_key)
			VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
			s.Ref, s.Name, s.Department, s.Employment, s.GrossUGX, s.Photo).Scan(&id); err != nil {
			return nil, fmt.Errorf("staff %s: %w", s.Ref, err)
		}
		ids[s.Ref] = id
		for _, h := range s.History {
			if _, err := tx.Exec(ctx, `INSERT INTO maple_salary_changes (staff_id, effective_on, gross_ugx, reason) VALUES ($1, $2, $3, $4)`,
				id, h.EffectiveOn, h.GrossUGX, h.Reason); err != nil {
				return nil, fmt.Errorf("staff %s salary change: %w", s.Ref, err)
			}
		}
	}
	return ids, nil
}

func insertSampleRuns(ctx context.Context, tx pgx.Tx, runs []samplePayrollRun, staff map[string]int64) error {
	for _, r := range runs {
		var id int64
		if err := tx.QueryRow(ctx, `INSERT INTO maple_payroll_runs (period, status, prepared_by) VALUES ($1, $2, $3) RETURNING id`,
			r.Period, r.Status, r.PreparedBy).Scan(&id); err != nil {
			return fmt.Errorf("run %s: %w", r.Period, err)
		}
		for ref, gross := range r.Lines {
			sid, ok := staff[ref]
			if !ok {
				return fmt.Errorf("run %s pays %s, who isn't on the sample staff", r.Period, ref)
			}
			if _, err := tx.Exec(ctx, `INSERT INTO maple_payroll_lines (run_id, staff_id, employment, gross_ugx)
				SELECT $1, id, employment, $3 FROM maple_staff WHERE id = $2`, id, sid, gross); err != nil {
				return fmt.Errorf("run %s line %s: %w", r.Period, ref, err)
			}
		}
		for _, name := range r.Approvals {
			if _, err := tx.Exec(ctx, `INSERT INTO maple_payroll_approvals (run_id, by_name, at)
				VALUES ($1, $2, $3::date + time '09:00' AT TIME ZONE 'Africa/Kampala')`, id, name, r.Period); err != nil {
				return fmt.Errorf("run %s approval: %w", r.Period, err)
			}
		}
	}
	return nil
}
