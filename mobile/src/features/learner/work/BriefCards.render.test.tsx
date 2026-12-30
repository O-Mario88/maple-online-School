/** What a teacher attached opens from the learner's assignment: a book in the reader, a file by its own name, a link. */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Linking } from 'react-native';

import { ResourcesCard } from './BriefCards';
import type { Workspace } from './useWorkspace';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

const FILE = '/api/v1/library/items/f1/file/?exp=1&sig=x';

it('opens each attachment where it lives', async () => {
  const open = jest.fn(async () => undefined);
  const web = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  const resources = [
    { title: 'Garden notes', meta: 'Notes', icon: '', action: 'Download', href: FILE, file_name: 'Garden notes.docx' },
    { title: 'Senior 1 Mathematics', meta: 'Textbook', icon: '', action: 'Read', href: '/learn/library/b1', file_name: '' },
    { title: 'NCDC site', meta: 'Linked resource', icon: '', action: 'Open', href: 'https://ncdc.example.org/', file_name: '' },
  ];
  await render(<ResourcesCard s={{ work: { resources }, open } as unknown as Workspace} />);

  await fireEvent.press(screen.getByLabelText('Download Garden notes'));
  expect(open).toHaveBeenCalledWith({ path: FILE, name: 'Garden notes.docx' });
  await fireEvent.press(screen.getByLabelText('Senior 1 Mathematics. Textbook'));
  expect(router.push).toHaveBeenCalledWith('/learn/library/b1');
  await fireEvent.press(screen.getByLabelText('NCDC site. Linked resource'));
  expect(web).toHaveBeenCalledWith('https://ncdc.example.org/');
});
