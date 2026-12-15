/**
 * The signed-in person's photo as an image source: the API names it with `photo_url` on /auth/me/, a path
 * on the API (or, in future, a full address). Undefined when they have none, so the header shows their initial.
 */
export function personPhoto(photoUrl: string | null | undefined, apiUrl: string): { uri: string } | undefined {
  if (!photoUrl) return undefined;
  return { uri: /^https?:\/\//.test(photoUrl) ? photoUrl : `${apiUrl}${photoUrl}` };
}
