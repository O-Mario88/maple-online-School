// Package qrcode turns a short text, such as a web address, into the squares of a QR code (ISO/IEC 18004): byte mode,
// error correction level M, which still reads with about 15% of the code damaged. It covers sizes 1 to 6, so texts of
// up to 106 bytes, which is what Maple prints on its documents.
package qrcode

import "errors"

// ErrTooLong is a text that doesn't fit the largest size.
var ErrTooLong = errors.New("qrcode: the text is over 106 bytes")

// Code is a square of dark (true) and light squares, without the blank margin a printed code needs: four squares.
type Code [][]bool

// size is one version at level M: its data is split into blocks, each with its own error-correction bytes.
type size struct{ blocks, data, correction, align int }

// The first six versions; every block of a version is the same length.
var sizes = []size{{1, 16, 10, 0}, {1, 28, 16, 18}, {1, 44, 26, 22}, {2, 32, 18, 26}, {2, 43, 24, 30}, {4, 27, 16, 34}}

const (
	headerBytes   = 2 // the mode and the length take a byte and a half, the end a half
	masks         = 8
	timing        = 6 // the row and column of alternating squares
	finder        = 7
	byteMode      = 0b0100
	formatMask    = 0b101010000010010
	formatDivisor = 0b10100110111
	fieldDivisor  = 0x11d // GF(256)'s polynomial
)

// Encode is the text's QR code at the smallest size that holds it.
func Encode(text string) (Code, error) {
	for i, s := range sizes {
		if len(text)+headerBytes <= s.blocks*s.data {
			return draw(17+4*(i+1), s, codewords(text, s)), nil
		}
	}
	return nil, ErrTooLong
}

// codewords are the text's bytes and their error correction, dealt from the blocks in turn.
func codewords(text string, s size) []byte {
	room := s.blocks * s.data
	data := make([]byte, 0, room)
	carry := byte(byteMode)
	for _, b := range append([]byte{byte(len(text))}, text...) {
		data = append(data, carry<<4|b>>4)
		carry = b & 0xf
	}
	data = append(data, carry<<4)
	for pad := byte(0xec); len(data) < room; pad ^= 0xec ^ 0x11 {
		data = append(data, pad)
	}
	divisor := generator(s.correction)
	corrections := make([][]byte, s.blocks)
	for b := range corrections {
		corrections[b] = remainder(data[b*s.data:(b+1)*s.data], divisor)
	}
	out := make([]byte, 0, s.blocks*(s.data+s.correction))
	for i := range s.data {
		for b := range s.blocks {
			out = append(out, data[b*s.data+i])
		}
	}
	for i := range s.correction {
		for b := range s.blocks {
			out = append(out, corrections[b][i])
		}
	}
	return out
}

func multiply(x, y byte) byte {
	z := 0
	for i := 7; i >= 0; i-- {
		z = z<<1 ^ (z>>7)*fieldDivisor
		z ^= int(y>>i&1) * int(x)
	}
	return byte(z)
}

// generator is the Reed-Solomon divisor of a degree, its leading 1 left out.
func generator(degree int) []byte {
	out := make([]byte, degree)
	out[degree-1] = 1
	root := byte(1)
	for range degree {
		for j := range out {
			out[j] = multiply(out[j], root)
			if j+1 < degree {
				out[j] ^= out[j+1]
			}
		}
		root = multiply(root, 2)
	}
	return out
}

func remainder(data, divisor []byte) []byte {
	out := make([]byte, len(divisor))
	for _, b := range data {
		factor := b ^ out[0]
		copy(out, out[1:])
		out[len(out)-1] = 0
		for i, d := range divisor {
			out[i] ^= multiply(d, factor)
		}
	}
	return out
}

// grid is a code being drawn; fixed squares carry patterns, never data.
type grid struct {
	dark, fixed Code
	side        int
}

func newGrid(side int) grid {
	g := grid{dark: make(Code, side), fixed: make(Code, side), side: side}
	for y := range side {
		g.dark[y], g.fixed[y] = make([]bool, side), make([]bool, side)
	}
	return g
}

func (g grid) fix(x, y int, dark bool) {
	if x >= 0 && y >= 0 && x < g.side && y < g.side {
		g.dark[y][x], g.fixed[y][x] = dark, true
	}
}

// rings draws a square of rings around a centre: out to radius, dark except the rings named light.
func (g grid) rings(cx, cy, radius int, light ...int) {
	for dy := -radius; dy <= radius; dy++ {
		for dx := -radius; dx <= radius; dx++ {
			ring, dark := max(dx, -dx, dy, -dy), true
			for _, l := range light {
				dark = dark && ring != l
			}
			g.fix(cx+dx, cy+dy, dark)
		}
	}
}

