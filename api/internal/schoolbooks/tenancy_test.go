package schoolbooks

import (
	"go/ast"
	"go/parser"
	"go/token"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"testing"
)

// Every school's books are its own (the school payroll spec, section 1; the multi-region spec, phase 30a): a query
// that reads or writes a table holding school rows names school_id, the tenant key Citus will shard on. This lint
// reads the package's SQL and the sqlc queries it runs and fails on any that touch a tenant table without it.

var (
	createTable = regexp.MustCompile(`(?is)CREATE TABLE (\w+) \((.*?)\n\);`)
	schoolCol   = regexp.MustCompile(`(?m)^\s*school_id\s`)
	sqlVerb     = regexp.MustCompile(`(?i)\b(SELECT|INSERT|UPDATE|DELETE)\b`)
	queryName   = regexp.MustCompile(`(?m)^-- name: (\w+)`)
)

// tenantTables are the tables created with a school_id column.
func tenantTables(t *testing.T) []string {
	t.Helper()
	files, err := filepath.Glob("../../db/migrations/*.sql")
	if err != nil || len(files) == 0 {
		t.Fatalf("the migrations: %v", err)
	}
	var out []string
	for _, f := range files {
		data, err := os.ReadFile(f)
		if err != nil {
			t.Fatal(err)
		}
		up, _, _ := strings.Cut(string(data), "-- +goose Down")
		for _, m := range createTable.FindAllStringSubmatch(up, -1) {
			if schoolCol.MatchString(m[2]) {
				out = append(out, m[1])
			}
		}
	}
	return out
}

// touches answers the tenant tables a query names.
func touches(sql string, tables []string) []string {
	var out []string
	for _, table := range tables {
		if regexp.MustCompile(`\b` + table + `\b`).MatchString(sql) {
			out = append(out, table)
		}
	}
	return out
}

// scoped is whether a query names its tenant: the school, or the institution for membership rows.
func scoped(sql string) bool {
	return strings.Contains(sql, "school_id") || strings.Contains(sql, "institution_id")
}

// tenancyExempt are the queries the lint lets through, each with why. The sqlc queries below predate the lint; each
// runs on a row its caller has already found or locked by school_id, and gains its own school_id when sqlc is next
// regenerated. Nothing new joins this list without a reason.
var tenancyExempt = map[string]string{
	"AccountMonthEnds":        "predates the lint; the account was found by school",
	"AccountInUse":            "predates the lint; the account was found by school",
	"UpdateManualEntry":       "predates the lint; the entry was locked by school",
	"ManualEntryReversed":     "predates the lint; the entry was found by school",
	"ManualEntryLines":        "predates the lint; the entry was found by school",
	"MarkEntryPosted":         "predates the lint; the entry was locked by school",
	"MarkBillApproved":        "predates the lint; the bill was locked by school",
	"MarkBillPaid":            "predates the lint; the bill was locked by school",
	"AccountBalanceAt":        "predates the lint; the account was found by school or by its role in the school",
	"UnmatchedAccountEntries": "predates the lint; the account was found by school",
	"MarkStatementReconciled": "predates the lint; the statement was found by school",
	"ApproveManualEntry":      "predates the lint; the entry was locked by school",
	"RejectManualEntry":       "predates the lint; the entry was locked by school",
}

func TestEverySchoolQueryNamesItsSchool(t *testing.T) {
	tables := tenantTables(t)
	if !slices.Contains(tables, "fin_accounts") || !slices.Contains(tables, "payroll_runs") {
		t.Fatalf("tenant tables not found: %v", tables)
	}
	var bad []string
	sources, _ := filepath.Glob("*.go")
	fset := token.NewFileSet()
	for _, src := range sources {
		if strings.HasSuffix(src, "_test.go") {
			continue
		}
		f, err := parser.ParseFile(fset, src, nil, 0)
		if err != nil {
			t.Fatal(err)
		}
		ast.Inspect(f, func(n ast.Node) bool {
			lit, ok := n.(*ast.BasicLit)
			if !ok || lit.Kind != token.STRING {
				return true
			}
			sql, err := strconv.Unquote(lit.Value)
			if err != nil || !sqlVerb.MatchString(sql) || len(touches(sql, tables)) == 0 || scoped(sql) {
				return true
			}
			where := fset.Position(lit.Pos()).String()
			if _, ok := tenancyExempt[where]; !ok {
				bad = append(bad, where+": "+strings.Join(touches(sql, tables), ", "))
			}
			return true
		})
	}
	for _, file := range []string{"../../db/queries/school_books.sql", "../../db/queries/finaccess.sql"} {
		data, err := os.ReadFile(file)
		if err != nil {
			t.Fatal(err)
		}
		parts := queryName.Split(string(data), -1)
		names := queryName.FindAllStringSubmatch(string(data), -1)
		for i, name := range names {
			sql := parts[i+1]
			if len(touches(sql, tables)) == 0 || scoped(sql) {
				continue
			}
			if _, ok := tenancyExempt[name[1]]; !ok {
				bad = append(bad, filepath.Base(file)+" "+name[1]+": "+strings.Join(touches(sql, tables), ", "))
			}
		}
	}
	if len(bad) > 0 {
		t.Errorf("queries on school tables without school_id:\n%s", strings.Join(bad, "\n"))
	}
}
