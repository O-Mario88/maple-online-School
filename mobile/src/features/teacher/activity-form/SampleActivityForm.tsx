import type { mock } from '@/mock';

import { ActivityFormPage } from './ActivityFormPage';
import type { FormTab } from './form-page';
import { useSampleForm } from './form-sample';

/** The activity form over its sample, for the design build. */
export function SampleActivityForm({ sample, startTab }: { sample: typeof mock.teacher.activityForm; startTab: FormTab }) {
  return <ActivityFormPage source={useSampleForm(sample)} startTab={startTab} />;
}
