import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, ErrorText, Loading, useShell } from '@/components/ui';
import { CANVAS } from '@/features/portal/tokens';
import { API_URL } from '@/lib/api/client';
import { toast } from '@/lib/toast';

import {
  useAddStaffUser,
  useDeleteStaffUser,
  useSchoolSettings,
  useToggleRolePermission,
  useUpdateSchoolProfile,
  useUpdateStaffUser,
} from './settings-api';
import { adaptSchoolSettings, type SchoolSettingsLive } from './settings-data';
import { SettingsDesk, SettingsPhone } from './SettingsViews';

export function LiveSchoolSettings() {
  const { wide } = useShell();
  const query = useSchoolSettings();
  const addUser = useAddStaffUser();
  const updateUser = useUpdateStaffUser();
  const deleteUser = useDeleteStaffUser();
  const togglePerm = useToggleRolePermission();
  const updateProfile = useUpdateSchoolProfile();

  const viewData = useMemo(() => (query.data ? adaptSchoolSettings(query.data, API_URL) : null), [query.data]);

  if (query.isPending && !viewData) {
    return (
      <View style={styles.stateWrap}>
        <Loading label="Loading school settings" />
      </View>
    );
  }

  if (query.isError || !query.data || !viewData) {
    return (
      <View style={styles.stateWrap}>
        <ErrorText message={query.error?.message ?? 'Could not load school settings.'} />
        <Button label="Try again" onPress={() => void query.refetch()} />
      </View>
    );
  }

  const live: SchoolSettingsLive = {
    onAddUser: (input) => {
      addUser.mutate(input, {
        onSuccess: () => toast(`Invited ${input.name} as ${input.role}.`),
        onError: (e) => toast(e.message),
      });
    },
    onUpdateUser: (id, patch) => {
      updateUser.mutate(
        { id, patch },
        {
          onSuccess: () => toast('Staff account updated and logged.'),
          onError: (e) => toast(e.message),
        },
      );
    },
    onDeleteUser: (id) => {
      deleteUser.mutate(id, {
        onSuccess: () => toast('Staff member removed.'),
        onError: (e) => toast(e.message),
      });
    },
    onTogglePermission: (input) => {
      togglePerm.mutate(input, {
        onSuccess: () => toast(`${input.role}: "${input.label}" ${input.allowed ? 'allowed' : 'removed'}. Logged in audit trail.`),
        onError: (e) => toast(e.message),
      });
    },
    onUpdateProfile: (patch) => {
      updateProfile.mutate(patch, {
        onSuccess: () => toast('School settings saved and logged.'),
        onError: (e) => toast(e.message),
      });
    },
  };

  return wide ? <SettingsDesk a={viewData} live={live} /> : <SettingsPhone a={viewData} live={live} />;
}

const styles = StyleSheet.create({
  stateWrap: { flex: 1, backgroundColor: CANVAS, padding: 32, alignItems: 'center', justifyContent: 'center', gap: 14 },
});
