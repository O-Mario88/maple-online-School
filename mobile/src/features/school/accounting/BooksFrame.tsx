import { type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import type { NavGroup } from '@/features/command/kit/CommandFrame';
import { SchoolDesk } from '@/features/portal/PortalFrame';
import { ADMIN_NAV, PageHead, SelectBox, useAdminMe, useChoice } from '@/features/school/kit/AdminKit';
import { toSchoolNavGroups } from '@/features/school/navigation/school-navigation';
import type { MockData } from '@/mock';

type Admin = MockData['schoolAdmin'];

/** The school menu grouped as the accounting pages' search reads it, from the one school navigation registry. */
export const BOOKS_NAV: readonly NavGroup[] = toSchoolNavGroups();

/** What the frame and its pickers need: the person signed in, and the years, terms and campuses to pick from. */
export type BooksFrameData = { me: BooksMe; books: { years: readonly string[]; terms: readonly string[]; campuses: readonly string[] } };

/** The person signed in; a live page has no picture of them. */
export type BooksMe = Omit<Admin['me'], 'avatar'> & { avatar?: number };

/** A live page's pickers: the Academic Year and Term choose the books shown. */
export interface BooksPeriod {
  year: string;
  years: readonly string[];
  setYear: (year: string) => void;
  term: string;
  terms: readonly string[];
  setTerm: (term: string) => void;
  /** The phone's one picker: every term with its year, "Term 3, 2026". */
  anyTerm: { value: string; options: readonly string[]; set: (term: string) => void };
}

/** A school accounting desktop page in the school's own light frame, with Accounting open and this page chosen. */
export function BooksDesk({ a, sub, search, children }: { a: BooksFrameData; sub: string; search: string; children: ReactNode }) {
  const shown = useAdminMe(a.me);
  return (
    <SchoolDesk search={search} me={shown} nav={ADMIN_NAV} active="Accounting" sub={sub}>
      {children}
    </SchoolDesk>
  );
}

/**
 * The page head: the Accounting page's title and line (the design standard), with the year, term and campus
 * pickers and the page's buttons on the right.
 */
export function BooksHead({ a, title, subtitle, actions, period }: { a: BooksFrameData; title: string; subtitle: string; actions: ReactNode; period?: BooksPeriod }) {
  const b = a.books;
  const [sampleYear, setSampleYear, sampleYears] = useChoice(b.years);
  const [sampleTerm, setSampleTerm, sampleTerms] = useChoice(b.terms.map((t) => t.replace(', 2026', '')));
  const [campus, setCampus, campuses] = useChoice(b.campuses);
  const [year, setYear, years] = period ? [period.year, period.setYear, period.years] : [sampleYear, setSampleYear, sampleYears];
  const [term, setTerm, terms] = period ? [period.term, period.setTerm, period.terms] : [sampleTerm, setSampleTerm, sampleTerms];
  return (
    <PageHead
      title={title}
      subtitle={subtitle}
      right={
        <View style={styles.right}>
          <View style={styles.row}>
            <SelectBox label="Academic Year" value={year} options={years} onChange={setYear} width={170} />
            <SelectBox label="Term" value={term} options={terms} onChange={setTerm} width={130} />
            <SelectBox label="Campus" value={campus} options={campuses} onChange={setCampus} width={150} />
          </View>
          <View style={[styles.row, styles.end]}>{actions}</View>
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({
  right: { gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  end: { justifyContent: 'flex-end' },
});
