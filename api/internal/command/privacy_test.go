package command

import (
	"testing"
	"time"
)

func TestARequestIsReleasedOnlyOnceItsRequesterAndAnyGuardianAreVerified(t *testing.T) {
	cases := []struct {
		name string
		r    privacyState
		want string
	}{
		{"unverified requester", privacyState{Kind: "Export", Status: "Pending"}, "Verify the requester’s identity first."},
		{"minor without guardian", privacyState{Kind: "Export", Status: "Pending", Minor: true, IdentityVerified: true},
			"This involves a minor: verify the parent or guardian and their link to the learner first."},
		{"ready", privacyState{Kind: "Access", Status: "Pending", IdentityVerified: true}, ""},
	}
	for _, c := range cases {
		if got := releaseBlock(c.r); got != c.want {
			t.Errorf("%s: %q; want %q", c.name, got, c.want)
		}
	}
}

func TestADeletionKeepsWhatTheLawHolds(t *testing.T) {
	holds := legalHolds([]string{"Personal Profile", "Payment History", "Communications", "Exam Results"})
	if len(holds) != 2 || holds[0].Item != "Payment History" || holds[0].Why != "Financial records kept 7 years (tax law)" || holds[1].Item != "Exam Results" {
		t.Errorf("holds %+v", holds)
	}
}

func TestDecisionsFollowTheDesignsRules(t *testing.T) {
	now := time.Date(2026, 10, 26, 12, 0, 0, 0, time.UTC)
	ready := privacyState{Status: "Pending", IdentityVerified: true, Scope: []string{"Personal Profile", "Payment History"}}

	export := ready
	export.Kind = "Export"
	got, refusal := decide(export, "approve", "", now)
	if refusal != nil || got.Status != "Completed" || got.LinkExpires == nil || !got.LinkExpires.Equal(now.Add(72*time.Hour)) {
		t.Errorf("export approved: %+v %v", got, refusal)
	}
	correction := ready
	correction.Kind = "Correction"
	if got, _ := decide(correction, "approve", "", now); got.Status != "Completed" || got.LinkExpires != nil {
		t.Errorf("a correction has no download link: %+v", got)
	}
	deletion := ready
	deletion.Kind = "Deletion"
	if got, _ := decide(deletion, "approve", "", now); got.Status != "Processing" || len(got.Retained) != 1 || got.Retained[0] != "Payment History" {
		t.Errorf("deletion starts and keeps the legal holds: %+v", got)
	}
	if _, refusal := decide(privacyState{Kind: "Export", Status: "Pending"}, "approve", "", now); refusal == nil || refusal.status != 409 {
		t.Errorf("an unverified requester's data is refused: %v", refusal)
	}
	if _, refusal := decide(ready, "reject", "  ", now); refusal == nil || refusal.status != 400 {
		t.Errorf("a rejection needs a reason: %v", refusal)
	}
	if got, _ := decide(ready, "reject", " Fails verification. ", now); got.Status != "Rejected" || got.Note != "Fails verification." {
		t.Errorf("rejected: %+v", got)
	}
	if got, _ := decide(ready, "info", "Send a copy of your ID.", now); got.Status != "Under Review" || got.Note != "Send a copy of your ID." {
		t.Errorf("more information asked: %+v", got)
	}
	done := privacyState{Kind: "Export", Status: "Completed", IdentityVerified: true}
	if _, refusal := decide(done, "reject", "Late.", now); refusal == nil || refusal.status != 409 {
		t.Errorf("a completed request stays decided: %v", refusal)
	}
}

func TestVerifyingFollowsWhatTheRequestNeeds(t *testing.T) {
	adult := privacyState{Kind: "Access", Status: "Pending"}
	if got, refusal := verify(adult, "identity"); refusal != nil || !got.IdentityVerified {
		t.Errorf("identity verified: %+v %v", got, refusal)
	}
	if _, refusal := verify(adult, "guardian"); refusal == nil || refusal.status != 400 {
		t.Errorf("no guardian to verify without a minor: %v", refusal)
	}
	if _, refusal := verify(privacyState{Kind: "Access", Status: "Pending", IdentityVerified: true}, "identity"); refusal == nil || refusal.status != 409 {
		t.Errorf("already verified: %v", refusal)
	}
	if got, refusal := verify(privacyState{Kind: "Export", Status: "Pending", Minor: true}, "guardian"); refusal != nil || !got.GuardianVerified {
		t.Errorf("guardian verified: %+v %v", got, refusal)
	}
}

func TestPrivacyCountsByStatusAndKind(t *testing.T) {
	c := privacyCounts([]PrivacyRequest{{Kind: "Export", Status: "Pending"}, {Kind: "Deletion", Status: "Processing"}, {Kind: "Export", Status: "Completed"}})
	if c["total"] != 3 || c["pending"] != 1 || c["processing"] != 1 || c["completed"] != 1 || c["rejected"] != 0 || c["tab:export"] != 2 || c["tab:deletion"] != 1 || c["tab:other"] != 0 {
		t.Errorf("counts %v", c)
	}
}

func TestADeletionAlreadyInProcessingIsNotApprovedTwice(t *testing.T) {
	started := privacyState{Ref: "DRQ-1", Kind: "Deletion", Status: "Processing", IdentityVerified: true, Retained: []string{"Payment History"}}
	if _, refusal := decide(started, "approve", "", time.Now()); refusal == nil || refusal.status != 409 {
		t.Errorf("approving a deletion already started: %v; want a refusal", refusal)
	}
}
