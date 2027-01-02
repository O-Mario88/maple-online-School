package dryrun

import (
	"context"
	"fmt"
	"slices"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Kept is a group of records the specification (§65) says a migration must keep, by the tables that hold
// them. A table the database does not have is reported as absent, never as lost.
type Kept struct {
	Category string
	Tables   []string
}

// KeptRecords is §65's list in Maple's tables.
var KeptRecords = []Kept{
	{"Learner, parent and teacher accounts", []string{"accounts_user", "accounts_studentprofile", "accounts_parentprofile",
		"accounts_teacherprofile", "accounts_institutionadminprofile", "teacher_applications"}},
	{"School accounts", []string{"institutions_institution", "institutions_institutionmembership", "classes_class",
		"parent_portal_parentstudentlink"}},
	{"Subject registrations", []string{"account_setups", "account_setup_subjects", "classes_classenrollment",
		"institutions_learnerregistration", "exams_subjectselection"}},
	{"Books and educational content", []string{"resources_contentitem", "resources_contentversion", "library_files", "library_file_versions", "library_file_fronts",
		"past_papers", "practice_papers", "practice_questions", "lessons_lessonrecording", "media_files"}},
	{"Reading places and video progress", []string{"resources_contentengagement", "resources_resourceengagementrecord",
		"resources_contentaccesssession"}},
	{"Bookmarks, highlights and notes", []string{"library_bookmarks", "library_highlights", "library_notes"}},
	{"Assignment history", []string{"assessments_assessment", "assessments_question", "assessments_submission"}},
	{"Examination attempts", []string{"practice_attempts", "exams_candidateregistration"}},
	{"Assessment records", []string{"competency_evidence", "activity_assessments", "grading_graderecord",
		"grading_subjectgrade", "grading_reportcard", "assessments_nationalexamresult"}},
	{"Learning progress", []string{"intelligence_learningprogress", "lessons_lessonattendance", "activity_attempts",
		"exercise_attempts", "exercise_attempt_outcomes"}},
	{"Subscriptions and payments", []string{"access_subscriptions", "institutions_studentpaymenttransaction",
		"fin_invoices", "fin_payments"}},
	{"Teacher pay", []string{"marketplace_wallet", "wallet_entries", "marketplace_payoutrequest",
		"marketplace_payouttransaction", "marketplace_teacherpayoutbatch", "teacher_earning_records"}},
}

// State is what a kept table was before the migrations.
type State string

const (
	StateKept   State = "kept"   // there before; every row is checked
	StateNew    State = "new"    // made by the migrations, so it held nothing to keep
	StateAbsent State = "absent" // not in this database
)

// TableResult is one kept table's rows before, after migrating and after rolling back.
type TableResult struct {
	Category, Table      string
	State                State
	Keyed                bool // checked row by row by its primary key; else only counted
	Before, Migrated     int64
	AfterRollback        int64
	Lost, Changed        int64
	LostAfterRollback    int64
	ChangedAfterRollback int64
	MissingColumns       []string
	Samples              []string // keys of rows lost or changed, the first few
}

type phase int

const (
	afterMigrating phase = iota
	afterRollingBack
)

// sampleSize is how many lost or changed keys a table names.
const sampleSize = 10

// snapshotSchema holds the dry run's record of each kept table, in the copy.
const snapshotSchema = "maple_dryrun"

// tableState is what was recorded of a kept table: its key and the columns its rows were hashed over.
type tableState struct {
	index int // into Report.Tables
	table string
	key   []string
	cols  []string
}

// record notes every kept table's rows by key and a hash of their columns.
func record(ctx context.Context, pool *pgxpool.Pool, rep *Report) ([]tableState, error) {
	if _, err := pool.Exec(ctx, "DROP SCHEMA IF EXISTS "+snapshotSchema+" CASCADE; CREATE SCHEMA "+snapshotSchema); err != nil {
		return nil, fmt.Errorf("make the dry run's schema: %w", err)
	}
	var states []tableState
	for _, k := range KeptRecords {
		for _, table := range k.Tables {
			res := TableResult{Category: k.Category, Table: table, State: StateAbsent}
			st, rows, present, err := recordTable(ctx, pool, table)
			if err != nil {
				return nil, err
			}
			if present {
				res.State, res.Keyed, res.Before = StateKept, len(st.key) > 0, rows
				st.index = len(rep.Tables)
				states = append(states, st)
			}
			rep.Tables = append(rep.Tables, res)
		}
	}
	return states, nil
}

// recordTable copies one table's keys and row hashes into the dry run's schema.
func recordTable(ctx context.Context, pool *pgxpool.Pool, table string) (tableState, int64, bool, error) {
	st := tableState{table: table}
	cols, err := columnsOf(ctx, pool, table)
	if err != nil || len(cols) == 0 {
		return st, 0, false, err
	}
	key, err := keyOf(ctx, pool, table)
	if err != nil {
		return st, 0, false, err
	}
	st.key, st.cols = key, cols
	sql := "CREATE TABLE " + snapshotTable(table) + " AS SELECT " + st.keyExpr() + " AS k, " + st.hashExpr() +
		" AS h FROM " + liveTable(table)
	tag, err := pool.Exec(ctx, sql)
	if err != nil {
		return st, 0, false, fmt.Errorf("record %s: %w", table, err)
	}
	return st, tag.RowsAffected(), true, nil
}

// check compares every recorded table with what it holds now, and notes tables the migrations made.
func check(ctx context.Context, pool *pgxpool.Pool, states []tableState, rep *Report, when phase) error {
	if when == afterMigrating {
		if err := noteNewTables(ctx, pool, rep); err != nil {
			return err
		}
	}
	for _, st := range states {
		res := &rep.Tables[st.index]
		c, err := compare(ctx, pool, st)
		if err != nil {
			return err
		}
		apply(res, c, when, rep)
	}
	return nil
}

// noteNewTables marks the kept tables that were absent before and exist now.
func noteNewTables(ctx context.Context, pool *pgxpool.Pool, rep *Report) error {
	for i := range rep.Tables {
		if rep.Tables[i].State != StateAbsent {
			continue
		}
		cols, err := columnsOf(ctx, pool, rep.Tables[i].Table)
		if err != nil {
			return err
		}
		if len(cols) > 0 {
			rep.Tables[i].State = StateNew
		}
	}
	return nil
}

// comparison is one table's rows now against its record.
type comparison struct {
	rows, lost, changed int64
	samples, missing    []string
}

// apply writes a comparison into the table's result and the report's failures.
func apply(res *TableResult, c comparison, when phase, rep *Report) {
	res.MissingColumns = c.missing
	res.Samples = append(res.Samples, c.samples...)[:min(len(res.Samples)+len(c.samples), sampleSize)]
	if len(c.missing) > 0 {
		rep.Failures = append(rep.Failures, fmt.Sprintf("%s lost the columns %s", res.Table, strings.Join(c.missing, ", ")))
	}
	if when == afterMigrating {
		res.Migrated, res.Lost, res.Changed = c.rows, c.lost, c.changed
		if c.lost > 0 {
			rep.Failures = append(rep.Failures, fmt.Sprintf("%d rows of %s were lost when migrating", c.lost, res.Table))
		}
		return
	}
	res.AfterRollback, res.LostAfterRollback, res.ChangedAfterRollback = c.rows, c.lost, c.changed
	if c.lost > 0 || c.changed > 0 {
		rep.Failures = append(rep.Failures, fmt.Sprintf("%s did not come back as it was after rolling back: %d lost, %d changed",
			res.Table, c.lost, c.changed))
	}
}

// compare reads which recorded rows are gone or changed. A table without a primary key is only counted.
func compare(ctx context.Context, pool *pgxpool.Pool, st tableState) (comparison, error) {
	var c comparison
	cols, err := columnsOf(ctx, pool, st.table)
	if err != nil {
		return c, err
	}
	var before int64
	if err := pool.QueryRow(ctx, "SELECT count(*) FROM "+snapshotTable(st.table)).Scan(&before); err != nil {
		return c, fmt.Errorf("count recorded %s: %w", st.table, err)
	}
	if len(cols) == 0 {
		return comparison{lost: before}, nil
	}
	for _, col := range st.cols {
		if !slices.Contains(cols, col) {
			c.missing = append(c.missing, col)
		}
	}
	if err := pool.QueryRow(ctx, "SELECT count(*) FROM "+liveTable(st.table)).Scan(&c.rows); err != nil {
		return c, fmt.Errorf("count %s: %w", st.table, err)
	}
	if len(st.key) == 0 || len(c.missing) > 0 {
		c.lost = max(before-c.rows, 0)
		return c, nil
	}
	return compareRows(ctx, pool, st, c)
}

// compareRows finds, by key, the recorded rows that are gone and those whose recorded columns changed.
func compareRows(ctx context.Context, pool *pgxpool.Pool, st tableState, c comparison) (comparison, error) {
	now := "(SELECT " + st.keyExpr() + " AS k, " + st.hashExpr() + " AS h FROM " + liveTable(st.table) + ")"
	from := " FROM " + snapshotTable(st.table) + " b LEFT JOIN " + now + " n ON n.k = b.k"
	err := pool.QueryRow(ctx, "SELECT count(*) FILTER (WHERE n.k IS NULL), count(*) FILTER (WHERE n.h <> b.h)"+from).
		Scan(&c.lost, &c.changed)
	if err != nil {
		return c, fmt.Errorf("compare %s: %w", st.table, err)
	}
	if c.lost+c.changed == 0 {
		return c, nil
	}
	rows, err := pool.Query(ctx, "SELECT b.k"+from+" WHERE n.k IS NULL OR n.h <> b.h ORDER BY b.k LIMIT $1", sampleSize)
	if err != nil {
		return c, fmt.Errorf("name %s's rows: %w", st.table, err)
	}
	c.samples, err = pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return c, fmt.Errorf("read %s's rows: %w", st.table, err)
	}
	return c, nil
}

