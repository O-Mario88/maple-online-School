import { type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { CmdHead, CommandDesk, type NavGroup } from '@/features/command/kit/CommandFrame';
import { SelectBox, useAdminMe, useChoice } from '@/features/school/kit/AdminKit';
import type { IconName } from '@/lib/icons';
import type { MockData } from '@/mock';

type Admin = MockData['schoolAdmin'];

/** The school accounting sidebar from the Chart of Accounts and Journal Entries references. */
export const BOOKS_NAV: readonly NavGroup[] = [
  { label: 'Dashboard', icon: 'home', href: '/' },
  { label: 'Students', icon: 'people', href: '/admin/rosters' },
  { label: 'Teachers', icon: 'person', href: '/admin/rosters' },
  { label: 'Admissions', icon: 'clipboard', href: '/admin/admissions' },
  { label: 'Classes', icon: 'book', href: '/admin/timetable' },
  { label: 'Academics', icon: 'cap', href: '/admin/academics' },
  { label: 'Timetable', icon: 'calendar', href: '/admin/timetable' },
  { label: 'Attendance', icon: 'qr', href: '/admin/attendance' },
  { label: 'QR Scanner', icon: 'scan', href: '/admin/scan' },
  { label: 'Report Cards', icon: 'clipboard', href: '/admin/report-cards' },
  { label: 'Library', icon: 'library', href: '/admin/library' },
  { label: 'Fees & Finance', icon: 'wallet', href: '/admin/finance/fees' },
  { label: 'Student Ledger', icon: 'doc', href: '/admin/finance/ledger' },
  {
    label: 'Accounting',
    icon: 'chart',
    children: [
      { label: 'Overview', href: '/admin/finance/accounting' },
      { label: 'Chart of Accounts', href: '/admin/finance/chart-of-accounts' },
      { label: 'Journal Entries', href: '/admin/finance/journal-entries' },
      { label: 'Accounts Payable', href: '/admin/finance/accounting?tab=Accounts%20Payable' },
      { label: 'Accounts Receivable', href: '/admin/finance/ledger' },
      { label: 'Bank Reconciliation', href: '/admin/finance/accounting?tab=Bank%20Reconciliation' },
      { label: 'Financial Reports', href: '/admin/finance/accounting?tab=Financial%20Reports' },
    ],
  },
  { label: 'Expenses', icon: 'receipt', href: '/admin/finance/journal-entries' },
  { label: 'Vendors', icon: 'building', href: '/admin/finance/accounting?tab=Accounts%20Payable' },
  { label: 'Payroll', icon: 'people', href: '/admin/finance/accounting?tab=Accounts%20Payable' },
  { label: 'Reports', icon: 'doc', href: '/admin/report-cards' },
  { label: 'School Growth', icon: 'pulse', href: '/admin/growth' },
  { label: 'School Network', icon: 'globe', href: '/network/school' },
  { label: 'Communication', icon: 'chat', href: '/messages' },
  { label: 'School Profile', icon: 'building', href: '/admin/school-profile' },
  { label: 'Settings', icon: 'settings', href: '/admin/settings' },
  { label: 'Subscription & Billing', icon: 'receipt', href: '/admin/subscription' },
  { label: 'Onboarding', icon: 'scan', href: '/admin/onboarding' },
];

/** A school accounting desktop page on the dark sidebar. */
export function BooksDesk({ a, sub, search, children }: { a: Admin; sub: string; search: string; children: ReactNode }) {
  const shown = useAdminMe(a.me);
  const me = {
    name: shown.name,
    role: shown.role,
    notifications: shown.notifications,
    avatar: typeof shown.avatar === 'number' ? shown.avatar : undefined,
  };
  return (
    <CommandDesk me={me} search={search} active="Accounting" sub={sub} nav={BOOKS_NAV} home="/">
      {children}
    </CommandDesk>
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
