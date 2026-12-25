export const NO_CONNECTION = 'Maple could not be reached. Check your internet connection, then try again.';

/**
 * Sends a request, and when it cannot reach Maple says so in words anyone can act on: pages show an error's message
 * as it stands, and a browser's or a phone's own is for developers. A request the page called off is left as it is.
 */
export async function overConnection(send: () => Promise<Response>, signal?: AbortSignal | null): Promise<Response> {
  try {
    return await send();
  } catch (cause) {
    if (signal?.aborted || (cause instanceof Error && cause.name === 'AbortError')) throw cause;
    throw new Error(NO_CONNECTION, { cause });
  }
}
