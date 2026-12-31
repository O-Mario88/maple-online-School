/**
 * A learning outcome as people read it: its syllabus code, where it has one, then its words. Maple's own record names
 * (s1-math-13-b) mean nothing to a reader, so they are left out.
 */
const RECORD_NAME = /^[a-z0-9]+(-[a-z0-9]+)+$/;

export function outcomeText({ code, description }: { code: string; description: string }): string {
  return code && !RECORD_NAME.test(code) ? `${code}  ${description}` : description;
}
