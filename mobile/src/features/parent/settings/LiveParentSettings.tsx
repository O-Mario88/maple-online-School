import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, ErrorText, Loading, useShell } from '@/components/ui';
import { CANVAS } from '@/features/portal/tokens';
import { API_URL } from '@/lib/api/client';
import { toast } from '@/lib/toast';

import {
  useAddGuardian,
  useDeleteGuardian,
  useParentSettings,
  useSaveParentPreferences,
  useUpdateGuardian,
  useUpdateParentAccount,
} from './settings-api';
import { adaptParentSettings, type ParentSettingsLive } from './settings-data';
import { SettingsDesk, SettingsPhone } from './SettingsViews';

export function LiveParentSettings() {
  const { wide } = useShell();
  const query = useParentSettings();
  const savePrefs = useSaveParentPreferences();
  const updateAccount = useUpdateParentAccount();
  const addGuardian = useAddGuardian();
  const updateGuardian = useUpdateGuardian();
  const deleteGuardian = useDeleteGuardian();

  const viewData = useMemo(() => (query.data ? adaptParentSettings(query.data, API_URL) : null), [query.data]);

  if (query.isPending && !viewData) {
    return (
      <View style={styles.stateWrap}>
        <Loading label="Loading family settings" />
      </View>
    );
  }

  if (query.isError || !query.data || !viewData) {
    return (
      <View style={styles.stateWrap}>
        <ErrorText message={query.error?.message ?? 'Could not load family settings.'} />
        <Button label="Try again" onPress={() => void query.refetch()} />
      </View>
    );
  }

  const live: ParentSettingsLive = {
    preferences: query.data.preferences,
    savingPrefs: savePrefs.isPending,
    onSavePreferences: (next) => {
      savePrefs.mutate(next, {
        onError: (e) => toast(e.message),
      });
    },
    onAddGuardian: (input) => {
      addGuardian.mutate(input, {
        onSuccess: (g) => toast(`Added ${g.name} as a trusted guardian.`),
        onError: (e) => toast(e.message),
      });
    },
    onUpdateGuardian: (id, patch) => {
      updateGuardian.mutate(
        { id, patch },
        {
          onSuccess: (g) => toast(`Updated ${g.name}'s access to ${g.access}.`),
          onError: (e) => toast(e.message),
        },
      );
    },
    onDeleteGuardian: (id) => {
      deleteGuardian.mutate(id, {
        onSuccess: () => toast('Removed guardian access.'),
        onError: (e) => toast(e.message),
      });
    },
    onUpdateAccount: (patch) => {
      updateAccount.mutate(patch, {
        onSuccess: () => toast('Account details updated.'),
        onError: (e) => toast(e.message),
      });
    },
  };

  return wide ? <SettingsDesk p={viewData} live={live} /> : <SettingsPhone p={viewData} live={live} />;
}

const styles = StyleSheet.create({
  stateWrap: { flex: 1, backgroundColor: CANVAS, padding: 32, alignItems: 'center', justifyContent: 'center', gap: 14 },
});
