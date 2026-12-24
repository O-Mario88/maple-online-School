/** The activity form's calls to the Go API: the teacher's classes, one class's choices, saving, and keeping a template. */
import { type QueryClient, useQuery } from '@tanstack/react-query';

import type { StaffActivity } from '@/features/teacher/activities/activity-form';
import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';

import type { ApiChoices, ApiClass, FormInput } from './form-live';

const KEY = ['teacher', 'activity-form'] as const;
/** The cache the teacher's other activity pages read (activities/activities-api.ts). */
const ACTIVITIES = ['teacher', 'activities'] as const;

function fail(error: components['schemas']['Error'] | undefined, fallback: string): never {
  throw new Error(error?.detail ?? fallback);
}

export function useFormClasses() {
  return useQuery({
    queryKey: [...KEY, 'classes'],
    queryFn: async (): Promise<ApiClass[]> => {
      const { data, error } = await api.GET('/api/v1/activities/form/classes/');
      if (error || !data) fail(error, 'Could not load your classes.');
      return data.results;
    },
  });
}

export function useFormChoices(classId: number | null) {
  return useQuery({
    queryKey: [...KEY, 'choices', classId],
    enabled: classId !== null,
    queryFn: async (): Promise<ApiChoices> => {
      const { data, error } = await api.GET('/api/v1/activities/form/classes/{id}/', { params: { path: { id: classId ?? 0 } } });
      if (error || !data) fail(error, 'Could not load the class’s curriculum.');
      return data;
    },
  });
}

/** Write a new activity, or rewrite the one with this id. */
export async function saveActivity(client: QueryClient, id: number | null, body: FormInput): Promise<StaffActivity> {
  const { data, error } = id === null ? await api.POST('/api/v1/activities/', { body }) : await api.PUT('/api/v1/activities/{id}/', { params: { path: { id } }, body });
  if (error || !data) fail(error, 'Could not save the activity.');
  client.setQueryData([...ACTIVITIES, 'one', data.id], data);
  await client.invalidateQueries({ queryKey: [...ACTIVITIES, 'list'] });
  return data;
}

export async function saveTemplate(body: components['schemas']['ActivityTemplateInput']): Promise<void> {
  const { error } = await api.POST('/api/v1/activities/templates/', { body });
  if (error) fail(error, 'Could not save the template.');
}