// keyExpr is the row's primary key as text.
func (st tableState) keyExpr() string {
	if len(st.key) == 0 {
		return "NULL::text"
	}
	return "ROW(" + quoted(st.key) + ")::text"
}

// hashExpr is an md5 of the recorded columns, so a column added later does not read as a change.
func (st tableState) hashExpr() string {
	return "md5(ROW(" + quoted(st.cols) + ")::text)"
}

func quoted(cols []string) string {
	out := make([]string, len(cols))
	for i, c := range cols {
		out[i] = pgx.Identifier{c}.Sanitize()
	}
	return strings.Join(out, ", ")
}

func liveTable(table string) string     { return pgx.Identifier{"public", table}.Sanitize() }
func snapshotTable(table string) string { return pgx.Identifier{snapshotSchema, table}.Sanitize() }

// columnsOf is the table's columns in order; none when it does not exist.
func columnsOf(ctx context.Context, pool *pgxpool.Pool, table string) ([]string, error) {
	rows, err := pool.Query(ctx, `SELECT column_name::text FROM information_schema.columns
		WHERE table_schema = 'public' AND table_name = $1 ORDER BY ordinal_position`, table)
	if err != nil {
		return nil, fmt.Errorf("read %s's columns: %w", table, err)
	}
	cols, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return nil, fmt.Errorf("read %s's columns: %w", table, err)
	}
	return cols, nil
}

// keyOf is the table's primary key columns in key order; none when it has no primary key.
func keyOf(ctx context.Context, pool *pgxpool.Pool, table string) ([]string, error) {
	rows, err := pool.Query(ctx, `SELECT a.attname::text FROM pg_index i
		JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY (i.indkey)
		WHERE i.indrelid = ('public.' || quote_ident($1))::regclass AND i.indisprimary
		ORDER BY array_position(i.indkey::int2[], a.attnum)`, table)
	if err != nil {
		return nil, fmt.Errorf("read %s's key: %w", table, err)
	}
	key, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return nil, fmt.Errorf("read %s's key: %w", table, err)
	}
	return key, nil
}
