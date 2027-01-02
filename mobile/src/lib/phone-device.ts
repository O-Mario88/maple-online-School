/** Tells a phone from a tablet, for the iPhone and Android apps (see phone-app.ts). */

/** Android calls a screen whose shorter side is at least this a tablet. */
const TABLET_MIN = 600;

interface Device {
  os: string;
  isPad: boolean;
  /** The iPhone's or iPad's model; an iPad showing the iPhone app says it is a phone everywhere but here. */
  modelId: string | null;
  screen: { width: number; height: number };
}

export function isPhoneApp({ os, isPad, modelId: model, screen }: Device): boolean {
  if (os === 'ios') return !isPad && !model?.startsWith('iPad');
  return os === 'android' && Math.min(screen.width, screen.height) < TABLET_MIN;
}
