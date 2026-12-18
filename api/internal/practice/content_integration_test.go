package practice

import (
	"context"
	"fmt"
	"net/http"
	"testing"

	"github.com/jackc/pgx/v5"
)

func TestMaplesPracticePapersAreOfferedAsMaplePracticeAndImportAgainUnchanged(t *testing.T) {
	p := newPracticeWorld(t)
	ctx := context.Background()
	clear := func() { _, _ = p.w.Pool.Exec(ctx, `DELETE FROM practice_papers WHERE board LIKE 'maple-%'`) }
	clear()
	t.Cleanup(clear)
	papers, err := Content()
	if err != nil {
		t.Fatal(err)
	}
	importAll := func() {
		for _, paper := range papers {
			if err := pgx.BeginFunc(ctx, p.w.Pool, func(tx pgx.Tx) error { _, err := Import(ctx, tx, paper); return err }); err != nil {
				t.Fatalf("import %s: %v", paper.Board, err)
			}
		}
	}
	importAll()
	importAll()

	var count, questions int
	if err := p.w.Pool.QueryRow(ctx, `SELECT count(*), (SELECT count(*) FROM practice_questions q JOIN practice_papers pp ON pp.id = q.paper_id
		WHERE pp.board LIKE 'maple-%') FROM practice_papers WHERE board LIKE 'maple-%'`).Scan(&count, &questions); err != nil {
		t.Fatal(err)
	}
	want := 0
	for _, paper := range papers {
		want += len(paper.Questions)
	}
	if count != len(papers) || questions != want {
		t.Errorf("importing twice keeps one of each: %d papers, %d questions", count, questions)
	}

	_, list := p.w.Call(p.learner, http.MethodGet, listURL, nil)
	offered := 0
	for _, raw := range list["papers"].([]any) {
		row := raw.(map[string]any)
		if b, _ := row["board"].(string); len(b) > 6 && b[:6] == "maple-" {
			offered++
			if row["label"] != "maple_practice" {
				t.Errorf("%v is offered as %v", row["title"], row["label"])
			}
		}
	}
	if offered != len(papers) {
		t.Errorf("a Uganda learner is offered Maple's %d practice papers: %d", len(papers), offered)
	}

	var id int64
	if err := p.w.Pool.QueryRow(ctx, `SELECT id FROM practice_papers WHERE board = $1`, papers[0].Board).Scan(&id); err != nil {
		t.Fatal(err)
	}
	_, paper := p.w.Call(p.learner, http.MethodGet, fmt.Sprintf("%s%d/", listURL, id), nil)
	if paper["sub"] != papers[0].Sub || solutions(t, paper)[1] != nil {
		t.Errorf("the paper says whose it is based on and keeps its solutions back: %v", paper["sub"])
	}
}
