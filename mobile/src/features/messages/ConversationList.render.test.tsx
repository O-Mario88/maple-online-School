/**
 * The inbox's folders and conversations are read by the words they show, in the order shown (WCAG
 * 2.5.3 Label in Name): no separate label that could drift from them, and the initials circle is not
 * read, so voice control finds a folder by its name and count and a conversation by its subject.
 */
import { render, screen } from '@testing-library/react-native';

import type { ThreadSummary } from '@/lib/messages/queries';
import { NO_MARKS } from '@/lib/messages/view';

import { ConversationList, FolderRail } from './ConversationList';

const now = new Date(2026, 9, 26, 18, 0);

const thread = (over: Partial<ThreadSummary> = {}): ThreadSummary => ({
  id: 1,
  subject: "Mary's weekly progress",
  student: { id: 7, name: 'Mary N.' },
  staff: { id: 3, name: 'Ms. Sarah N.' },
  last_message_at: new Date(2026, 9, 25, 9, 0).toISOString(),
  last_body: 'We are practising mental maths daily.',
  last_author: 'Ms. Sarah N.',
  class_name: 'P6 Blue',
  ...over,
});

describe('messages label in name', () => {
  it('reads a folder by its name and then its count', async () => {
    await render(
      <FolderRail threads={[thread()]} folder="all" onFolder={jest.fn()} marks={NO_MARKS} me="someone-else" />,
    );
    expect(screen.getByRole('tab', { name: 'All Messages 1' })).toBeTruthy();
  });

  it('reads a conversation by everything its row shows, in order', async () => {
    await render(
      <ConversationList
        threads={[thread()]}
        folderLabel="All Messages"
        query=""
        onQuery={jest.fn()}
        selected={null}
        onOpen={jest.fn()}
        unread={() => true}
        marks={NO_MARKS}
        empty="Nothing here"
        now={now}
        inline
      />,
    );
    const row = screen.getByRole('button', { name: /Mary's weekly progress.*We are practising mental maths daily/s });
    // No separate label that could drift from the words on the row.
    expect(row.props.accessibilityLabel).toBeUndefined();
  });
});
