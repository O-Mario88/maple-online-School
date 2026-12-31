/** The name a person's unsent work is kept under: theirs, and safe as part of a file's name. */
export const unsentName = (person: number, work: string): string => `${person}.${work.replace(/[^A-Za-z0-9-]+/g, '.').replace(/^\.+/, '')}`;

let closed = false;

/** After signing out, a page still closing keeps nothing: the next person at this device is not its writer. */
export const closeUnsent = (): void => {
  closed = true;
};
export const openUnsent = (): void => {
  closed = false;
};
export const unsentClosed = (): boolean => closed;
