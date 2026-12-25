/**
 * The visit in person in the real app: the approved designs (VisitViews, PassViews) on the learner's own application,
 * its centre and the centre's times from the Go API, booking or moving the visit and saving its pass.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useMemo } from 'react';
import { Linking, Platform } from 'react-native';

import { useShell } from '@/components/ui';
import { api } from '@/lib/api/client';
import { localUri } from '@/lib/files/local-file';
import { saveFile } from '@/lib/files/save-file';
import { toast } from '@/lib/toast';

import { applicationKey, useApplication, useApplicationCentre, Waiting } from '../apply/applicationData';
import { type PassLive, PassDesk, PassPhone } from './PassViews';
import { adaptPass, adaptVisit, type VisitInput } from './visit';
import { openPass, openVisit } from './visitLinks';
import { type VisitLive, VisitDesk, VisitPhone } from './VisitViews';

type Failure = { detail?: string } | undefined;
const PDF = 'application/pdf';
const why = (error: unknown, otherwise: string) => (error as Failure)?.detail ?? otherwise;

function useVisitTimes(app: number) {
  return useQuery({
    queryKey: [...applicationKey(app), 'appointments'],
    queryFn: async (): Promise<VisitInput['slots']> => {
      const { data, error } = await api.GET('/api/v1/national-exams/applications/{app}/appointments/', { params: { path: { app } } });
      if (error || !data) throw new Error(why(error, 'Could not load the visit times.'));
      return data.slots;
    },
  });
}

function useBook(app: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (slot: number) => {
      const { error } = await api.POST('/api/v1/national-exams/applications/{app}/appointments/', { params: { path: { app } }, body: { slot } });
      if (error) throw new Error(why(error, 'Could not book your visit.'));
    },
    // A refused time may have just filled, so the times are read again either way.
    onSettled: () => qc.invalidateQueries({ queryKey: ['national-exams'] }),
  });
}

const openApplication = (app: number) => router.push({ pathname: '/learn/applications', params: { application: String(app) } });

function LoadedVisit({ input }: { input: VisitInput }) {
  const { wide } = useShell();
  const { id } = input.application;
  const book = useBook(id);
  const page = useMemo(() => adaptVisit(input), [input]);
  const live: VisitLive = {
    confirming: book.isPending,
    error: book.error?.message,
    onCancel: () => openApplication(id),
    onConfirm: (slot) =>
      book.mutate(slot, {
        onSuccess: () => {
          toast('Your visit is booked.');
          // In place of the times, so going back doesn't offer to book again.
          openPass(id, true);
        },
      }),
  };
  const Page = wide ? VisitDesk : VisitPhone;
  return <Page page={page} live={live} />;
}

export function LiveVisit({ id }: { id: number }) {
  const application = useApplication(id);
  const centre = useApplicationCentre(id);
  const times = useVisitTimes(id);
  if (!application.data || !centre.data || !times.data) return <Waiting error={(application.error ?? centre.error ?? times.error)?.message} />;
  return <LoadedVisit input={{ application: application.data, centre: centre.data, slots: times.data }} />;
}

/** The pass as the PDF the API prints: saved, or opened to print where the browser lets it. */
async function getPass(app: number, reference: string, print: boolean): Promise<void> {
  const { data, error } = (await api.GET('/api/v1/national-exams/applications/{app}/appointment-pass/', { params: { path: { app } }, parseAs: 'arrayBuffer' })) as { data?: ArrayBuffer; error?: Failure };
  if (!data) throw new Error(why(error, 'Could not prepare your pass. Please try again.'));
  const name = `${reference}-appointment-pass.pdf`;
  if (print && Platform.OS === 'web' && window.open(await localUri(data, PDF, name), '_blank')) return;
  const problem = await saveFile(name, data, PDF);
  if (problem) throw new Error(problem);
}

function LoadedPass({ input }: { input: VisitInput }) {
  const { wide } = useShell();
  const { id, reference } = input.application;
  const page = useMemo(() => adaptPass(input), [input]);
  const save = useMutation({ mutationFn: (print: boolean) => getPass(id, reference, print) });
  const at = page.map.find((v) => v.lat != null && v.lng != null);
  const live: PassLive = {
    downloading: save.isPending,
    error: save.error?.message,
    onPrint: () => save.mutate(true),
    onDownload: () => save.mutate(false),
    onReschedule: () => openVisit(id),
    onMap: at ? () => void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${at.lat},${at.lng}`) : undefined,
  };
  const Page = wide ? PassDesk : PassPhone;
  return <Page page={page} live={live} />;
}

export function LivePass({ id }: { id: number }) {
  const application = useApplication(id);
  const centre = useApplicationCentre(id);
  if (!application.data || !centre.data) return <Waiting error={(application.error ?? centre.error)?.message} />;
  if (application.data.status !== 'appointment_scheduled' || !application.data.appointment) return <Waiting error="No visit is booked for this application." />;
  return <LoadedPass input={{ application: application.data, centre: centre.data, slots: [] }} />;
}
