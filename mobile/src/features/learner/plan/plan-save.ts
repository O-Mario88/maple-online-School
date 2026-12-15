/**
 * Where the real app keeps the learner's plan. The design build has no provider, so the page keeps its
 * changes on screen only; the real page saves each one to the Go API.
 */
import { createContext } from 'react';

import type { Kept } from './plan-api';

export const PlanSaveContext = createContext<((kept: Kept) => void) | null>(null);
