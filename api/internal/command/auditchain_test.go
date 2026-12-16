package command

import (
	"testing"
	"time"
)

func TestTheChainFingerprintsEachEventAsTheDesignDoes(t *testing.T) {
	at := time.Date(2026, time.October, 26, 11, 32, 0, 0, time.UTC)
	first := ChainHash(ChainGenesis, "log_1", at, "Mary N.", "Updated user role")
	if first != "45ff3135" {
		t.Errorf("first fingerprint %s; want the design's 45ff3135", first)
	}
	second := ChainHash(first, "log_2", time.Date(2026, time.October, 26, 13, 18, 0, 0, eat), "David O.", "Admin login")
	if second != "83501ba2" {
		t.Errorf("second fingerprint %s; want the design's 83501ba2", second)
	}
	if got := ChainHash(ChainGenesis, "log_9", time.Date(2026, time.October, 25, 16, 20, 0, 0, eat), "Agnès N.", "Uploaded material"); got != "d0c4ea22" {
		t.Errorf("a name beyond ASCII fingerprints %s; want d0c4ea22", got)
	}
}

func TestBrokenChainNamesTheFirstEventThatNoLongerMatches(t *testing.T) {
	at := time.Date(2026, time.October, 26, 14, 0, 0, 0, eat)
	links := []ChainLink{{Ref: "log_1", At: at, User: "Mary N.", Action: "Admin login"}, {Ref: "log_2", At: at, User: "Mary N.", Action: "Exported user list"}, {Ref: "log_3", At: at, User: "System", Action: "Bulk data query"}}
	prev := ChainGenesis
	for i := range links {
		links[i].PrevHash, links[i].Hash = prev, ChainHash(prev, links[i].Ref, links[i].At, links[i].User, links[i].Action)
		prev = links[i].Hash
	}
	if broken, ok := VerifyChain(links); !ok || broken != "" {
		t.Fatalf("intact chain reported broken at %q", broken)
	}
	links[1].Action = "Viewed user list"
	if broken, ok := VerifyChain(links); ok || broken != "log_2" {
		t.Errorf("edited chain: ok %v, broken at %q; want log_2", ok, broken)
	}
}

func TestPersonalDataIsMaskedAsTheDesignMasksIt(t *testing.T) {
	cases := map[string]string{"mary.n@maple.com": "ma•••@maple.com", "j@x.ug": "j•••@x.ug", "-": "-", "users.csv": "users.csv"}
	for in, want := range cases {
		if got := MaskEmail(in); got != want {
			t.Errorf("MaskEmail(%q) = %q; want %q", in, got, want)
		}
	}
	for in, want := range map[string]string{"197.210.12.5": "197.210.•.•", "-": "-", "::1": "::1"} {
		if got := MaskIP(in); got != want {
			t.Errorf("MaskIP(%q) = %q; want %q", in, got, want)
		}
	}
}