func draw(side int, s size, words []byte) Code {
	g := newGrid(side)
	for i := range side {
		g.fix(timing, i, i%2 == 0)
		g.fix(i, timing, i%2 == 0)
	}
	middle := finder / 2
	for _, at := range [][2]int{{middle, middle}, {side - 1 - middle, middle}, {middle, side - 1 - middle}} {
		g.rings(at[0], at[1], 4, 2, 4)
	}
	if s.align > 0 {
		g.rings(s.align, s.align, 2, 1)
	}
	g.format(0) // keeps its squares free of data
	g.place(words)

	best, least := 0, -1
	for mask := range masks {
		g.flip(mask)
		g.format(mask)
		if p := g.penalty(); least < 0 || p < least {
			best, least = mask, p
		}
		g.flip(mask) // flipping twice puts the data back
	}
	g.flip(best)
	g.format(best)
	return g.dark
}

// format writes which mask is on, twice, with its own error correction. Level M is 00.
func (g grid) format(mask int) {
	rest := mask
	for range 10 {
		rest = rest<<1 ^ (rest>>9)*formatDivisor
	}
	bits := (mask<<10 | rest) ^ formatMask
	bit := func(i int) bool { return bits>>i&1 == 1 }
	for i := range 6 {
		g.fix(8, i, bit(i))
	}
	g.fix(8, 7, bit(6))
	g.fix(8, 8, bit(7))
	g.fix(7, 8, bit(8))
	for i := 9; i < 15; i++ {
		g.fix(14-i, 8, bit(i))
	}
	for i := range 8 {
		g.fix(g.side-1-i, 8, bit(i))
	}
	for i := 8; i < 15; i++ {
		g.fix(8, g.side-15+i, bit(i))
	}
	g.fix(8, g.side-8, true)
}

// place lays the bits in pairs of columns, right to left, up then down.
func (g grid) place(words []byte) {
	i := 0
	for right := g.side - 1; right >= 1; right -= 2 {
		if right == timing {
			right--
		}
		for step := range g.side {
			y := step
			if (right+1)&2 == 0 {
				y = g.side - 1 - step
			}
			for _, x := range []int{right, right - 1} {
				if !g.fixed[y][x] && i < 8*len(words) {
					g.dark[y][x] = words[i/8]>>(7-i%8)&1 == 1
					i++
				}
			}
		}
	}
}

func masked(mask, x, y int) bool {
	switch mask {
	case 0:
		return (x+y)%2 == 0
	case 1:
		return y%2 == 0
	case 2:
		return x%3 == 0
	case 3:
		return (x+y)%3 == 0
	case 4:
		return (x/3+y/2)%2 == 0
	case 5:
		return x*y%2+x*y%3 == 0
	case 6:
		return (x*y%2+x*y%3)%2 == 0
	}
	return ((x+y)%2+x*y%3)%2 == 0
}

func (g grid) flip(mask int) {
	for y := range g.side {
		for x := range g.side {
			if !g.fixed[y][x] && masked(mask, x, y) {
				g.dark[y][x] = !g.dark[y][x]
			}
		}
	}
}

// penalty scores what makes a code hard to read: long runs, blocks of one shade, look-alikes of the corner squares,
// and far more of one shade than the other.
func (g grid) penalty() int {
	total, dark := 0, 0
	for a := range g.side {
		total += runs(g.side, func(b int) bool { return g.dark[a][b] })
		total += runs(g.side, func(b int) bool { return g.dark[b][a] })
		for b := range g.side {
			if g.dark[a][b] {
				dark++
			}
			if a > 0 && b > 0 && g.dark[a][b] == g.dark[a-1][b] && g.dark[a][b] == g.dark[a][b-1] && g.dark[a][b] == g.dark[a-1][b-1] {
				total += 3
			}
		}
	}
	squares := g.side * g.side
	off := max(20*dark-10*squares, 10*squares-20*dark)
	return total + off/squares*10
}

func runs(side int, dark func(int) bool) int {
	const lookalike, bits = 0b10111010000, 11
	total, length, window := 0, 0, 0
	for i := range side {
		if i > 0 && dark(i) == dark(i-1) {
			length++
		} else {
			length = 1
		}
		switch {
		case length == 5:
			total += 3
		case length > 5:
			total++
		}
		window = window << 1 & (1<<bits - 1)
		if dark(i) {
			window |= 1
		}
		if i >= bits-1 && (window == lookalike || window == 0b00001011101) {
			total += 40
		}
	}
	return total
}
