/** A past paper set as work: its address opens the paper itself, and once the paper has closed says how it was left. */
import { type Href, Redirect, router } from 'expo-router';

import { Button, EmptyState } from '@/components/ui';
import type { components } from '@/lib/api/schema';

import { opensWords } from './live-exam';

type Work = Pick<components['schemas']['AssignmentWork'], 'paper' | 'closed' | 'status' | 'due_at' | 'title'>;

const paperPage = (id: number) => ({ pathname: '/learn/paper', params: { id: String(id) } }) as Href;

export function SetPaperWork({ work, paper }: { readonly work: Work; readonly paper: NonNullable<Work['paper']> }) {
  if (!work.closed) return <Redirect href={paperPage(paper.id)} />;
  const handedIn = work.status === 'submitted' || work.status === 'graded';
  const closed = work.due_at ? `This paper closed on ${opensWords(work.due_at)}.` : 'This paper has closed.';
  return (
    <EmptyState
      icon={handedIn ? 'check' : 'clock'}
      title={handedIn ? 'You handed this paper in' : 'This paper has closed'}
      body={`${closed} ${handedIn ? 'Your teacher marks what you wrote, then sends your result.' : 'You didn’t hand it in. You can still practise it on your own.'}`}
      action={<Button label={handedIn ? 'See the answers' : 'Practise this paper'} onPress={() => router.push(paperPage(paper.id))} />}
    />
  );
}
