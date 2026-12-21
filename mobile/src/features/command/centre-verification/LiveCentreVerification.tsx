/**
 * Maple Command › Centre verification in real builds: the design (CentreVerificationViews) on the Go API, which alone
 * records a check or a decision and tells the school.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { Button, ErrorText, Loading, useShell } from '@/components/ui';
import type { CmdMe } from '@/features/command/kit/CommandFrame';
import { drawablePath, openPath } from '@/features/learner/exams/apply/documentFiles';
import { FAILED, sayWhy } from '@/features/school/exams/live';
import { api } from '@/lib/api/client';
import { useMe } from '@/lib/auth/auth-context';
import { useUnreadCount } from '@/lib/inbox/queries';
import { toast } from '@/lib/toast';

import type { Evidence, Item, VerificationInput } from './centreVerification';
import { CentreVerificationDesk, CentreVerificationPhone, VerificationFrame, type VerificationLive } from './CentreVerificationViews';

const PAGE_KEY = ['command', 'centre-verification', 'page'] as const;
const ROLE_NAMES: Readonly<Record<string, string>> = { admin: 'Global Administrator' };

async function load(): Promise<VerificationInput> {
  const { data, error } = await api.GET('/api/v1/command/centre-verification/');
  if (error || !data) throw new Error(FAILED);
  return data;
}

type Answer = Promise<{ data?: VerificationInput; error?: unknown }>;

function send(item: Item, action: 'approve' | 'return', correction: { note: string; documents: number[] }): Answer {
  const params = { path: { id: item.id } };
  const { note } = correction;
  if (action === 'approve') {
    if (item.tab === 'centres') return api.POST('/api/v1/command/centre-verification/centres/{id}/approve/', { params });
    if (item.tab === 'results') return api.POST('/api/v1/command/centre-verification/results/{id}/approve/', { params });
    return api.POST('/api/v1/command/centre-verification/profiles/{id}/approve/', { params, body: { submitted_at: item.sentAt } });
  }
  if (item.tab === 'centres') return api.POST('/api/v1/command/centre-verification/centres/{id}/return/', { params, body: correction });
  if (item.tab === 'results') return api.POST('/api/v1/command/centre-verification/results/{id}/return/', { params, body: { note } });
  return api.POST('/api/v1/command/centre-verification/profiles/{id}/return/', { params, body: { note } });
}

/** A name of Maple's own for the copy kept on this device. */
const copyName = (e: Evidence) => `evidence-${e.key.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`;

function useActions(): VerificationLive {
  const client = useQueryClient();
  return useMemo(() => {
    /** One call, whose answer is the page as it now stands; a refusal redraws the page, which someone else may have changed. */
    const run = async (call: () => Answer, done: string): Promise<string> => {
      try {
        const { data, error } = await call();
        if (data) {
          client.setQueryData(PAGE_KEY, data);
          toast(done);
          return '';
        }
        await client.invalidateQueries({ queryKey: PAGE_KEY });
        return (error as { detail?: string } | undefined)?.detail ?? FAILED;
      } catch {
        return FAILED;
      }
    };
    return {
      evidence: { fetch: (e) => drawablePath(e.url, copyName(e)), open: (e) => void openPath(e.url, e.name).catch(sayWhy) },
      check: (item, c) => run(() => api.POST('/api/v1/command/centre-verification/centres/{id}/check/', { params: { path: { id: item.id } }, body: c }), 'Initial check completed.'),
      approve: (item) => run(() => send(item, 'approve', { note: '', documents: [] }), `${item.school} approved. The school has been told.`),
      sendBack: (item, c) => run(() => send(item, 'return', { note: c.note, documents: [...c.documents] }), `Sent back to ${item.school}.`),
    };
  }, [client]);
}

export function LiveCentreVerification(_: { title?: string }) {
  const { wide } = useShell();
  const me = useMe();
  const unread = useUnreadCount();
  const live = useActions();
  const page = useQuery({ queryKey: PAGE_KEY, queryFn: load });
  const person: CmdMe = { name: me.data?.full_name ?? '', role: ROLE_NAMES[me.data?.role ?? ''] ?? 'Maple staff', notifications: unread.data ?? 0 };
  if (page.data) {
    const c = { me: person, centreVerification: page.data };
    return wide ? <CentreVerificationDesk c={c} live={live} /> : <CentreVerificationPhone c={c} live={live} />;
  }
  return (
    <VerificationFrame me={person} phone={!wide}>
      {page.isError ? (
        <>
          <ErrorText message="Could not load centre verification." />
          <Button label="Try again" icon="sync" variant="secondary" onPress={() => void page.refetch()} />
        </>
      ) : (
        <Loading label="Loading centre verification" />
      )}
    </VerificationFrame>
  );
}
