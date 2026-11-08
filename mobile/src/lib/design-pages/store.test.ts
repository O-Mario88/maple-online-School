import { assetUri, designPages, loadDesignPages, pagesFromApi } from './store';

const API = 'http://localhost:8088';

describe('the sample pages from the design database', () => {
  it('draws each image from the API, by its path in the app', () => {
    expect(assetUri(`${API}/`, 'src/mock/images/role daniel.png')).toBe(`${API}/api/v1/design/assets/src/mock/images/role%20daniel.png`);
  });

  it('turns stored images into sources on the API, the same object for the same image', () => {
    const pages = pagesFromApi(API, { learner: { a: { $asset: 'x.png' }, b: { $asset: 'x.png' } } }) as unknown as { learner: { a: object; b: object } };
    expect(pages.learner.a).toEqual({ uri: `${API}/api/v1/design/assets/x.png` });
    expect(pages.learner.a).toBe(pages.learner.b);
  });

  it('keeps what it loaded for mockData()', async () => {
    expect(designPages()).toBeNull();
    const fetcher = jest.fn(async () => new Response(JSON.stringify({ sentinel: 'maple-mock-fixtures-v1' }), { status: 200 }));
    await loadDesignPages(API, fetcher as unknown as typeof fetch);
    expect(fetcher).toHaveBeenCalledWith(`${API}/api/v1/design/pages/`);
    expect(designPages()).toEqual({ sentinel: 'maple-mock-fixtures-v1' });
  });

  it('says how to fix it when the pages are missing or the API is down', async () => {
    const missing = jest.fn(async () => new Response('{}', { status: 404 }));
    await expect(loadDesignPages(API, missing as unknown as typeof fetch)).rejects.toThrow('npm run db:design');
    const down = jest.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    await expect(loadDesignPages(API, down as unknown as typeof fetch)).rejects.toThrow('go run ./cmd/maple-api');
  });
});
