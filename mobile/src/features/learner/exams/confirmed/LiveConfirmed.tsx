/**
 * Registration Confirmed in the real app: the approved design (ConfirmedViews) on the learner's own application, its
 * centre and papers from the Go API, the school as the School Network lists it, and the confirmation PDF.
 */
import { useMutation, useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useMemo } from 'react';
import { Linking } from 'react-native';

import { useShell } from '@/components/ui';
import { API_URL, api } from '@/lib/api/client';
import { apiLink } from '@/lib/api/api-url';
import type { components } from '@/lib/api/schema';
import { saveFile } from '@/lib/files/save-file';
import { useNetworkSchools } from '@/lib/network/queries';
import { todayISO } from '@/lib/today';

import { applicationKey, useApplication, useApplicationCentre, Waiting } from '../apply/applicationData';
import { useThumbs } from '../apply/documentFiles';
import { adaptDocumentsStep } from '../apply/documentsStep';
import { adaptConfirmed, type ConfirmedInput, type InvitingSchool } from './confirmed';
import { ConfirmedDesk, type ConfirmedLive, ConfirmedPhone } from './ConfirmedViews';

type ApiApplication = components['schemas']['ExamApplication'];
type Failure = { detail?: string } | undefined;
const PDF = 'application/pdf';
const PHOTO = 'photo';

function usePapers(app: number) {
  return useQuery({
    queryKey: [...applicationKey(app), 'timetable'],
    queryFn: async (): Promise<ConfirmedInput['papers']> => {
      const { data, error } = await api.GET('/api/v1/national-exams/applications/{app}/timetable/', { params: { path: { app } } });
      if (error || !data) throw new Error((error as Failure)?.detail ?? 'Could not load the exam timetable.');
      return data.papers;
    },
  });
}

/** The centre's school as the School Network lists it: nothing while it loads, or when it isn't listed. */
function useInvitingSchool(id: number): InvitingSchool | null {
  const schools = useNetworkSchools();
  return useMemo(() => {
    const school = schools.data?.find((x) => x.id === id);
    if (!school) return null;
    return { slug: school.slug, name: school.name, levels: school.levels, facilities: school.facilities, deadline: school.admissions.deadline, photo: school.photo ? { uri: apiLink(school.photo, API_URL) } : null };
  }, [schools.data, id]);
}

async function download(app: number, reference: string): Promise<void> {
  const { data, error } = (await api.GET('/api/v1/national-exams/applications/{app}/confirmation/', { params: { path: { app } }, parseAs: 'arrayBuffer' })) as { data?: ArrayBuffer; error?: Failure };
  if (!data) throw new Error(error?.detail ?? 'Could not prepare your confirmation. Please try again.');
  const problem = await saveFile(`${reference}-confirmation.pdf`, data, PDF);
  if (problem) throw new Error(problem);
}

function Loaded({ application, centre, papers }: { application: ApiApplication } & Pick<ConfirmedInput, 'centre' | 'papers'>) {
  const { wide } = useShell();
  const { id, reference } = application;
  const school = useInvitingSchool(application.school);
  const page = useMemo(() => adaptConfirmed({ application, centre, papers, school, today: todayISO() }), [application, centre, papers, school]);
  const files = useMemo(() => adaptDocumentsStep(application).rows.filter((r) => r.key === PHOTO), [application]);
  const thumbs = useThumbs(id, files);
  const save = useMutation({ mutationFn: () => download(id, reference) });
  const at = page.map.find((v) => v.lat != null && v.lng != null);
  const live: ConfirmedLive = {
    downloading: save.isPending,
    error: save.error?.message,
    onHome: () => router.push('/'),
    onDownload: () => save.mutate(),
    onDirections: at ? () => void Linking.openURL(`https://www.google.com/maps/dir/?api=1&destination=${at.lat},${at.lng}`) : undefined,
    onApply: () => router.push({ pathname: '/learn/apply', params: { school: String(application.school) } }),
    onSchool: () => page.invitation && router.push({ pathname: '/learn/exams/schools/[slug]', params: { slug: page.invitation.slug } }),
  };
  const Page = wide ? ConfirmedDesk : ConfirmedPhone;
  return <Page page={page} photo={files[0]?.file ? thumbs[files[0].file.id] : undefined} live={live} />;
}

export function LiveConfirmed({ id }: { id: number }) {
  const application = useApplication(id);
  const centre = useApplicationCentre(id);
  const papers = usePapers(id);
  if (!application.data || !centre.data || !papers.data) return <Waiting error={(application.error ?? centre.error ?? papers.error)?.message} />;
  if (!application.data.official) return <Waiting error="The examination board’s registration isn’t confirmed for this application yet." />;
  return <Loaded application={application.data} centre={centre.data} papers={papers.data} />;
}
