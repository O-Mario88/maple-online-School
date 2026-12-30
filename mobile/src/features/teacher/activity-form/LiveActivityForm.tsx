/** The activity form in a real build: the teacher's classes and the activity from the Go API in Edwin's design. */
import { router } from 'expo-router';

import { Button, EmptyState, Loading, Screen } from '@/components/ui';
import { useStaffActivity } from '@/features/teacher/activities/activities-api';
import { ActivityBuilder } from '@/features/teacher/activities/ActivityBuilder';
import { useMe } from '@/lib/auth/auth-context';

import { ActivityFormPage } from './ActivityFormPage';
import { useFormClasses } from './form-api';
import { draftOf } from './form-live';
import type { FormTab } from './form-page';
import { type LiveFormOptions, useLiveForm } from './useLiveForm';

function Form({ startTab, ...options }: LiveFormOptions & { readonly startTab: FormTab }) {
  return <ActivityFormPage source={useLiveForm(options)} startTab={startTab} />;
}

export function LiveActivityForm({ editing, startTab }: { readonly editing: number | null; readonly startTab: FormTab }) {
  const classes = useFormClasses();
  const activity = useStaffActivity(editing);
  const me = useMe();
  // This form writes for a class of the teacher's own. Maple's admins write for a level.
  if (me.data?.role === 'admin') return <ActivityBuilder editing={editing} kind="integration" />;
  if (classes.data?.length === 0 && editing === null) {
    return (
      <Screen back title="Create activity">
        <EmptyState
          icon="school"
          title="You have no class with a subject yet"
          body="An activity is set for one of your classes, in its subject. Your school gives each class its subject and its teacher in Academic Structure: ask your head teacher or academic office to add yours."
          action={<Button label="See my classes" variant="secondary" compact onPress={() => router.push('/teach/class-spaces')} />}
        />
      </Screen>
    );
  }
  const failed = classes.error ?? activity.error;
  if (failed && !(classes.data && (editing === null || activity.data))) {
    return (
      <Screen back title="Create activity">
        <EmptyState icon="alert" title="The activity form could not be loaded" body={failed.message} action={<Button label="Try again" variant="secondary" compact onPress={() => void Promise.all([classes.refetch(), ...(editing === null ? [] : [activity.refetch()])])} />} />
      </Screen>
    );
  }
  if (!classes.data || (editing !== null && !activity.data)) return <Loading label="Loading the activity form" />;
  // An activity written on the earlier form has no draft this one can read, and opens where it was written.
  if (activity.data && !draftOf(activity.data.form, classes.data, null)) return <ActivityBuilder editing={editing} kind={activity.data.kind} />;
  return (
    <Form
      classes={classes.data}
      editing={activity.data ?? null}
      startTab={startTab}
      onStored={(id) => router.setParams({ activity: String(id) })}
      onOtherForm={(href) => router.push(href as Parameters<typeof router.push>[0])}
    />
  );
}
