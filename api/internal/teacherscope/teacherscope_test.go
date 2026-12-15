package teacherscope

import "testing"

func TestShowsKeepsSchoolAndPersonalItemsApart(t *testing.T) {
	cases := []struct {
		name   string
		filter int64
		school int64
		want   bool
	}{
		{"no workspace shows a school's item", All, 7, true},
		{"no workspace shows a personal item", All, 0, true},
		{"a school shows its own item", 7, 7, true},
		{"a school hides another school's item", 7, 8, false},
		{"a school hides a personal item", 7, 0, false},
		{"personal shows a personal item", Personal, 0, true},
		{"personal hides a school's item", Personal, 7, false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := (Workspace{Filter: tc.filter}).Shows(tc.school); got != tc.want {
				t.Fatalf("Shows(%d) in %d = %v, want %v", tc.school, tc.filter, got, tc.want)
			}
		})
	}
}
