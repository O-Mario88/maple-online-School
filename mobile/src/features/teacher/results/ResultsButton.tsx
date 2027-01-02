/** Under a piece of work in its list: how the class did on it. */
import { Button } from '@/components/ui';

import { openResults, type ResultsTab } from './results-place';

export function ResultsButton({ tab, work, title }: { tab: ResultsTab; work: string; title: string }) {
  return <Button label="Class Results" accessibilityLabel={`Class results for ${title}`} icon="chart" variant="secondary" compact onPress={() => openResults(tab, work)} />;
}
