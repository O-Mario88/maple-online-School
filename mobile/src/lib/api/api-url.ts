import Constants from 'expo-constants';
import { Platform } from 'react-native';

/**
 * Where the Go API is for this build. A build is given its address with EXPO_PUBLIC_API_URL (the
 * deployed API for store builds). "localhost" means the computer the app runs on, which on a phone,
 * simulator or emulator is the device itself, so in development it is pointed at the computer
 * running Metro; an Android emulator without Metro reaches that computer at 10.0.2.2.
 */

const LOCAL_API = 'http://localhost:8080';
const ANDROID_EMULATOR_HOST = '10.0.2.2';
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

interface Where {
  configured: string | undefined;
  platform: string;
  /** The computer running Metro, as the device sees it (Expo's hostUri), when there is one. */
  devHost: string | null;
}

/** scheme://host:port/path, split by hand: React Native's URL can't change a host on a device. */
const ADDRESS = /^(https?:\/\/)(\[[^\]]+\]|[^/:]+)(:\d+)?(\/.*)?$/i;

export function resolveApiUrl({ configured, platform, devHost }: Where): string {
  const address = (configured?.trim() || LOCAL_API).replace(/\/$/, '');
  const m = ADDRESS.exec(address);
  if (!m || platform === 'web' || !LOCAL_HOSTS.has(m[2].toLowerCase())) return address;
  const host = devHost ?? (platform === 'android' ? ANDROID_EMULATOR_HOST : m[2]);
  return `${m[1]}${host}${m[3] ?? ''}${m[4] ?? ''}`;
}

/** Metro's host from Expo's hostUri ("192.168.1.20:8081"), or null in a store build. */
function metroHost(): string | null {
  const hostUri = Constants.expoConfig?.hostUri;
  return hostUri ? (hostUri.split(':')[0] ?? null) : null;
}

/** This build's API address. */
export function apiUrlForThisBuild(): string {
  return resolveApiUrl({ configured: process.env.EXPO_PUBLIC_API_URL, platform: Platform.OS, devHost: metroHost() });
}

/** Any local service address (the media server too), pointed at the computer from a device. */
export function forThisDevice(address: string): string {
  return resolveApiUrl({ configured: address, platform: Platform.OS, devHost: metroHost() });
}

/** A link the API stored as a path on itself (such as a Teams class's recording) made whole with the API's address. */
export function apiLink(link: string, apiUrl: string): string {
  return link.startsWith('/') && !link.startsWith('//') ? `${apiUrl}${link}` : link;
}
