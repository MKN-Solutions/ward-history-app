// The ward's color inside the app. The home-screen icon and name come from the static manifest, so they are the
// same for every ward (README "Ward branding"); everything inside the app uses the ward's own look.
// Set through CSSOM (style.setProperty), which the page's CSP allows; an inline style attribute would not be.

/** Relative luminance of #rgb / #rrggbb (WCAG). Pure, for tests. */
export function luminance(hex: string): number {
  let h = hex.replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const [r, g, b] = [0, 2, 4].map((i) => {
    const v = parseInt(h.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** White or near-black text, whichever reads better on the ward's color. */
export function textOn(hex: string): string {
  const l = luminance(hex);
  return (1.05) / (l + 0.05) >= (l + 0.05) / 0.05 ? '#ffffff' : '#11161d';
}

export function applyBranding(color: string | undefined): void {
  const c = color && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(color) ? color : '#1f5f8b';
  const root = document.documentElement.style;
  root.setProperty('--primary', c);
  root.setProperty('--primary-text', textOn(c));
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', c);
}
