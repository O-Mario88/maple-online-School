package solutiontext

import (
	"reflect"
	"strings"
	"testing"
)

func TestParseReadsEachKindOfLine(t *testing.T) {
	got := Parse("# Solution\n\n## 1. Model\nLet it be\n$$ 2x = 40\n• one\n1. first\n![The graph](graph)")
	want := []Kind{Title, Heading, Paragraph, Equation, Bullet, Number, Figure}
	if len(got) != len(want) {
		t.Fatalf("%d blocks, want %d: %+v", len(got), len(want), got)
	}
	for i, k := range want {
		if got[i].Kind != k {
			t.Errorf("block %d is %v, want %v", i, got[i].Kind, k)
		}
	}
	if got[6].Figure != "graph" || got[6].Alt != "The graph" {
		t.Errorf("figure = %+v", got[6])
	}
	if !got[3].Runs[0].Math {
		t.Error("an equation's runs are maths")
	}
}

func TestParseReadsMarksInsideALine(t *testing.T) {
	for name, tc := range map[string]struct {
		line string
		want []Run
	}{
		"bold in a sentence":          {"a **b** c", []Run{{Text: "a "}, {Text: "b", Style: Style{Bold: true}}, {Text: " c"}}},
		"italic and underline":        {"*a* __b__", []Run{{Text: "a", Style: Style{Italic: true}}, {Text: " "}, {Text: "b", Style: Style{Underline: true}}}},
		"maths":                       {"be $x$ m", []Run{{Text: "be "}, {Text: "x", Style: Style{Math: true}}, {Text: " m"}}},
		"raised and lowered":          {"H_{2}O m^{2}", []Run{{Text: "H"}, {Text: "2", Style: Style{Sub: true}}, {Text: "O m"}, {Text: "2", Style: Style{Sup: true}}}},
		"colour":                      {"{red:hot}", []Run{{Text: "hot", Style: Style{Colour: "red"}}}},
		"a colour Maple doesn't keep": {"{pink:hot}", []Run{{Text: "{pink:hot}"}}},
		"link":                        {"[site](https://maple.ug/a)", []Run{{Text: "site", Style: Style{Href: "https://maple.ug/a"}}}},
		"a link that isn't a page":    {"[site](javascript:alert(1))", []Run{{Text: "[site](javascript:alert(1))"}}},
		"fraction":                    {`\frac{−b}{2a}`, []Run{{Num: []Run{{Text: "−b"}}, Den: []Run{{Text: "2a"}}}}},
		"an unclosed mark is itself":  {"2 * 3 = 6", []Run{{Text: "2 * 3 = 6"}}},
		"escaped marks":               {`2\*3\*4 \$5`, []Run{{Text: "2*3*4 $5"}}},
		"marks inside marks":          {"**a {blue:b}**", []Run{{Text: "a ", Style: Style{Bold: true}}, {Text: "b", Style: Style{Bold: true, Colour: "blue"}}}},
	} {
		t.Run(name, func(t *testing.T) {
			got := Parse(tc.line)
			if len(got) != 1 || !reflect.DeepEqual(got[0].Runs, tc.want) {
				t.Errorf("%q = %+v, want %+v", tc.line, got, tc.want)
			}
		})
	}
}

func TestPlainReadsAsATeacherWouldReadItAloud(t *testing.T) {
	got := Plain(Parse("## Area\nThe vertex is\n$$ x = \\frac{−b}{2a} = 10\nso $A = 100$ m^{2} and H_{2}O **stays**\n• a list\n![Graph](graph)"))
	want := "Area\nThe vertex is\nx = −b/2a = 10\nso A = 100 m² and H₂O stays\n• a list\n[Graph]"
	if got != want {
		t.Errorf("plain:\n%s\nwant:\n%s", got, want)
	}
}

// Work can be long and typed by anyone: nothing it holds may make reading it slow or fail.
func TestParseCopesWithHostileText(t *testing.T) {
	for _, s := range []string{
		strings.Repeat("{red:", 20000), strings.Repeat("**", 20000), strings.Repeat(`\frac{`, 5000),
		strings.Repeat("[a](", 20000), "\\", "^{", "{", "![", "$", "$$",
	} {
		Plain(Parse(s))
	}
}

func FuzzParse(f *testing.F) {
	f.Add(`**a** \frac{1}{2} {red:x} [l](https://a.b) $y$ ^{2}`)
	f.Fuzz(func(_ *testing.T, s string) { Plain(Parse(s)) })
}
