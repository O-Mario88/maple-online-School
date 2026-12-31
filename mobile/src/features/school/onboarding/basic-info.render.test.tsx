import { render, screen } from '@testing-library/react-native';

import { school } from '@/mock/portal';
import { BasicInfo } from './OnboardingParts';

test('every answer the server insists on is marked as required, the address included', async () => {
  await render(<BasicInfo p={school.onboarding.profile} set={() => {}} />);
  for (const label of ['School Name', 'City / Town', 'Address']) expect(screen.getByText(`${label} *`)).toBeTruthy();
  expect(screen.getByText('Website (Optional)')).toBeTruthy();
});
