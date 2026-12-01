import { EmptyState, Screen } from '@/components/ui';
import { Gallery } from '@/features/design-system/Gallery';
import { mockData } from '@/lib/mock';

/** The Maple Design System gallery: available in development and design builds only (T-06). */
export default function DesignSystemScreen() {
  if (!__DEV__ && !mockData()) {
    return (
      <Screen back title="Page not found">
        <EmptyState icon="alert" title="Page not found" body="This page isn’t available." />
      </Screen>
    );
  }
  return <Gallery />;
}
