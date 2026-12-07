import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { Button, ErrorText, Type } from '@/components/ui';
import { Maple, Space } from '@/constants/maple';
import { Panel } from '@/features/learner/home/DashboardKit';
import { kindLine, meetsLine, type CoPatronActivity } from '@/lib/school/cocurricular';
import { usePatronActivities } from '@/lib/school/cocurricular-queries';

import { ActivityKeepingSheet } from './ActivityKeepingSheet';

/**
 * Teach › Class spaces › Co-curricular (docs/curriculum-ncdc.md section 14, N8a): the activities the teacher is patron
 * of, as the school's leaders set them in Admin › Academics. Each opens to keep its members, attendance, term record
 * and, for community work and field visits, its roster. A teacher who is patron of nothing sees nothing.
 */
export function CoCurricularPanel() {
  const mine = usePatronActivities();
  const [open, setOpen] = useState<CoPatronActivity | null>(null);
  const list = mine.data ?? [];
  if (!mine.error && list.length === 0) return null;

  return (
    <Panel style={styles.panel}>
      <View style={styles.head}>
        <Icon name="flag" size={16} color={Maple.successText} />
        <View style={styles.flexOne}>
          <Type role="cardTitle">Co-curricular Activities</Type>
          <Type role="meta">The clubs, games, debates and other activities you are patron of. Keep who takes part, each meeting and the term’s record.</Type>
        </View>
      </View>
      {mine.error ? <ErrorText message={mine.error.message} /> : null}
      {list.map((a) => (
        <View key={a.id} style={styles.row}>
          <View style={styles.flexOne}>
            <Type role="label">{a.name}</Type>
            <Type role="meta">{`${kindLine(a)} · ${meetsLine(a)} · ${a.members_count} ${a.members_count === 1 ? 'member' : 'members'} · ${a.school_name}`}</Type>
          </View>
          <Button label="Open" compact onPress={() => setOpen(a)} />
        </View>
      ))}
      <ActivityKeepingSheet key={open?.id ?? 0} activity={open} onClose={() => setOpen(null)} />
    </Panel>
  );
}

const styles = StyleSheet.create({
  panel: { gap: Space.md },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: Space.sm },
  flexOne: { flex: 1, gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Space.md, paddingVertical: Space.sm, borderTopWidth: 1, borderTopColor: Maple.blueLine },
});
