import { JSDOM } from 'jsdom';

import { readLine, readPage, solutionHtml, type Pens } from './solution-html';

const PENS: Pens = { blue: '#0000ff', red: '#ff0000', green: '#00ff00', orange: '#ffa500', purple: '#800080', grey: '#808080' };

const { document } = new JSDOM().window;
const page = (html: string) => {
  const root = document.createElement('div');
  root.innerHTML = html;
  return root;
};

test.each([
  '# Solution\n## 1. Model\nLet it be $x$ metres, **so** *it* __is__\n$$ x = \\frac{−b}{2a} = 10 m^{2}\n• one\n• two\n1. first\n2. second\n![The graph](graph)',
  '3. third\n4. fourth',
  '{red:hot} H_{2}O [page](https://maple.ug/a?b=1&c=2)',
  'a < b & "c"',
  '$\\frac{x^{2}}{y} + 1$',
])('work put on the page reads back the same: %s', (text) => {
  expect(readPage(page(solutionHtml(text, PENS, '/graph.png')), PENS)).toBe(text);
});

test('nothing a learner types becomes part of the page', () => {
  const root = page(solutionHtml('<img src=x onerror=alert(1)><script>bad()</script>\n![" onload="x](graph)\n[a](https://b.c/"onclick=)', PENS, '"><script>'));
  expect(root.querySelectorAll('script')).toHaveLength(0);
  expect(root.querySelectorAll('img')).toHaveLength(1);
  expect([...root.querySelectorAll('*')].flatMap((e) => e.getAttributeNames()).filter((n) => n.startsWith('on'))).toEqual([]);
  expect(root.textContent).toContain('<img src=x onerror=alert(1)>');
});

test('what the browser makes while typing is read as lines', () => {
  expect(readPage(page('first<div>second<br>third</div><p><br></p><div><b>a</b>&nbsp;b</div>'), PENS)).toBe('first\nsecond\nthird\n**a** b');
});

test('only what the marks can say is kept from the page', () => {
  expect(readPage(page('<p><span style="font-size:90px">big</span> <font color="#123456">odd</font> <a href="javascript:x()">link</a></p>'), PENS)).toBe('big odd link');
  expect(readPage(page('<p><font color="rgb(255, 0, 0)">red</font></p>'), PENS)).toBe('{red:red}');
});

test('a final answer is one line', () => {
  expect(readLine(page('10 m × 10 m, 100 m<sup>2</sup> '), PENS)).toBe('10 m × 10 m, 100 m^{2}');
});
