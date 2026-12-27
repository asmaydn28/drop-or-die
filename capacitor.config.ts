/**
 * Capacitor configuration for packaging apps/web/out as native Android (APK/AAB) & iOS (IPA) apps.
 * Note: Build web bundle first with:
 *   NEXT_PUBLIC_WS_URL=wss://<servis>.onrender.com/ws npm run build:mobile
 */
const config = {
  appId: 'com.twoastudio.dropordie',
  appName: 'DROP OR DIE',
  webDir: 'apps/web/out',
  bundledWebRuntime: false,
  backgroundColor: '#080b11',
  android: {
    allowMixedContent: false,
    backgroundColor: '#080b11',
  },
  ios: {
    contentInset: 'never',
    backgroundColor: '#080b11',
    preferredContentMode: 'mobile',
    scrollEnabled: false,
  },
  server: {
    androidScheme: 'https',
    iosScheme: 'https',
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: true,
      launchShowDuration: 800,
      backgroundColor: '#080b11',
      showSpinner: false,
    },
  },
};

export default config;
