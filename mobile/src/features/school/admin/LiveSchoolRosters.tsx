import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, ErrorText, Loading, useShell } from '@/components/ui';
import { CANVAS } from '@/features/portal/tokens';
import { API_URL } from '@/lib/api/client';
import { toast } from '@/lib/toast';

import {
  useAddRosterRow,
  useDispatchRosterCodes,
  useImportRosterRows,
  useRemoveRosterRows,
  useSchoolRosters,
  useUpdateRosterRow,
} from './rosters-api';
import { adaptSchoolRosters, type SchoolRosterLive } from './rosters-data';
import { RosterDesk, RosterPhone } from './RosterViews';

export function LiveSchoolRosters() {
  const { wide } = useShell();
  const query = useSchoolRosters();
  const addRow = useAddRosterRow();
  const updateRow = useUpdateRosterRow();
  const removeRows = useRemoveRosterRows();
  const importRows = useImportRosterRows();
  const dispatchCodes = useDispatchRosterCodes();

  const viewData = useMemo(() => (query.data ? adaptSchoolRosters(query.data, API_URL) : null), [query.data]);

  if (query.isPending && !viewData) {
    return (
      <View style={styles.stateWrap}>
        <Loading label="Loading school rosters" />
      </View>
    );
  }

  if (query.isError || !query.data || !viewData) {
    return (
      <View style={styles.stateWrap}>
        <ErrorText message={query.error?.message ?? 'Could not load school rosters.'} />
        <Button label="Try again" onPress={() => void query.refetch()} />
      </View>
    );
  }

  const live: SchoolRosterLive = {
    onAddRow: (input) => {
      addRow.mutate(input, {
        onSuccess: () => toast(`Added ${input.first} ${input.last} to staging roster.`),
        onError: (e) => toast(e.message),
      });
    },
    onFixRow: (id, patch) => {
      updateRow.mutate(
        { id, patch },
        {
          onError: (e) => toast(e.message),
        },
      );
    },
    onRemoveRows: (ids) => {
      removeRows.mutate(ids, {
        onSuccess: (r) => toast(`Removed ${r.removed} rows from staging.`),
        onError: (e) => toast(e.message),
      });
    },
    onImportRows: (audience, ids) => {
      importRows.mutate(
        { audience, ids },
        {
          onSuccess: (r) => toast(`Imported ${r.imported} ${audience.toLowerCase()} into your school.`),
          onError: (e) => toast(e.message),
        },
      );
    },
    onDispatchCodes: (channel, count) => {
      dispatchCodes.mutate(
        { channel, count },
        {
          onSuccess: (r) => toast(r.channel === 'qr' ? `Prepared Parent Claim QR codes for ${r.count} families.` : `Sent Parent Claim SMS codes to ${r.count} families.`),
          onError: (e) => toast(e.message),
        },
      );
    },
  };

  return wide ? <RosterDesk a={viewData} live={live} /> : <RosterPhone a={viewData} live={live} />;
}

const styles = StyleSheet.create({
  stateWrap: { flex: 1, backgroundColor: CANVAS, padding: 32, alignItems: 'center', justifyContent: 'center', gap: 14 },
});
