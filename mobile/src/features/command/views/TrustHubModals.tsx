/**
 * Trust & Safety's Columns dialog in a live build: tick the teacher table's columns to show, as the design's Columns
 * button describes. The applicant, the status and the actions always show.
 */
import { ColumnsModal } from './ColumnsModal';

/** The teacher table's columns an admin may hide. */
export const HUB_OPTIONAL_COLUMNS = ['Country', 'Qualification', 'Subjects', 'AI Risk', 'Checks', 'Application Date'] as const;

export function HubColumnsModal(props: { open: boolean; hidden: ReadonlySet<string>; onApply: (hidden: ReadonlySet<string>) => void; onClose: () => void }) {
  return <ColumnsModal columns={HUB_OPTIONAL_COLUMNS} {...props} />;
}
