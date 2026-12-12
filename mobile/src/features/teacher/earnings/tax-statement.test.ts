const mockFetch = jest.fn();
const mockSave = jest.fn();
jest.mock('@/lib/api/client', () => ({ API_URL: 'http://api.test', session: { fetch: (...a: unknown[]) => mockFetch(...a) } }));
jest.mock('@/lib/files/save-file', () => ({ saveFile: (...a: unknown[]) => mockSave(...a) }));

// eslint-disable-next-line import/first -- the helper must load after the mocks above
import { downloadTaxStatement } from './earnings-api';

describe('downloadTaxStatement', () => {
  beforeEach(() => {
    mockFetch.mockReset();
    mockSave.mockReset();
  });

  it('asks for the year and saves the PDF under its name', async () => {
    const pdf = new Uint8Array([37, 80, 68, 70]).buffer;
    mockFetch.mockResolvedValue({ ok: true, arrayBuffer: async () => pdf });
    mockSave.mockResolvedValue(undefined);
    await expect(downloadTaxStatement(2026)).resolves.toBeUndefined();
    expect((mockFetch.mock.calls[0][0] as Request).url).toBe('http://api.test/api/v1/teacher/earnings/statement/?year=2026');
    expect(mockSave).toHaveBeenCalledWith('2026_Maple_Educator_Tax_Statement.pdf', pdf, 'application/pdf');
  });

  it('answers with the API refusal and saves nothing', async () => {
    mockFetch.mockResolvedValue({ ok: false, json: async () => ({ detail: 'Choose a year to download.' }) });
    await expect(downloadTaxStatement(1999)).resolves.toBe('Choose a year to download.');
    expect(mockSave).not.toHaveBeenCalled();
  });
});
