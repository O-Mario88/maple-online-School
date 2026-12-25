import { fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import type { ProspectRow } from './recruitment';
import { ApplicationSheet } from './RecruitmentSheets';

const applicant: ProspectRow = {
  learner: 9,
  name: 'Lydia Atim',
  context: 'Independent learner',
  interest: 'Senior Secondary (S.1)',
  status: { label: 'Applied', tone: 'blue' },
  last: '3 days ago',
  action: 'review',
  invited: '',
  application: 41,
  details: [
    { label: 'Applying for', value: 'Senior Secondary (S.1)' },
    { label: 'Documents', value: 'report.pdf, birth.pdf', files: [{ key: 'report', name: 'report.pdf' }, { key: 'birth', name: 'birth.pdf' }] },
  ],
};

const sheet = (onOpen?: (f: { key: string; name: string }) => void) =>
  render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <ApplicationSheet p={applicant} onYes={async () => ''} onNo={async () => ''} onClose={() => undefined} onOpen={onOpen} />
    </SafeAreaProvider>,
  );

describe('an application the school reviews (D-22)', () => {
  it('opens each file the applicant attached', async () => {
    const onOpen = jest.fn();
    await sheet(onOpen);
    await fireEvent.press(screen.getByLabelText('Open birth.pdf'));
    expect(onOpen).toHaveBeenCalledWith({ key: 'birth', name: 'birth.pdf' });
  });

  it('shows the names only where files cannot be opened', async () => {
    await sheet();
    expect(screen.getByText('report.pdf, birth.pdf')).toBeTruthy();
    expect(screen.queryByLabelText('Open report.pdf')).toBeNull();
  });
});
