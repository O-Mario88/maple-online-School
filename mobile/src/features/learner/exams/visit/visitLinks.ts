/** The ways to an application's visit, the pass for it, and the confirmed registration. */
import { router } from 'expo-router';

export const openVisit = (app: number) => router.push({ pathname: '/learn/exams/visit', params: { id: String(app) } });
export const openPass = (app: number, instead = false) => router[instead ? 'replace' : 'push']({ pathname: '/learn/exams/pass', params: { id: String(app) } });
export const openConfirmed = (app: number) => router.push({ pathname: '/learn/exams/confirmed', params: { id: String(app) } });
