import * as DocumentPicker from 'expo-document-picker';
import { Platform } from 'react-native';

import { sourceFiles } from '../../../test/shipped-files';
import { chooseFiles } from './choose-files';

jest.mock('expo-document-picker', () => ({ getDocumentAsync: jest.fn(async () => ({ canceled: true, assets: null })) }));
const open = jest.mocked(DocumentPicker.getDocumentAsync);
const os = Platform.OS;
afterEach(() => void (Platform.OS = os));

it.each([
  ['android', false],
  ['ios', true],
] as const)('on %s, asks for a copy: %s', async (platform, copied) => {
  Platform.OS = platform;
  expect(await chooseFiles(['application/pdf'])).toEqual([]);
  expect(open).toHaveBeenLastCalledWith({ type: ['application/pdf'], copyToCacheDirectory: copied, multiple: false });
});

it('is the only place that opens the device’s files', () => {
  const { readFileSync } = jest.requireActual<typeof import('fs')>('fs');
  const others = sourceFiles().filter((file) => /from 'expo-document-picker'/.test(readFileSync(file, 'utf8')) && !file.endsWith('lib/files/choose-files.ts'));
  expect(others).toEqual([]);
});
