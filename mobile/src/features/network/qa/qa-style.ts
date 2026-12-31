/**
 * Q&A with Learners' colours. They live in the token file (constants/qa-palette.ts, QaPalette and QaAvatarTones);
 * the pages read them through these names.
 */
import { QaAvatarTones, QaPalette } from '@/constants/qa-palette';
import type { AvatarTone } from '@/lib/network/review';

export const Qa = QaPalette;

export const AVATAR_TONES: Readonly<Record<AvatarTone, { bg: string; fg: string }>> = QaAvatarTones;
