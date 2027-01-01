import * as DocumentPicker from 'expo-document-picker';

import { pickUpload, typesOf } from './pick-file';

jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn() }));
jest.mock('expo-file-system', () => ({
  File: jest.fn((...at: string[]) => ({ uri: at[0] })),
}));

const choose = jest.mocked(DocumentPicker.getDocumentAsync);

it('opens the phone for the kinds of file the page takes, named by ending or by type', () => {
  expect(typesOf('.pdf,.jpg,.jpeg,application/pdf')).toEqual(['application/pdf', 'image/jpeg']);
  // A phone names a spreadsheet saved as text in more than one way.
  expect(typesOf('.csv')).toEqual(['text/csv', 'text/comma-separated-values', 'application/csv']);
});

it('lets the phone offer everything when a page takes an ending it has no type for, so the file can still be found', () => {
  expect(typesOf('.pdf,.odd')).toEqual(['*/*']);
});

it('gives the chosen file with its own name, and nothing when they change their mind', async () => {
  choose.mockResolvedValueOnce({ canceled: false, assets: [{ uri: 'file:///cache/1/Ratio.pdf', name: 'Ratio.pdf', lastModified: 0 }] });
  const picked = await pickUpload('.pdf');
  expect(picked?.name).toBe('Ratio.pdf');
  expect(picked?.blob).toMatchObject({ uri: 'file:///cache/1/Ratio.pdf' });
  choose.mockResolvedValueOnce({ canceled: true, assets: null });
  expect(await pickUpload('.pdf')).toBeNull();
});
