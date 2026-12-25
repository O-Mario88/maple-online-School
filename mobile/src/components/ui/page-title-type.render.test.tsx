/** The Accounting page's title on every page: 32 on a laptop and 27 on a phone on screen, whatever scale the page is drawn at. */
import fs from 'node:fs';
import path from 'node:path';

import { render, screen } from '@testing-library/react-native';
import { StyleSheet, Text, type TextStyle } from 'react-native';

import { Radii } from '@/constants/maple';
import { RefScale } from '@/features/public/home/RefScale';
import { pageTitleType } from '@/lib/page-scale';

import { PageTitle, ShellContext, usePageTitle } from './screen';
import { Type } from './Type';

function Title() {
  return (
    <Text testID="title" style={usePageTitle()}>
      Assignments
    </Text>
  );
}

function styleOf(id: string): TextStyle {
  return StyleSheet.flatten(screen.getByTestId(id).props.style as never) as TextStyle;
}

const laptop = { inShell: true, wide: true, contentWidth: 1452 };
const phone = { inShell: true, wide: false, contentWidth: undefined };

describe('the page title type', () => {
  it("is Accounting's 32 on a laptop and 27 on a phone, bold, with its line height and spacing", () => {
    expect(pageTitleType(true, 1)).toEqual({ fontSize: 32, lineHeight: 40, letterSpacing: -0.6, fontWeight: '800' });
    expect(pageTitleType(false, 1)).toEqual({ fontSize: 27, lineHeight: 34, letterSpacing: -0.5, fontWeight: '800' });
  });

  it('is written smaller or larger on a scaled page so it is the same size on screen', () => {
    expect(pageTitleType(true, 1.25).fontSize! * 1.25).toBeCloseTo(32, 5);
    expect(pageTitleType(true, 0.8).lineHeight! * 0.8).toBeCloseTo(40, 5);
    expect(pageTitleType(true, 0).fontSize).toBe(32);
  });

  it('follows the shell: a laptop page and a phone page', async () => {
    await render(
      <ShellContext.Provider value={laptop}>
        <Title />
      </ShellContext.Provider>,
    );
    expect(styleOf('title').fontSize).toBe(32);
  });

  it('is 27 on a phone', async () => {
    await render(
      <ShellContext.Provider value={phone}>
        <Title />
      </ShellContext.Provider>,
    );
    expect(styleOf('title').fontSize).toBe(27);
  });

  it('knows the scale of the page it is drawn in: a page laid out 1000 wide in 1250 of room writes its title at 25.6', async () => {
    await render(
      <ShellContext.Provider value={laptop}>
        <RefScale width={1250} refWidth={1000}>
          <Title />
        </RefScale>
      </ShellContext.Provider>,
    );
    expect(styleOf('title').fontSize! * 1.25).toBeCloseTo(32, 5);
  });

  it('a PageTitle reads the scale where it is drawn, so a page that wraps itself in the scaled frame still gets the standard', async () => {
    function Page() {
      return (
        <RefScale width={1250} refWidth={1000}>
          <PageTitle style={{ color: 'red' }}>Video Lessons</PageTitle>
        </RefScale>
      );
    }
    await render(
      <ShellContext.Provider value={laptop}>
        <Page />
      </ShellContext.Provider>,
    );
    const style = StyleSheet.flatten(screen.getByRole('header', { name: 'Video Lessons' }).props.style as never) as TextStyle;
    expect(style.fontSize! * 1.25).toBeCloseTo(32, 5);
    expect(style.color).toBe('red');
  });

  it('multiplies through a scaled part inside a scaled page', async () => {
    await render(
      <ShellContext.Provider value={laptop}>
        <RefScale width={1250} refWidth={1000}>
          <RefScale width={500} refWidth={1000}>
            <Title />
          </RefScale>
        </RefScale>
      </ShellContext.Provider>,
    );
    expect(styleOf('title').fontSize! * 1.25 * 0.5).toBeCloseTo(32, 5);
  });
});

describe("the page's heading drawn with Type", () => {
  it('takes the standard title whatever role it was written with', async () => {
    await render(
      <ShellContext.Provider value={laptop}>
        <Type role="displayTitle" pageTitle>
          My Learning Progress
        </Type>
      </ShellContext.Provider>,
    );
    const style = StyleSheet.flatten(screen.getByRole('header', { name: 'My Learning Progress' }).props.style as never) as TextStyle;
    expect(style.fontSize).toBe(32);
    expect(style.fontWeight).toBe('800');
  });

  it("leaves a compact header's name at its own size: a conversation's name is the page's heading but not a page title", async () => {
    await render(
      <ShellContext.Provider value={laptop}>
        <Type role="cardTitle" pageTitle>
          Ms. Achieng
        </Type>
      </ShellContext.Provider>,
    );
    const style = StyleSheet.flatten(screen.getByRole('header', { name: 'Ms. Achieng' }).props.style as never) as TextStyle;
    expect(style.fontSize).toBeLessThan(20);
  });

  it('leaves a figure drawn at title size as it was', async () => {
    await render(
      <ShellContext.Provider value={laptop}>
        <Type role="pageTitle" heading={false}>
          78
        </Type>
      </ShellContext.Provider>,
    );
    const style = StyleSheet.flatten(screen.getByText('78').props.style as never) as TextStyle;
    expect(style.fontWeight).toBe('700');
    expect(style.fontSize).not.toBe(32);
  });
});

