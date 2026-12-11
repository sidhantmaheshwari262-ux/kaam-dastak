import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.kaamdastak.pakistan',
  appName: 'KaamDastak',
  webDir: 'dist',
  // The app opens the live website, so every website update reaches installed apps without a new APK.
  server: { url: 'https://kaamdastak.vercel.app', cleartext: false },
  backgroundColor: '#08111f',
  android: {
    backgroundColor: '#08111f',
    allowMixedContent: false,
    captureInput: false,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    SplashScreen: { launchShowDuration: 600, launchAutoHide: false, backgroundColor: '#08111f', androidScaleType: 'CENTER_CROP', showSpinner: false },
    SystemBars: { insetsHandling: 'native', style: 'DARK' },
    LocalNotifications: { smallIcon: 'ic_stat_kaamconnect', iconColor: '#059669' },
  },
};
export default config;
