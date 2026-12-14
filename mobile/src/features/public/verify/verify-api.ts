/** Checking a Maple certificate, or a school report card on the Learning Passport, by its ID, for a real build of /verify. */
import { useQuery } from '@tanstack/react-query';

import { api } from '@/lib/api/client';
import type { components } from '@/lib/api/schema';

export type Certificate = components['schemas']['Certificate'];

export type CertificateState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'missing' }
  | { status: 'failed'; retry: () => void }
  | { status: 'ready'; certificate: Certificate };

const NOT_FOUND = 404;
const STALE_MS = 60_000;

/** An ID as Maple prints it: the same certificate whatever the case or the spaces around it. */
export const certificateCode = (typed: string) => typed.trim().toUpperCase();

/** The certificate with this ID, once one is asked for (null: none asked for yet). */
export function useCertificate(code: string | null): CertificateState {
  const query = useQuery({
    enabled: code !== null,
    queryKey: ['certificates', code],
    queryFn: async (): Promise<Certificate | null> => {
      const { data, error, response } = await api.GET('/api/v1/certificates/{code}/', { params: { path: { code: code ?? '' } } });
      if (response.status === NOT_FOUND) return null;
      if (error || !data) throw new Error('Could not check the certificate.');
      return data;
    },
    staleTime: STALE_MS,
    retry: 1,
  });
  if (code === null) return { status: 'idle' };
  if (query.isError) return { status: 'failed', retry: () => void query.refetch() };
  if (query.data === undefined) return { status: 'loading' };
  if (query.data === null) return { status: 'missing' };
  return { status: 'ready', certificate: query.data };
}

export type ReportCardCheck = components['schemas']['ReportCardCheck'];

export type ReportCardState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'missing' }
  | { status: 'failed'; retry: () => void }
  | { status: 'ready'; check: ReportCardCheck };

/** A school report card's Learning Passport ID starts MLP-; everything else is a certificate's. */
export const isReportCard = (code: string) => code.startsWith('MLP-');

/** The Learning Passport check of a school report card by its ID (GET /api/v1/verify/report-cards/:id/). */
export function useReportCardCheck(code: string | null): ReportCardState {
  const query = useQuery({
    enabled: code !== null,
    queryKey: ['report-card-check', code],
    queryFn: async (): Promise<ReportCardCheck | null> => {
      const { data, error, response } = await api.GET('/api/v1/verify/report-cards/{id}/', { params: { path: { id: code ?? '' } } });
      if (response.status === NOT_FOUND) return null;
      if (error || !data) throw new Error('Could not check the report card.');
      return data;
    },
    staleTime: STALE_MS,
    retry: 1,
  });
  if (code === null) return { status: 'idle' };
  if (query.isError) return { status: 'failed', retry: () => void query.refetch() };
  if (query.data === undefined) return { status: 'loading' };
  if (query.data === null) return { status: 'missing' };
  return { status: 'ready', check: query.data };
}