describe('the standard on the learner, School Network, public and sign-in pages', () => {
  const SRC = path.resolve(__dirname, '../..');
  /** The Digital Library and the book reader belong to their own redesign. */
  const skipped = [`${path.sep}learner${path.sep}library${path.sep}`, `${path.sep}learner${path.sep}reader${path.sep}`, `${path.sep}learn${path.sep}library${path.sep}`];

  function sources(dir: string): string[] {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) return sources(full);
      return /\.tsx$/.test(entry.name) && !/\.test\.tsx$/.test(entry.name) ? [full] : [];
    });
  }

  /** The public and sign-in pages: everything under app/ outside the signed-in app, and the parts they draw. */
  const publicPages = [path.join(SRC, 'features/public'), path.join(SRC, 'features/auth'), path.join(SRC, 'features/access')]
    .flatMap(sources)
    .concat(sources(path.join(SRC, 'app')).filter((file) => !file.includes(`${path.sep}(app)${path.sep}`)));

  const pages = [path.join(SRC, 'features/learner'), path.join(SRC, 'features/network'), path.join(SRC, 'app/(app)/learn')]
    .flatMap(sources)
    .concat(publicPages)
    .filter((file) => !skipped.some((part) => file.includes(part)));

  it('gives every page title written as a Text the standard title type', () => {
    const older = pages.filter((file) => {
      const source = fs.readFileSync(file, 'utf8');
      return /<Text[^>]*\{\.\.\.PAGE_TITLE\}/.test(source) && !/usePageTitle\(\)|useTitleType\(\)/.test(source);
    });
    expect(older.map((file) => path.relative(SRC, file))).toEqual([]);
  });

  it("draws no page on the older grey-blue ground: every page's ground is the standard's", () => {
    const ground = /^\s*(bg|root|phoneRoot|deskBg|phoneBg|canvas|main|page|scroll|phoneScroll|phoneSafe|sky|safe|flex): \{[^}\n]*backgroundColor: Maple\.blue(Soft|Selected)/m;
    // The sign-in pages and the home page name their ground once and use it in several places.
    const named = /^(export )?const (AUTH_SKY|PAGE_SKY) = Maple\.blue(Soft|Selected)/m;
    const older = pages.filter((file) => {
      const source = fs.readFileSync(file, 'utf8');
      return ground.test(source) || named.test(source);
    });
    expect(older.map((file) => path.relative(SRC, file))).toEqual([]);
    const frame = fs.readFileSync(path.join(SRC, 'features/learner/frame/LightFrame.tsx'), 'utf8');
    expect(frame).toContain('line: Maple.border,');
    expect(frame).toContain('canvas: Maple.canvas,');
  });

  it('writes no heading on a public page in a type role larger than the title', () => {
    const larger = /TypeScale\.(displayTitle|displayStack|heroTitle|heroTitlePhone)\b/;
    const over = publicPages.filter((file) => larger.test(fs.readFileSync(file, 'utf8')));
    expect(over.map((file) => path.relative(SRC, file))).toEqual([]);
  });

  it("draws a teacher's name on their public page as the page's title", () => {
    const source = fs.readFileSync(path.join(SRC, 'features/public/teacher/TeacherHeader.tsx'), 'utf8');
    expect(source).toMatch(/<PageTitle style=\{styles\.name\}/);
  });

  it('reads no title size above the scaled frame it is drawn in', () => {
    const above = pages.filter((file) => {
      const source = fs.readFileSync(file, 'utf8');
      const starts = [...source.matchAll(/^(?:export\s+)?(?:default\s+)?function\s+\w+/gm)].map((m) => m.index ?? 0).concat(source.length);
      return starts.some((start, i) => {
        const body = source.slice(start, starts[i + 1] ?? source.length);
        return body.includes('usePageTitle()') && /<(LightFrame|RefScale|HomeCanvas|VisitFrame|CentresFrame)\b/.test(body);
      });
    });
    expect(above.map((file) => path.relative(SRC, file))).toEqual([]);
  });

  it('draws a card with 16 corners', () => {
    expect(Radii.card).toBe(16);
  });
});
