/** Setting a past paper in a real build, on the activity form: a new one, one being changed, or a copy of another. */
import { router } from 'expo-router';

import { Button, EmptyState, Loading, Screen } from '@/components/ui';
import { useAssignment } from '@/lib/learning/queries';

import { ActivityFormPage } from './ActivityFormPage';
import { useFormClasses } from './form-api';
import type { FormTab } from './form-page';
import { NoClassYet } from './NoClassYet';
import { type PaperFormOptions, usePaperForm } from './usePaperForm';

function Form({ startTab, ...options }: PaperFormOptions & { readonly startTab: FormTab }) {
  return <ActivityFormPage source={usePaperForm(options)} startTab={startTab === 'review' ? 'review' : 'details'} />;
}

interface Props {
  readonly editing: number | null;
  /** The set work a new one starts from. */
  readonly copying: number | null;
  readonly forClass: number | null;
  readonly startTab: FormTab;
}

export function LivePaperForm({ editing, copying, forClass, startTab }: Props) {
  const classes = useFormClasses();
  const from = editing ?? copying;
  const work = useAssignment(from ?? 0);
  if (classes.data?.length === 0 && from === null) return <NoClassYet />;
  const failed = classes.error ?? (from === null ? null : work.error);
  if (failed && !(classes.data && (from === null || work.data))) {
    return (
      <Screen back title="Create activity">
        <EmptyState icon="alert" title="The activity form could not be loaded" body={failed.message} action={<Button label="Try again" variant="secondary" compact onPress={() => void Promise.all([classes.refetch(), ...(from === null ? [] : [work.refetch()])])} />} />
      </Screen>
    );
  }
  if (!classes.data || (from !== null && !work.data)) return <Loading label="Loading the activity form" />;
  return (
    <Form
      classes={classes.data}
      editing={editing === null ? null : (work.data ?? null)}
      copyOf={editing === null && copying !== null ? (work.data ?? null) : null}
      forClass={forClass}
      startTab={startTab}
      onStored={(id) => router.setParams({ assignment: String(id), copy: undefined })}
      onOtherForm={(href) => router.push(href as Parameters<typeof router.push>[0])}
    />
  );
}
