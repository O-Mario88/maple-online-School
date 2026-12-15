import { RecognitionDesk, RecognitionPhone } from '@/features/command/finance/RecognitionViews';
import { CommandRoute } from '@/features/command/kit/CommandRoute';
import { LiveRecognition } from '@/features/command/recognition/LiveRecognition';

/** Maple Command › Finance › Revenue Recognition & Deferred Revenue (`/(command)/finance/revenue-recognition`). */
export default function RevenueRecognitionScreen() {
  return <CommandRoute desk={RecognitionDesk} phone={RecognitionPhone} live={LiveRecognition} title="Revenue Recognition" subtitle="Cash received versus revenue earned" />;
}
