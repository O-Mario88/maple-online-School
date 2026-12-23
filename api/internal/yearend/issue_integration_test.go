package yearend

import (
	"context"
	"crypto/ed25519"
	"crypto/sha256"
	"strings"
	"testing"
)

// completeYear is work in every term: formative (1 + 2/3) / 2 = 16.7 of 20, summative 56 of 80, 72.7 in all.
func (y yearWorld) completeYear() {
	y.marked("quiz", 12, "2026-03-10")
	y.activity("demonstrating", "2026-04-02")
	y.marked("quiz", 16, "2026-07-01")
	y.activity("developing", "2026-10-20")
}

func (y yearWorld) certificates() []struct {
	title, issuer, signature string
	competencies             []string
} {
	y.w.T.Helper()
	rows, err := y.w.Pool.Query(context.Background(), `SELECT title, issuer, signature, competencies FROM certificates WHERE holder_id = $1`, y.learner)
	if err != nil {
		y.w.T.Fatal(err)
	}
	defer rows.Close()
	var out []struct {
		title, issuer, signature string
		competencies             []string
	}
	for rows.Next() {
		var c struct {
			title, issuer, signature string
			competencies             []string
		}
		if err := rows.Scan(&c.title, &c.issuer, &c.signature, &c.competencies); err != nil {
			y.w.T.Fatal(err)
		}
		out = append(out, c)
	}
	return out
}

func testKey() ed25519.PrivateKey {
	seed := sha256.Sum256([]byte("year-end test key"))
	return ed25519.NewKeyFromSeed(seed[:])
}

// Edwin, 23 Dec 2026: independent learners have no school, so no report card; they get a certificate of completion
// once the year is complete. Maple issues and signs it the day after the year's last term, tells the family, and
// issues it once.
func TestAnIndependentLearnerGetsTheirYearsCertificateOnce(t *testing.T) {
	y := newYearWorld(t)
	ctx := context.Background()
	y.exec(`INSERT INTO account_setups (account_id, track_id, class_level_id)
		SELECT $1, el.track_id, cl.id FROM curriculum_classlevel cl JOIN curriculum_educationlevel el ON el.id = cl.level_id WHERE cl.id = $2`, y.learner, y.level)
	y.completeYear()

	if n, err := IssueDue(ctx, y.w.Pool, testKey(), "2026-12-04"); err != nil || len(y.certificates()) != 0 {
		t.Fatalf("on Term 3's last day nothing is issued: %d %v", n, err)
	}
	if _, err := IssueDue(ctx, y.w.Pool, testKey(), "2026-12-05"); err != nil {
		t.Fatal(err)
	}
	certs := y.certificates()
	if len(certs) != 1 {
		t.Fatalf("one certificate for the year: %+v", certs)
	}
	c := certs[0]
	if c.title != "S2 2026: certificate of completion" || c.issuer != "Maple Online School" || c.signature == "" {
		t.Errorf("the certificate: %+v", c)
	}
	if len(c.competencies) != 1 || !strings.HasSuffix(c.competencies[0], ": B, Very Good (72.7 of 100)") {
		t.Errorf("each subject's grade: %v", c.competencies)
	}
	if y.w.Notes(y.learner, "year_certificate") != 1 {
		t.Error("the learner is told")
	}

	if _, err := IssueDue(ctx, y.w.Pool, testKey(), "2026-12-06"); err != nil || len(y.certificates()) != 1 || y.w.Notes(y.learner, "year_certificate") != 1 {
		t.Errorf("issued once: %d certificates, err %v", len(y.certificates()), err)
	}
}

// A learner at a school gets the school's report card instead, and an incomplete year gets no certificate.
func TestOnlyACompleteIndependentYearGetsACertificate(t *testing.T) {
	school := newYearWorld(t)
	s := school.w.School("Year End School")
	class := school.w.Class(s, school.teacher)
	school.exec(`UPDATE classes_class SET class_level_id = $1 WHERE id = $2`, school.level, class)
	school.w.Enrol(class, school.learner)
	school.exec(`INSERT INTO account_setups (account_id, track_id, class_level_id)
		SELECT $1, el.track_id, cl.id FROM curriculum_classlevel cl JOIN curriculum_educationlevel el ON el.id = cl.level_id WHERE cl.id = $2`, school.learner, school.level)
	school.completeYear()

	partial := newYearWorld(t)
	partial.exec(`INSERT INTO account_setups (account_id, track_id, class_level_id)
		SELECT $1, el.track_id, cl.id FROM curriculum_classlevel cl JOIN curriculum_educationlevel el ON el.id = cl.level_id WHERE cl.id = $2`, partial.learner, partial.level)
	partial.marked("quiz", 12, "2026-03-10")
	partial.activity("demonstrating", "2026-04-02")

	if _, err := IssueDue(context.Background(), school.w.Pool, testKey(), "2026-12-05"); err != nil {
		t.Fatal(err)
	}
	if n := len(school.certificates()); n != 0 {
		t.Errorf("a school learner got %d year certificates", n)
	}
	if n := len(partial.certificates()); n != 0 {
		t.Errorf("an incomplete year got %d certificates", n)
	}
}
