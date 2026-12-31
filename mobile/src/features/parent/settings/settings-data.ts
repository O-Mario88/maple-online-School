import type { Picture } from '@/components/picture';
import type { ParentSettingsPortalData } from '@/features/portal/portalTypes';
import type { IconName } from '@/lib/icons';

export interface ApiPortalMe {
  name: string;
  email: string;
  phone: string;
  mode: string;
  avatar: string;
  notifications: number;
  unread_messages: number;
}

export interface ApiPortalChild {
  id: string;
  student_user_id?: number | null;
  name: string;
  level: string;
  school: string;
  avatar: string;
  active_term: string;
}

export interface ApiPortalGuardian {
  id: number;
  name: string;
  role: string;
  contact: string;
  access: 'Full Access' | 'View Only' | string;
  you: boolean;
  verified: boolean;
  avatar: string;
}

export interface ApiParentPreferences {
  photos: boolean;
  names: boolean;
  contact: boolean;
  digest: boolean;
  whatsapp_phone: string;
  digest_note: string;
  announcements: boolean;
  reminders: boolean;
  grades: boolean;
  messages: boolean;
}

export interface ApiParentSettingsResponse {
  me: ApiPortalMe;
  children: ApiPortalChild[];
  guardians: ApiPortalGuardian[];
  preferences: ApiParentPreferences;
  assets: {
    qr_phone: string;
    whatsapp: string;
    flag: string;
  };
}

export interface ParentSettingsLive {
  preferences: ApiParentPreferences;
  savingPrefs?: boolean;
  onSavePreferences: (next: ApiParentPreferences) => void;
  onAddGuardian: (input: { name: string; role: string; contact: string; access: 'Full Access' | 'View Only' }) => void;
  onUpdateGuardian: (id: number, patch: { access?: 'Full Access' | 'View Only'; role?: string }) => void;
  onDeleteGuardian: (id: number) => void;
  onUpdateAccount: (patch: { name?: string; phone?: string }) => void;
}

export const HOW_TO_STEPS: readonly { title: string; body: string; icon: IconName }[] = [
  { title: 'Get the QR code or join code', body: "Ask your child's school for a parent QR code or join code.", icon: 'clipboard' },
  { title: 'Scan or enter the code', body: 'Use your phone camera to scan the QR code, or type the 8-character join code yourself.', icon: 'scan' },
  { title: 'Confirm child details', body: "Verify the child's name and school, then add them to your account.", icon: 'userPlus' },
];

export const PRIVACY_ITEMS: readonly { key: string; title: string; body: string; icon: IconName }[] = [
  { key: 'photos', title: 'Allow photos and videos', body: 'Allow school to share photos/videos of my child (e.g. class activities).', icon: 'image' },
  { key: 'names', title: 'Allow name in class lists', body: "Show my child's name to other parents in the same class.", icon: 'people' },
  { key: 'contact', title: 'Allow use for school communications', body: 'Allow school to contact me via email, SMS or WhatsApp.', icon: 'mail' },
];

export const ALERT_ITEMS: readonly { key: string; title: string; body: string; icon: IconName }[] = [
  { key: 'announcements', title: 'Important Announcements', body: 'School news, closures and important updates.', icon: 'megaphone' },
  { key: 'reminders', title: 'Assignment Reminders', body: 'Reminders for upcoming homework and deadlines.', icon: 'doc' },
  { key: 'grades', title: 'Grades & Report Cards', body: 'When new marks or report cards are released.', icon: 'chart' },
  { key: 'messages', title: 'Teacher Messages', body: 'Notifications for new messages from teachers.', icon: 'chat' },
];

export function resolveSiteAsset(path: string, apiUrl: string): Picture {
  if (!path) return undefined;
  if (/^https?:\/\//i.test(path)) return { uri: path };
  const base = apiUrl.replace(/\/+$/, '');
  const clean = path.startsWith('/') ? path : `/${path}`;
  return { uri: `${base}${clean}` };
}

export function adaptParentSettings(api: ApiParentSettingsResponse, apiUrl: string): ParentSettingsPortalData {
  const phone = api.preferences.whatsapp_phone || api.me.phone || '';
  return {
    me: {
      name: api.me.name,
      mode: api.me.mode || 'Parent Mode',
      avatar: resolveSiteAsset(api.me.avatar, apiUrl),
      notifications: api.me.notifications,
      unreadMessages: api.me.unread_messages,
    },
    children: api.children.map((c) => ({
      id: c.id,
      name: c.name,
      level: c.level,
      school: c.school,
      avatar: resolveSiteAsset(c.avatar, apiUrl),
    })),
    settings: {
      howTo: HOW_TO_STEPS,
      qrPhone: resolveSiteAsset(api.assets.qr_phone, apiUrl),
      guardians: api.guardians.map((g) => ({
        id: g.id,
        name: g.name,
        role: g.role,
        contact: g.contact,
        access: g.access,
        you: g.you,
        verified: g.verified,
        avatar: resolveSiteAsset(g.avatar, apiUrl),
      })),
      privacy: PRIVACY_ITEMS,
      digest: {
        title: 'Sunday WhatsApp Digest',
        body: "Receive a weekly summary of your child's progress, upcoming activities, and announcements.",
        phone,
        note: api.preferences.digest_note || 'Weekly digest will be sent every Sunday at 7:00 PM.',
        whatsapp: resolveSiteAsset(api.assets.whatsapp, apiUrl),
        flag: resolveSiteAsset(api.assets.flag, apiUrl),
      },
      alerts: ALERT_ITEMS,
      account: [
        { label: 'Name', value: api.me.name, icon: 'person' },
        { label: 'Email', value: api.me.email, icon: 'mail' },
        { label: 'Phone Number', value: api.me.phone || phone, icon: 'phone' },
        { label: 'Change Password', value: '', icon: 'lock' },
      ],
    },
  };
}
