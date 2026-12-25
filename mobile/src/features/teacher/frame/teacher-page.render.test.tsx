import fs from 'node:fs';
import path from 'node:path';

import { render, screen } from '@testing-library/react-native';
import { StyleSheet, Text } from 'react-native';

import { ShellContext } from '@/components/ui';
import { useTitleType } from '@/lib/page-scale';

import { TeacherPage, teacherPageFit } from './TeacherPage';

jest.mock('@/components/shell/PageScroll', () => {
  const { ScrollView } = jest.requireActual('react-native');
  return { PageScroll: ScrollView };
});

const TEACHER_DIR = path.resolve(__dirname, '..');
const SHELL_DIR = path.resolve(__dirname, '../../../components/shell');

function sources(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sources(full);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

function Title() {
  const type = useTitleType();
  return (
    <Text testID="title" style={type.title}>
      Resource Library
    </Text>
  );
}

describe('teacherPageFit', () => {
  it('fits the page to the room the shell gives it, less the 26 gutter each side', () => {
    const fit = teacherPageFit(1452, 1180);
    expect(fit.room).toBe(1400);
    expect(fit.scale).toBeCloseTo(1400 / 1180, 5);
  });

  it('shrinks the page on a narrow window and never divides by nothing', () => {
    expect(teacherPageFit(1024, 1180).scale).toBeCloseTo(972 / 1180, 5);
    expect(teacherPageFit(0, 1180)).toEqual({ room: 0, scale: 1 });
  });
});

describe('TeacherPage', () => {
  it("draws a page's title at Accounting's 32 on screen whatever scale the page is drawn at", async () => {
    await render(
      <ShellContext.Provider value={{ inShell: true, wide: true, contentWidth: 1452 }}>
        <TeacherPage refWidth={1180}>
          <Title />
        </TeacherPage>
      </ShellContext.Provider>,
    );
    const written = (StyleSheet.flatten(screen.getByTestId('title').props.style as never) as { fontSize: number }).fontSize;
    expect(written * (1400 / 1180)).toBeCloseTo(32, 5);
  });
});

describe('one header and one menu for every teacher page', () => {
  it('leaves the header and the main menu to the shell: no teacher page or layout draws the older ones', () => {
    const drawn = [...sources(TEACHER_DIR), ...sources(SHELL_DIR)].filter((file) => /TeacherTopBar|TeacherGrowSideNav/.test(fs.readFileSync(file, 'utf8')));
    expect(drawn.map((file) => path.basename(file))).toEqual([]);
  });
});

describe("the Accounting page's ground and title on the teacher's pages", () => {
  /** The live host console is a room of its own (a dark stage), not a page. */
  const pages = sources(TEACHER_DIR).filter((file) => !file.includes(`${path.sep}host${path.sep}`));

  it('draws no page on the older grey-blue ground', () => {
    const older = pages.filter((file) => /^\s*(bg|scroll|phoneRoot|root|page): \{[^}\n]*Maple\.blue(Soft|Selected)/m.test(fs.readFileSync(file, 'utf8')));
    expect(older.map((file) => path.basename(file))).toEqual([]);
  });

  it("takes each page's title from the standard: 32 on a laptop and 27 on a phone, where they were 28 and 20", () => {
    const titled = [
      'home/TeacherHomeViews.tsx',
      'assignments/TeacherAssignmentsHubScreen.tsx',
      'calendar/TeacherCalendarScreen.tsx',
      'class-spaces/TeacherClassSpacesScreen.tsx',
      'earnings/TeacherEarningsScreen.tsx',
      'learners/TeacherLearnersScreen.tsx',
      'storefront/TeacherStorefrontScreen.tsx',
    ];
    const older = titled.filter((file) => {
      const source = fs.readFileSync(path.join(TEACHER_DIR, file), 'utf8');
      return !/\[page\.title, \w+\.\w+\]/.test(source) || /role=\{wide \? 'pageTitle'|<Type role="sectionTitle">(Class Mastery Heatmap|Teacher Storefront)</.test(source);
    });
    expect(older).toEqual([]);
  });
});
