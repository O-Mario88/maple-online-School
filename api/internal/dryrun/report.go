package dryrun

import (
	"fmt"
	"strconv"
	"strings"
	"time"
)

// Render writes the report as Markdown, for the review §65 asks for before a live migration.
func Render(rep Report) string {
	var b strings.Builder
	fmt.Fprintf(&b, "# Migration dry run: %s\n\nRun %s on a restored copy.\n\n", rep.Database, rep.Started.Format(time.RFC3339))
	writeResult(&b, rep)
	writeMigrations(&b, rep)
	writeKept(&b, rep)
	writeStatuses(&b, rep)
	writeAmbiguous(&b, rep)
	b.WriteString(rollbackPlan)
	return b.String()
}

func writeResult(b *strings.Builder, rep Report) {
	b.WriteString("## Result\n\n")
	if len(rep.Failures) > 0 {
		b.WriteString("**FAIL.** Do not migrate a live database until each of these is resolved:\n\n")
		for _, f := range rep.Failures {
			fmt.Fprintf(b, "- %s\n", f)
		}
		b.WriteString("\n")
		return
	}
	b.WriteString("**PASS.** No kept record was lost when migrating")
	if rep.RolledBack {
		fmt.Fprintf(b, ", and after rolling back to %d every kept record was as it was before", rep.From)
	} else {
		b.WriteString("; the copy was not rolled back")
	}
	b.WriteString(".")
	if changed := changedRows(rep); changed > 0 {
		fmt.Fprintf(b, " %d kept rows changed when migrating; review them below.", changed)
	}
	b.WriteString("\n\n")
}

func writeMigrations(b *strings.Builder, rep Report) {
	b.WriteString("## Migrations\n\n")
	if rep.To <= rep.From {
		fmt.Fprintf(b, "Nothing to apply: the copy already stands at %d, the build's newest migration.\n\n", rep.From)
		return
	}
	versions := make([]string, len(rep.Applied))
	for i, v := range rep.Applied {
		versions[i] = strconv.FormatInt(v, 10)
	}
	fmt.Fprintf(b, "From %d to %d: %d applied (%s) in %s.", rep.From, rep.To, len(rep.Applied),
		strings.Join(versions, ", "), rep.UpTook.Round(time.Millisecond))
	if rep.RolledBack {
		fmt.Fprintf(b, " Rolled back to %d in %s.", rep.From, rep.DownTook.Round(time.Millisecond))
	}
	b.WriteString("\n\n")
}

func writeKept(b *strings.Builder, rep Report) {
	b.WriteString("## Kept records (§65)\n\nEach row is checked by its primary key against a hash of the columns it had " +
		"before, so a column a migration adds is not a change. A table without a primary key is only counted.\n\n")
	b.WriteString("| Kept record | Table | Before | After migrating | Lost | Changed | After rolling back | Lost | Changed |\n")
	b.WriteString("|---|---|---|---|---|---|---|---|---|\n")
	for _, t := range rep.Tables {
		switch t.State {
		case StateAbsent:
			fmt.Fprintf(b, "| %s | %s | not in this database | | | | | | |\n", t.Category, t.Table)
		case StateNew:
			fmt.Fprintf(b, "| %s | %s | made by these migrations | | | | | | |\n", t.Category, t.Table)
		default:
			back := []string{"not rolled back", "", ""}
			if rep.RolledBack {
				back = []string{itoa(t.AfterRollback), itoa(t.LostAfterRollback), itoa(t.ChangedAfterRollback)}
			}
			table := t.Table
			if !t.Keyed {
				table += " (counted only)"
			}
			fmt.Fprintf(b, "| %s | %s | %d | %d | %d | %d | %s |\n", t.Category, table, t.Before, t.Migrated, t.Lost,
				t.Changed, strings.Join(back, " | "))
		}
	}
	b.WriteString("\n")
	for _, t := range rep.Tables {
		if len(t.Samples) > 0 {
			fmt.Fprintf(b, "- %s, rows lost or changed (first %d): %s\n", t.Table, len(t.Samples), strings.Join(t.Samples, "; "))
		}
	}
	if changedRows(rep) > 0 {
		b.WriteString("\nA migration may correct data on purpose; a changed historical assessment record must still " +
			"carry the curriculum version it was made under (§65).\n")
	}
	b.WriteString("\n")
}

func writeStatuses(b *strings.Builder, rep Report) {
	b.WriteString("## Resources by review status (§64)\n\n")
	if len(rep.Levels) == 0 {
		b.WriteString("No library item or past paper falls under a level's review.\n\n")
		return
	}
	b.WriteString("| Level |")
	for _, s := range Statuses {
		fmt.Fprintf(b, " %s |", s.Label)
	}
	b.WriteString(" Total |\n|---|" + strings.Repeat("---|", len(Statuses)+1) + "\n")
	for _, l := range rep.Levels {
		total := 0
		fmt.Fprintf(b, "| %s |", l.Level)
		for _, s := range Statuses {
			fmt.Fprintf(b, " %d |", l.Counts[s.Key])
			total += l.Counts[s.Key]
		}
		fmt.Fprintf(b, " %d |\n", total)
	}
	fmt.Fprintf(b, "\nA resource no one has reviewed is unverified. Past papers still labelled unclassified: %d.\n\n", rep.Unlabelled)
}

func writeAmbiguous(b *strings.Builder, rep Report) {
	b.WriteString("## Ambiguous classifications\n\n")
	if rep.AmbiguousN == 0 {
		b.WriteString("None.\n\n")
		return
	}
	fmt.Fprintf(b, "%d resources need a reviewer before anything relies on their place", rep.AmbiguousN)
	if rep.AmbiguousN > len(rep.Ambiguous) {
		fmt.Fprintf(b, " (the first %d are listed)", len(rep.Ambiguous))
	}
	b.WriteString(":\n\n| Kind | Id | Title | Why |\n|---|---|---|---|\n")
	for _, a := range rep.Ambiguous {
		fmt.Fprintf(b, "| %s | %s | %s | %s |\n", a.Kind, a.Ref, cell(a.Title), cell(a.Reason))
	}
	b.WriteString("\n")
}

const rollbackPlan = `## Rolling back a live database

1. Take a backup of the live database and restore it to a database whose name ends in _dryrun.
2. Run this dry run on that copy and review this report with the academic and technical leads.
3. Migrate the live database only with the deployment approval §65 asks for, after a PASS.
4. To roll back a live database, restore the backup taken in step 1. The rollback proven above shows the
   migrations themselves can be undone on the copy; the backup is the way back for live data, since rows
   written after migrating would not survive undoing a migration that made their table.
`

func changedRows(rep Report) int64 {
	var n int64
	for _, t := range rep.Tables {
		n += t.Changed
	}
	return n
}

func itoa(n int64) string { return strconv.FormatInt(n, 10) }

// cell keeps a value from breaking its table row.
func cell(s string) string { return strings.NewReplacer("|", `\|`, "\n", " ").Replace(s) }
