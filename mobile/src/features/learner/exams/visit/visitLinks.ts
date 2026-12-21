/** The ways to an application's visit: booking or moving it, and the pass for it. */
import { router } from 'expo-router';

export const openVisit = (app: number) => router.push({ pathname: '/learn/exams/visit', params: { id: String(app) } });
export const openPass = (app: number, instead = false) => router[instead ? 'replace' : 'push']({ pathname: '/learn/exams/pass', params: { id: String(app) } });
