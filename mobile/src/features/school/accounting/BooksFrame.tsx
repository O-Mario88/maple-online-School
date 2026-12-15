import { type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { CmdHead, type NavGroup } from '@/features/command/kit/CommandFrame';
import { SchoolDesk } from '@/features/portal/PortalFrame';
import { ADMIN_NAV, SelectBox, useAdminMe, useChoice } from '@/features/school/kit/AdminKit';
import { toSchoolNavGroups } from '@/features/school/navigation/school-navigation';
import type { IconName } from '@/lib/icons';
import type { MockData } from '@/mock';

type Admin = MockData['schoolAdmin'];

/** Authoritative grouped Institution Admin navigation projection (shared across Accounting & School Admin). */
export const BOOKS_NAV: readonly NavGroup[] = toSchoolNavGroups();

/** A school accounting desktop page using the unified light Institution Admin sidebar (never dark Platform Command). */
export function BooksDesk({ a, sub, search, children }: { a: Admin; sub: string; search: string; children: ReactNode }) {
  const shown = useAdminMe(a.me);
  return (
    <SchoolDesk search={search} me={shown} nav={ADMIN_NAV} active="Accounting" sub={sub}>
      {children}
    </SchoolDesk>
  );
}

/** The page head: icon, "Accounting & Finance › Page", the year, term and campus pickers and the page's buttons. */
export function BooksHead({ a, icon, title, subtitle, actions }: { a: Admin; icon: IconName; title: string; subtitle: string; actions: ReactNode }) {
  const b = a.books;
  const [year, setYear, years] = useChoice(b.years);
  const [term, setTerm, terms] = useChoice(b.terms.map((t) => t.replace(', 2026', '')));
  const [campus, setCampus, campuses] = useChoice(b.campuses);
  return (
    <CmdHead
      icon={icon}
      root="Accounting & Finance"
      section={title}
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
