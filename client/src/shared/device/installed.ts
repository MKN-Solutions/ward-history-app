// Installed-app detection, plus in-app browser detection for the install gate.
// Installed app (from the home-screen icon) or a browser tab? On an iPhone the two keep separate data:
// a device registered in Safari is a different device from the installed app. So the app registers
// members only once installed.

/** True when opened from the home-screen icon (or as an installed app on a computer) */
export function isInstalledApp(): boolean {
  if (typeof window === 'undefined') return false;
  if ((navigator as { standalone?: boolean }).standalone === true) return true; // iPhone / iPad
  try {
    return window.matchMedia('(display-mode: standalone)').matches || window.matchMedia('(display-mode: fullscreen)').matches;
  } catch {
    return false;
  }
}

/** iPhone or iPad (an iPad reports itself as a Mac, with a touch screen) */
export function isAppleMobile(userAgent: string, touchPoints = 0): boolean {
  return /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && touchPoints > 1);
}

export function isAndroid(userAgent: string): boolean {
  return /Android/.test(userAgent);
}

/**
 * Facebook, Instagram, Messenger, Google app and similar: they open links in their own browser,
 * which can't install an app. The member has to open the link in Safari or Chrome.
 */
export function isInAppBrowser(userAgent: string): boolean {
  return /FBAN|FBAV|FB_IAB|Instagram|GSA\/|\bLine\/|Messenger|MicroMessenger|Snapchat|TikTok/.test(userAgent);
}

/** A computer (no touch screen, not a phone): the clerk checking the link, say. */
export function isDesktop(userAgent: string, touchPoints = 0): boolean {
  return !isAppleMobile(userAgent, touchPoints) && !isAndroid(userAgent) && !/Mobile/.test(userAgent);
}
