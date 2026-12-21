/**
 * A school's profile in the real app: the approved design (ProfileViews) on the school's prospectus from the Go API.
 * Registering starts the learner's one application for the open sitting through this school; saving puts it on their
 * shortlist; applying for admission opens the school's own form.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';

import { useShell } from '@/components/ui';
import { api, API_URL } from '@/lib/api/client';
import { useSetSaved } from '@/lib/network/queries';
import { toast } from '@/lib/toast';

import { openStep, Waiting } from '../apply/applicationData';
import { openPath } from '../apply/documentFiles';
import { adaptCentres, applyProblem } from '../centres/centres';
import { type Sitting, useCentres, useSitting, useStart, why } from '../centres/LiveCentres';
import { adaptProfile, type ProfileInput, type ProfilePage } from './profile';
import { ProfileDesk, type ProfileLive, ProfilePhone } from './ProfileViews';

const keyOf = (slug: string) => ['network', 'prospectus', slug] as const;

function useProfile(slug: string) {
  return useQuery({
    queryKey: keyOf(slug),
    queryFn: async (): Promise<ProfileInput> => {
      const { data, error } = await api.GET('/api/v1/network/prospectus/{slug}/', { params: { path: { slug } } });
      if (error || !data) throw new Error(why(error, 'Could not load this school.'));
      return data;
    },
  });
}

type Actions = Omit<ProfileLive, 'onRegister' | 'onApplication' | 'registering' | 'problem'>;

function Drawn({ page, live }: { page: ProfilePage; live: ProfileLive }) {
  const { wide } = useShell();
  return wide ? <ProfileDesk page={page} live={live} /> : <ProfilePhone page={page} live={live} />;
}

/** The profile while a sitting is open: registering through the school, or why the learner can't. */
function WithSitting({ page, sitting, actions }: { page: ProfilePage; sitting: Sitting; actions: Actions }) {
  const centres = useCentres(sitting.exam, sitting.year, '');
  const start = useStart(sitting);
  const listed = centres.data && adaptCentres({ ...centres.data, choice: sitting }, API_URL);
  const centre = listed?.centres.find((c) => c.id === page.id);
  const application = listed?.application;
  const problem = !listed ? '' : application || centre ? applyProblem(listed, centre ? [centre] : []) : `${page.name} is not taking external candidates for ${sitting.exam} ${sitting.year}.`;
  const live: ProfileLive = {
    ...actions,
    registering: start.isPending || centres.isPending,
    problem,
    error: actions.error ?? start.error?.message ?? centres.error?.message,
    onRegister: () => start.mutate(page.id, { onSuccess: (id) => openStep(id, 'centre') }),
    onApplication: application ? () => router.push({ pathname: '/learn/applications', params: { application: String(application.id) } }) : undefined,
  };
  return <Drawn page={page} live={live} />;
}

function Loaded({ page }: { page: ProfilePage }) {
  const qc = useQueryClient();
  const save = useSetSaved();
  const { sitting } = useSitting();
  const actions: Actions = {
    saving: save.isPending,
    error: save.error?.message,
    onHome: () => router.push('/learn'),
    onDiscover: () => router.push('/learn/exams/centres'),
    onFile: (f) => void openPath(f.url, f.name).catch((e: Error) => toast(e.message)),
    onAdmission: () => router.push({ pathname: '/learn/apply', params: { school: String(page.id) } }),
    onSave: (on) =>
      save.mutate(
        { id: page.id, on },
        {
          onSuccess: () => {
            toast(on ? `${page.name} saved to your shortlist.` : `${page.name} removed from your shortlist.`);
            void qc.invalidateQueries({ queryKey: keyOf(page.slug) });
            void qc.invalidateQueries({ queryKey: ['national-exams'] });
          },
        },
      ),
  };
  if (!sitting) return <Drawn page={page} live={{ ...actions, problem: 'No examination is open for registration now.' }} />;
  return <WithSitting page={page} sitting={sitting} actions={actions} />;
}

export function LiveProfile({ slug }: { slug: string }) {
  const profile = useProfile(slug);
  if (!profile.data) return <Waiting label="Loading the school" error={profile.error?.message} />;
  return <Loaded page={adaptProfile(profile.data, API_URL)} />;
}
