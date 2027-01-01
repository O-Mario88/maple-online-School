import fs from 'fs';
import path from 'path';

const SRC = path.resolve(__dirname, '../..');
const read = (file: string) => fs.readFileSync(path.join(SRC, file), 'utf8');

/**
 * Each page's visible title is its one level-1 heading, so a screen reader can name the page and go to its top. These
 * titles were drawn without it, or as one more section heading (web retest, 1 January 2027).
 */
const TITLES: readonly (readonly [page: string, file: string, title: RegExp])[] = [
  ['a parent’s Academics on a phone', 'features/parent/academics/AcademicsViews.tsx', /styles\.phoneTitle\} \{\.\.\.PAGE_TITLE\}/],
  ['a parent’s Settings on a phone', 'features/parent/settings/SettingsViews.tsx', /styles\.phoneTitle\} \{\.\.\.PAGE_TITLE\}/],
  ['a parent’s Messages on a phone', 'features/parent/messages/MessagesViews.tsx', /styles\.phoneTitle\} \{\.\.\.PAGE_TITLE\}/],
  ['the school’s Accounting on a phone', 'features/school/admin/AccountingViews.tsx', /styles\.phoneTitle\} \{\.\.\.PAGE_TITLE\}/],
  ['the QR Scanner', 'features/school/admin/Scanner.tsx', /styles\.screenTitle\} \{\.\.\.PAGE_TITLE\}/],
  ['Claim your child on a desktop', 'app/claim-child.tsx', /styles\.hero\} accessibilityRole="header" aria-level=\{1\}/],
  ['a Career Compass page on a desktop', 'features/learner/careers/CompassCards.tsx', /h\.titleP\]\} accessibilityRole="header" aria-level=\{phone \? 2 : 1\}/],
  ['Explore Careers on a desktop', 'features/learner/careers/CompassExplorer.tsx', /s\.heroTitle, titleType\]\} \{\.\.\.PAGE_TITLE\}/],
  ['Earnings & Payouts', 'features/teacher/earnings/TeacherEarningsScreen.tsx', /styles\.heroTitleLine\} \{\.\.\.PAGE_TITLE\}/],
  ['a teacher’s course on a phone', 'features/teacher/course/CourseTop.tsx', /styles\.titleP\} \{\.\.\.PAGE_TITLE\}/],
  ['the host console on a desktop', 'features/teacher/host/HostViews.tsx', /d\.courseTitle\} \{\.\.\.PAGE_TITLE\}/],
  ['the host console on a phone', 'features/teacher/host/HostViews.tsx', /p\.title\} numberOfLines=\{1\} \{\.\.\.PAGE_TITLE\}/],
  ['Study Squads of a learner in none', 'features/learner/squad/SquadDiscover.tsx', /styles\.title\} accessibilityRole="header" aria-level=\{s \? 2 : 1\}/],
];

describe('a page’s visible title is its level-1 heading', () => {
  it.each(TITLES)('%s', (_page, file, title) => {
    expect(read(file)).toMatch(title);
  });
});
