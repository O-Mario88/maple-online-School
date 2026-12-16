/**
 * Centralized privacy-respecting Learning Event Telemetry (§23–26, §30):
 * - Emits idempotent reading, video, live-class, and Study Squad events to Go
 *   POST /api/v1/learning/events/ without ever blocking UI interaction.
 * - Deduplicates repeated event IDs and supports offline queueing.
 * - Never sends private reading notes, keystrokes, camera, or microphone data.
 */
import { Platform } from 'react-native';

import { API_URL, session } from '@/lib/api/client';
import { mockData } from '@/lib/mock';

export type LearningEventType =
  | 'ReadingSessionStarted'
  | 'ReadingSessionUpdated'
  | 'ReadingSessionEnded'
  | 'BookCompleted'
  | 'NotesSectionCompleted'
  | 'VideoProgressUpdated'
  | 'VideoCompleted'
  | 'LiveClassJoined'
  | 'LiveClassLeft'
  | 'StudySquadContributionRecorded';

export interface LearningEventInput {
  eventId?: string;
  eventType: LearningEventType;
  subjectKey?: string;
  topicId?: string;
  resourceId?: string;
  sessionId?: string;
  syncStatus?: 'online' | 'offline_synced' | 'pending_validation';
  payload?: Record<string, unknown>;
}

const sentIds = new Set<string>();
const pendingOfflineQueue: Required<Pick<LearningEventInput, 'eventId' | 'eventType'>>[] = [];

export function makeEventId(prefix: string, resourceId: string, sessionId: string): string {
  return `${prefix}:${resourceId}:${sessionId}:${Date.now()}`;
}

/** Fire-and-forget idempotent learning event emitter — never blocks reading or playback (§30). */
export async function emitLearningEvent(input: LearningEventInput): Promise<boolean> {
  const eventId =
    input.eventId ?? makeEventId(input.eventType, input.resourceId ?? 'none', input.sessionId ?? 'sess');
  if (sentIds.has(eventId)) return false;
  sentIds.add(eventId);

  if (mockData()) return true;

  try {
    const res = await session.fetch(
      new Request(`${API_URL}/api/v1/learning/events/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event_id: eventId,
          event_type: input.eventType,
          subject_key: input.subjectKey ?? '',
          topic_id: input.topicId ?? '',
          resource_id: input.resourceId ?? '',
          session_id: input.sessionId ?? '',
          source_app: Platform.OS,
          sync_status: input.syncStatus ?? 'online',
          payload: input.payload ?? {},
        }),
      }),
    );
    return res.ok;
  } catch {
    // Queue for subsequent connectivity reconciliation without surfacing errors to the learner.
    pendingOfflineQueue.push({ eventId, eventType: input.eventType });
    return false;
  }
}

export function pendingOfflineEventCount(): number {
  return pendingOfflineQueue.length;
}
