package postgres_test

import (
	"context"
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

// names runs a query whose rows are one text column each.
func names(t *testing.T, w *testkit.World, query string) []string {
	t.Helper()
	rows, err := w.Pool.Query(context.Background(), query)
	if err != nil {
		t.Fatalf("read the schema: %v", err)
	}
	defer rows.Close()
	out := []string{}
	for rows.Next() {
		var name string
		if err := rows.Scan(&name); err != nil {
			t.Fatalf("read a name: %v", err)
		}
		out = append(out, name)
	}
	if err := rows.Err(); err != nil {
		t.Fatalf("read the schema: %v", err)
	}
	return out
}

func TestEveryTableHasAPrimaryKey(t *testing.T) {
	missing := names(t, testkit.New(t), `
		SELECT c.oid::regclass::text FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
		 WHERE c.relkind IN ('r', 'p') AND n.nspname IN ('public', 'ops')
		   AND NOT EXISTS (SELECT 1 FROM pg_index i WHERE i.indrelid = c.oid AND i.indisprimary)
		 ORDER BY 1`)
	if len(missing) > 0 {
		t.Errorf("tables without a primary key: %v", missing)
	}
}

// Lists are filtered by school, learner, class and term, so each column pointing at one leads an index.
func TestSchoolLearnerClassAndTermColumnsAreIndexed(t *testing.T) {
	missing := names(t, testkit.New(t), `
		SELECT c.conrelid::regclass::text || '.' || a.attname
		  FROM pg_constraint c JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
		 WHERE c.contype = 'f' AND cardinality(c.conkey) = 1
		   AND a.attname IN ('institution_id', 'school_id', 'tenant_id', 'student_id', 'learner_id', 'student_user_id',
		                     'learner_user_id', 'child_user_id', 'class_id', 'term_id')
		   AND c.confrelid::regclass::text IN ('institutions_institution', 'accounts_user', 'classes_class', 'scheduling_academicterm')
		   AND NOT EXISTS (SELECT 1 FROM pg_index i WHERE i.indrelid = c.conrelid AND i.indkey[0] = c.conkey[1])
		 ORDER BY 1`)
	if len(missing) > 0 {
		t.Errorf("columns with no index: %v", missing)
	}
}
