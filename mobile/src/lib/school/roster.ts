/** Roles whose names don't read well with underscores swapped for spaces. */
const ROLE_NAMES: Readonly<Record<string, string>> = {
  dos: 'Director of studies',
  ict_admin: 'ICT admin',
  student: 'Learner',
};

export function roleLabel(role: string): string {
  const named = ROLE_NAMES[role];
  if (named) return named;
  const words = role.replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}
