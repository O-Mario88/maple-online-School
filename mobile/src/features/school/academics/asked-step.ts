import { router, useLocalSearchParams } from 'expo-router';

export type AskedStep = 'classes' | 'parents' | 'decide';

/** The promotion step a notice sent the person here for (`?check=`), and what closing its box does: takes it out of the address. */
export function useAskedStep(): readonly [step: AskedStep | undefined, done: () => void] {
  const { check } = useLocalSearchParams<{ check?: AskedStep }>();
  return [
    check,
    () => {
      if (check) router.setParams({ check: undefined });
    },
  ];
}
