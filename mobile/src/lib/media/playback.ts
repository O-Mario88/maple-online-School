/**
 * Only what the person is looking at plays. A video or a recording plays inside a session: one at a time, on the
 * screen in front, and stopped at once when they leave by any way out. Once stopped nothing starts it again but them:
 * a player that comes back late (it was still loading, or the phone resumes what it had paused) is paused again.
 */
import { useLayoutEffect, useState } from 'react';
import { AppState } from 'react-native';

import { useInFront } from './in-front';
import { closeBigScreens, watchLeaving } from './leaving';

let current: PlaySession | null = null;
let unwatch: (() => void) | null = null;

export class PlaySession {
  #playing = false;
  #front = true;
  #pause: () => void = () => undefined;

  /** What pauses the player, and whether its screen is in front. Leaving the front stops it. */
  connect(pause: () => void, front: boolean) {
    this.#pause = pause;
    this.#front = front;
    if (!front) this.leave();
  }

  /** Whether the person asked for what is playing and hasn't left it since. */
  allowed() {
    return this.#playing;
  }

  /** Plays, stopping anything else that was. Nothing plays on a screen that isn't in front. */
  begin(play: () => void) {
    if (!this.#front || AppState.currentState === 'background') return;
    if (current !== this) current?.stop();
    current = this;
    this.#playing = true;
    unwatch ??= watchLeaving(stopPlayback);
    play();
  }

  stop() {
    if (!this.#playing) return;
    this.#playing = false;
    if (current === this) {
      current = null;
      unwatch?.();
      unwatch = null;
    }
    this.#pause();
  }

  /** Stops it because its page is being left. */
  leave() {
    if (!this.#playing) return;
    this.stop();
    closeBigScreens();
  }
}

/** Stops whatever is playing, before its page is left. Does nothing when nothing is. */
export function stopPlayback(): void {
  current?.leave();
}

/** The session of one player; `pause` stops its sound at once. */
export function usePlaySession(pause: () => void): PlaySession {
  const front = useInFront();
  const [session] = useState(() => new PlaySession());
  useLayoutEffect(() => session.connect(pause, front));
  // A layout effect, so it pauses before the player itself is let go.
  useLayoutEffect(() => () => session.leave(), [session]);
  return session;
}
