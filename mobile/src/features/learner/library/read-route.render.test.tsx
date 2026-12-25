/**
 * The old reader address `/learn/library/read` (audit D-09). It used to open the sample book "Our Environment",
 * a dead end on any database without it; it now opens the learner's own library.
 */
import { render } from '@testing-library/react-native';

import BookReaderRedirect from '@/app/(app)/learn/library/read';

const mockRedirect = jest.fn();

jest.mock('expo-router', () => ({
  ...jest.requireActual('expo-router'),
  Redirect: ({ href }: { href: string }) => {
    mockRedirect(href);
    return null;
  },
}));

describe('/learn/library/read', () => {
  it("opens the learner's library, not a sample book", async () => {
    await render(<BookReaderRedirect />);
    expect(mockRedirect).toHaveBeenCalledWith('/learn/library');
  });
});
