package main

import (
	"testing"

	"github.com/O-Mario88/maple-online-School/api/internal/testkit"
)

func TestARenamedExploreItemKeepsItsRowWhenTheDesignIsStoredAgain(t *testing.T) {
	w := testkit.New(t)
	ctx := t.Context()
	tx, err := w.Pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	const before, after = "uneb-uce-physics-past-papers-2015-2025", "uce-physics-practice-papers-by-maple"
	count := func(slug string) (n int) {
		t.Helper()
		if err := tx.QueryRow(ctx, `SELECT count(*) FROM catalogue_items WHERE slug = $1`, slug).Scan(&n); err != nil {
			t.Fatal(err)
		}
		return n
	}
	store := func(slug string) (id int64) {
		t.Helper()
		if err := tx.QueryRow(ctx, `INSERT INTO catalogue_items (slug, kind, title) VALUES ($1, 'paper', 'Physics papers') RETURNING id`, slug).Scan(&id); err != nil {
			t.Fatal(err)
		}
		return id
	}

	id := store(before)
	if err := renameExploreItems(ctx, tx); err != nil {
		t.Fatal(err)
	}
	var kept int64
	if err := tx.QueryRow(ctx, `SELECT id FROM catalogue_items WHERE slug = $1`, after).Scan(&kept); err != nil || kept != id {
		t.Fatalf("the item under its new name is row %d (%v), want row %d", kept, err, id)
	}

	// Someone who stored the design between the two names has both; the old one is no longer listed.
	store(before)
	if err := renameExploreItems(ctx, tx); err != nil {
		t.Fatal(err)
	}
	var listed bool
	if err := tx.QueryRow(ctx, `SELECT published FROM catalogue_items WHERE slug = $1`, before).Scan(&listed); err != nil || listed {
		t.Fatalf("the old name is still listed: %v (%v)", listed, err)
	}
	if count(before) != 1 || count(after) != 1 {
		t.Fatalf("rows: %d old and %d new, want one of each", count(before), count(after))
	}
}
