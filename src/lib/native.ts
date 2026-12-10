// Android (Capacitor) integration. Every function degrades gracefully in a normal browser.
import { Capacitor } from '@capacitor/core';
import { SystemBars, SystemBarsStyle } from '@capacitor/core';
import { App } from '@capacitor/app';
import { SplashScreen } from '@capacitor/splash-screen';
import { Network } from '@capacitor/network';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import { Geolocation } from '@capacitor/geolocation';
import { Haptics, ImpactStyle } from '@capacitor/haptics';

export const isNative = () => Capacitor.isNativePlatform();

let notifId = 1;
/** Show a system notification on Android (if allowed) and an in-app banner everywhere. */
export function notifyNative(title: string, body: string, link?: string) {
  window.dispatchEvent(new CustomEvent('kc-notify', { detail: { title, body, link } }));
  if (!isNative()) return;
  LocalNotifications.schedule({ notifications: [{ id: notifId++ % 2147483647, title, body: body.slice(0, 240), extra: { link }, channelId: 'default', smallIcon: 'ic_stat_kaamconnect', iconColor: '#059669' }] }).catch(() => {});
}

export async function askNotificationPermission() {
  if (!isNative()) return;
  try { const p = await LocalNotifications.checkPermissions(); if (p.display !== 'granted') await LocalNotifications.requestPermissions(); } catch { /* ignore */ }
}

export function tapFeedback() { if (isNative()) Haptics.impact({ style: ImpactStyle.Light }).catch(() => {}); }

/** Take or choose a photo with the native camera UI. Returns a data URL, or null if cancelled / not native. */
export async function takePhoto(source: 'camera' | 'gallery' | 'prompt' = 'prompt', width = 1000): Promise<string | null> {
  if (!isNative()) return null;
  try {
    const perm = await Camera.checkPermissions();
    if (source !== 'gallery' && perm.camera !== 'granted') {
      const r = await Camera.requestPermissions({ permissions: ['camera'] });
      if (r.camera !== 'granted') throw new Error('Camera permission is needed. Enable it in Settings → Apps → KaamDastak → Permissions.');
    }
    const photo = await Camera.getPhoto({ resultType: CameraResultType.DataUrl, quality: 72, width, correctOrientation: true,
      source: source === 'camera' ? CameraSource.Camera : source === 'gallery' ? CameraSource.Photos : CameraSource.Prompt,
      promptLabelHeader: 'Add photo', promptLabelPhoto: 'Choose from gallery', promptLabelPicture: 'Take photo' });
    return photo.dataUrl ?? null;
  } catch (e) {
    const m = (e as Error).message ?? '';
    if (/cancel/i.test(m)) return null;
    throw e;
  }
}

/** Current position with the platform permission prompt. */
export async function currentPosition(): Promise<{ lat: number; lng: number }> {
  if (isNative()) {
    const p = await Geolocation.checkPermissions().catch(() => null);
    if (p?.location !== 'granted' && p?.coarseLocation !== 'granted') {
      const r = await Geolocation.requestPermissions({ permissions: ['location', 'coarseLocation'] });
      if (r.location !== 'granted' && r.coarseLocation !== 'granted') throw new Error('Location permission was not granted. You can choose your area manually.');
    }
    const pos = await Geolocation.getCurrentPosition({ enableHighAccuracy: false, timeout: 10000, maximumAge: 600000 });
    return { lat: pos.coords.latitude, lng: pos.coords.longitude };
  }
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('Location is not available on this device.'));
    navigator.geolocation.getCurrentPosition((p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }), () => reject(new Error('Could not get your location. Please choose your area manually.')), { timeout: 8000, maximumAge: 600000 });
  });
}

/** Wire Android back button, connectivity, resume refresh, notification taps and system bars. */
export function initNative(h: { onBack: () => boolean; onOnlineChange: (online: boolean) => void; onResume: () => void; onOpenLink: (link?: string) => void }) {
  window.addEventListener('online', () => h.onOnlineChange(true));
  window.addEventListener('offline', () => h.onOnlineChange(false));
  if (!isNative()) return;
  App.addListener('backButton', () => { if (!h.onBack()) App.minimizeApp(); });
  App.addListener('resume', () => h.onResume());
  Network.addListener('networkStatusChange', (s) => h.onOnlineChange(s.connected));
  Network.getStatus().then((s) => h.onOnlineChange(s.connected)).catch(() => {});
  LocalNotifications.addListener('localNotificationActionPerformed', (a) => h.onOpenLink(a.notification.extra?.link));
  LocalNotifications.createChannel?.({ id: 'default', name: 'Bookings & messages', importance: 4, visibility: 1 }).catch(() => {});
}

export function setSystemBars(dark: boolean) {
  if (!isNative()) return;
  SystemBars.setStyle({ style: dark ? SystemBarsStyle.Dark : SystemBarsStyle.Light }).catch(() => {});
}
export function hideNativeSplash() { if (isNative()) SplashScreen.hide({ fadeOutDuration: 250 }).catch(() => {}); }

/** On Android, route every <input type="file" accept="image/*"> through the native camera / gallery
 *  picker (with runtime permission prompts) so existing photo inputs work unchanged. */
export function installNativeFilePicker(onError: (e: unknown) => void) {
  if (!isNative()) return;
  document.addEventListener('click', async (ev) => {
    const input = ev.target as HTMLInputElement | null;
    if (!input || input.tagName !== 'INPUT' || input.type !== 'file' || !(input.accept ?? '').includes('image')) return;
    ev.preventDefault();
    try {
      const dataUrl = await takePhoto(input.hasAttribute('capture') ? 'camera' : 'prompt');
      if (!dataUrl) return;
      const blob = await (await fetch(dataUrl)).blob();
      const file = new File([blob], `photo_${Date.now()}.jpg`, { type: blob.type || 'image/jpeg' });
      const dt = new DataTransfer(); dt.items.add(file);
      input.files = dt.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    } catch (e) { onError(e); }
  }, true);
}
