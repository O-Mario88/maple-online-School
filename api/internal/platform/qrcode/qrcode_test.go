package qrcode

import (
	"errors"
	"strings"
	"testing"
)

// Read back with macOS's own QR reader when it was kept here, as were codes of every size up to 106 bytes.
const known = `
	#######.#...#.#######
	#.....#..#.#..#.....#
	#.###.#.......#.###.#
	#.###.#.##..#.#.###.#
	#.###.#.#.###.#.###.#
	#.....#.#.#.#.#.....#
	#######.#.#.#.#######
	........#.#..........
	#...#.###.#.######..#
	...#.#.#.#..#.#.#.##.
	###..##...#.##..#..#.
	#...##.....###.##..#.
	####.##.####...#.#...
	........#.#.#####.##.
	#######.#.##.##.##.#.
	#.....#..#...#.#.....
	#.###.#.#...#..##....
	#.###.#..#.#..#.##.##
	#.###.#..#.#...###...
	#.....#..##.#...#....
	#######.#..#.#.#....#
`

func TestACodeIsTheOneAReaderReads(t *testing.T) {
	code, err := Encode("maple.test/1")
	if err != nil {
		t.Fatal(err)
	}
	for y, line := range strings.Fields(known) {
		for x, square := range line {
			if code[y][x] != (square == '#') {
				t.Fatalf("the square across %d and down %d differs", x, y)
			}
		}
	}
}

func TestACodeGrowsWithItsTextUpToTheLargest(t *testing.T) {
	for length, side := range map[int]int{1: 21, 14: 21, 15: 25, 42: 29, 62: 33, 84: 37, 106: 41} {
		code, err := Encode(strings.Repeat("a", length))
		if err != nil || len(code) != side || len(code[0]) != side {
			t.Errorf("%d bytes: %d squares a side, %v, want %d", length, len(code), err, side)
		}
	}
	if _, err := Encode(strings.Repeat("a", 107)); !errors.Is(err, ErrTooLong) {
		t.Errorf("107 bytes: %v", err)
	}
}
