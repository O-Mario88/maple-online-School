/**
 * Maple's curriculum templates, for its admins: the page (GET /api/v1/command/curricula/) and what an admin does on
 * it: add a subject or a curriculum, move or retire a subject, clone a template for a school and publish a version.
 * Each answers with the API's refusal, if any, in its own words, and reloads the page when it went through.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import type { CurriculaLive } from '@/features/command/views/CurriculaViews';
import { api } from '@/lib/api/client';
import type { components, paths } from '@/lib/api/schema';

const KEY = ['command', 'curricula'] as const;
const LOAD_FAILED = 'Could not load the curricula.';
const SEND_FAILED = 'That didn’t go through. Please try again.';

type Category = components['schemas']['SubjectPlace']['category'];
type Region = paths['/api/v1/command/curricula/']['post']['requestBody']['content']['application/json']['region'];

const problem = (error: unknown) => (error as { detail?: string } | undefined)?.detail ?? SEND_FAILED;

export function useCurriculaPage() {
  return useQuery({
    queryKey: KEY,
    queryFn: async () => {
      const { data, error } = await api.GET('/api/v1/command/curricula/');
      if (error || !data) throw new Error(LOAD_FAILED);
      return data;
    },
  });
}

export type CurriculaActions = Pick<CurriculaLive, 'addSubject' | 'editSubject' | 'clone' | 'publish' | 'addCurriculum'>;

export function useCurriculaActions(): CurriculaActions {
  const client = useQueryClient();
  return useMemo<CurriculaActions>(() => {
    const reload = () => client.invalidateQueries({ queryKey: KEY });
    return {
      addSubject: async (code, n) => {
        try {
          const { error, response } = await api.POST('/api/v1/command/curricula/{code}/subjects/', {
            params: { path: { code } },
            body: { name: n.name, category: n.category as Category, levels: n.levels },
          });
          if (error || !response.ok) return problem(error);
          await reload();
          return undefined;
        } catch {
          return SEND_FAILED;
        }
      },
      editSubject: async (code, id, c) => {
        try {
          const { error, response } = await api.PATCH('/api/v1/command/curricula/{code}/subjects/{id}/', {
            params: { path: { code, id } },
            body: { category: c.category as Category, levels: c.levels, retired: c.retired },
          });
          if (error || !response.ok) return problem(error);
          await reload();
          return undefined;
        } catch {
          return SEND_FAILED;
        }
      },
      clone: async (code, school) => {
        try {
          const { data, error, response } = await api.POST('/api/v1/command/curricula/{code}/clone/', { params: { path: { code } }, body: { school } });
          if (error || !response.ok || !data) return { error: problem(error) };
          await reload();
          return { copyName: data.copy_name };
        } catch {
          return { error: SEND_FAILED };
        }
      },
      publish: async (code, note) => {
        try {
          const { data, error, response } = await api.POST('/api/v1/command/curricula/{code}/publish/', { params: { path: { code } }, body: { note } });
          if (error || !response.ok || !data) return { error: problem(error) };
          await reload();
          return { version: data.version };
        } catch {
          return { error: SEND_FAILED };
        }
      },
      addCurriculum: async (n) => {
        try {
          const { data, error, response } = await api.POST('/api/v1/command/curricula/', {
            body: { short: n.short, name: n.name, board: n.board, region: n.region as Region, grade_range: n.gradeRange },
          });
          if (error || !response.ok || !data) return { error: problem(error) };
          await reload();
          return { code: data.framework.code };
        } catch {
          return { error: SEND_FAILED };
        }
      },
    };
  }, [client]);
}
