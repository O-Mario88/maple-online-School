/**
 * The sample pages loaded from the local design database (npm run db:design), for the app built with
 * EXPO_PUBLIC_DESIGN_SOURCE=database (npm run web:design-db). That build bundles no sample data: every
 * sample page draws from what this loads, so each page keeps its exact sample look, images included,
 * with everything coming from the database. lib/mock.ts hands it out as mockData().
 */
import type { MockData } from '@/mock';

import { decodeSample } from './codec';

const PAGES_PATH = '/api/v1/design/pages/';
const ASSETS_PATH = '/api/v1/design/assets/';

let loaded: MockData | null = null;

/** The sample pages from the database, once loadDesignPages has finished; null before. */
export function designPages(): MockData | null {
  return loaded;
}

/** Where the API serves an image the sample pages draw, by its path in the app ("src/mock/images/x.jpg"). */
export function assetUri(apiUrl: string, path: string): string {
  return `${apiUrl.replace(/\/$/, '')}${ASSETS_PATH}${path.split('/').map(encodeURIComponent).join('/')}`;
}

/** Turns the API's stored pages into what the pages draw: every image an { uri } on the API. */
export function pagesFromApi(apiUrl: string, body: unknown): MockData {
  return decodeSample(body, (path) => ({ uri: assetUri(apiUrl, path) })) as MockData;
}

/** Loads the sample pages from the design API. Throws with a fix when they aren't there. */
export async function loadDesignPages(apiUrl: string, fetcher: typeof fetch = fetch): Promise<MockData> {
  let res: Response;
  try {
    res = await fetcher(`${apiUrl.replace(/\/$/, '')}${PAGES_PATH}`);
  } catch {
    throw new Error(`The design API at ${apiUrl} isn't answering. Start it: cd api && set -a && . ../.local/design-api.env && set +a && go run ./cmd/maple-api`);
  }
  if (!res.ok) throw new Error(`The design API answered ${res.status} for the sample pages. Run npm run db:design, then restart the design API.`);
  loaded = pagesFromApi(apiUrl, await res.json());
  return loaded;
}
