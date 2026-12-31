/** The page colour a learner reads in is kept on the device, and anything else in its place is ignored. */
import { keepPageColour, keptPageColour } from './page-colour';

const mockKept = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItemAsync: async (k: string) => mockKept.get(k) ?? null,
  setItemAsync: async (k: string, v: string) => void mockKept.set(k, v),
}));

beforeEach(() => mockKept.clear());

test('the colour chosen is the one the next book opens in', async () => {
  expect(await keptPageColour()).toBeNull();
  await keepPageColour('sepia');
  expect(await keptPageColour()).toBe('sepia');
});

test('a colour the reader does not have is ignored', async () => {
  mockKept.set('maple.reader.colour', 'purple');
  expect(await keptPageColour()).toBeNull();
});
