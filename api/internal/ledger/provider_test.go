package ledger

import "testing"

func TestEntriesNameTheProviderHoldingTheirMoney(t *testing.T) {
	cases := []struct{ method, want string }{
		{"mtn_momo", "MTN MoMo"}, {"airtel_money", "Airtel Money"}, {"card", "Flutterwave"}, {"bank", ""}, {"cash", ""},
	}
	for _, c := range cases {
		if got := ProviderFor(c.method); got != c.want {
			t.Errorf("ProviderFor(%q) = %q, want %q", c.method, got, c.want)
		}
	}
	original := Entry{Key: "k", Metadata: map[string]any{"gross": 10}}
	tagged := original.WithProvider("MTN MoMo")
	if tagged.Metadata[MetaProvider] != "MTN MoMo" || tagged.Metadata["gross"] != 10 {
		t.Errorf("tagged metadata: %v", tagged.Metadata)
	}
	if _, ok := original.Metadata[MetaProvider]; ok {
		t.Errorf("the original entry changed: %v", original.Metadata)
	}
	if untagged := original.WithProvider(""); untagged.Metadata[MetaProvider] != nil {
		t.Errorf("an empty provider was kept: %v", untagged.Metadata)
	}
}
