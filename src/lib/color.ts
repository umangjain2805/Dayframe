export function isHexColor(v: unknown): v is string {
  return typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
}

export function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbTriplet(rgb: [number, number, number]): string {
  return rgb.map((c) => Math.round(c)).join(' ');
}

function channel(c: number): number {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

export function luminance([r, g, b]: [number, number, number]): number {
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function mix(a: [number, number, number], b: [number, number, number], t: number): [number, number, number] {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

/** CSS variables derived from the accent for a theme. */
export function accentVars(hex: string, light: boolean): Record<string, string> {
  const rgb = hexToRgb(hex);
  const lum = luminance(rgb);
  const fg: [number, number, number] = lum > 0.4 ? [10, 22, 16] : [255, 255, 255];
  // Readable accent for text: darken on light backgrounds when needed.
  let ink = rgb;
  if (light) {
    let t = 0;
    while (luminance(ink) > 0.18 && t < 0.8) {
      t += 0.05;
      ink = mix(rgb, [0, 0, 0], t);
    }
  }
  return { '--accent': rgbTriplet(rgb), '--accent-fg': rgbTriplet(fg), '--accent-ink': rgbTriplet(ink) };
}

export const ACCENT_PRESETS = [
  { name: 'Mint', value: '#74deb0' },
  { name: 'Sky', value: '#6cb8f5' },
  { name: 'Violet', value: '#a78bfa' },
  { name: 'Amber', value: '#f5b860' },
  { name: 'Rose', value: '#f48fb1' },
  { name: 'Teal', value: '#4fd1c5' },
];
