/** Render a DOM element to an image file and download it. */

export type ImageFormat = 'png' | 'jpg' | 'webp';

const FORMATS: Record<ImageFormat, { mime: string; quality?: number }> = {
  png: { mime: 'image/png' },
  jpg: { mime: 'image/jpeg', quality: 0.85 },
  webp: { mime: 'image/webp', quality: 0.85 }
};

// The poster fonts load from Google Fonts (cross-origin). html-to-image can't
// read their cssRules to embed them, so PNG exports fall back to a system font.
// We fetch the @font-face CSS once and inline the woff2 files as data URIs, then
// hand it to toPng via fontEmbedCSS (which also skips the failing cross-origin read).
const FONT_CSS_URL =
  'https://fonts.googleapis.com/css2?family=Noto+Sans:wght@400;700&family=Roboto+Condensed:wght@400;700&display=swap';
const FONT_URL_RE = /url\(\s*['"]?(https:\/\/[^)'"]+\.woff2?)['"]?\s*\)/g;
let fontEmbedCssCache: string | null = null;

function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

async function getFontEmbedCss(): Promise<string> {
  if (fontEmbedCssCache !== null) return fontEmbedCssCache;
  const fullCss = await fetch(FONT_CSS_URL).then((r) => r.text());
  // Keep only latin subsets - poster text is latin, and inlining every script
  // (cyrillic, greek, devanagari, ...) would mean dozens of fetches.
  const blocks = fullCss.split(/(?=\/\*)/).filter((b) => /\/\*\s*latin(-ext)?\s*\*\//.test(b));
  const css = blocks.length ? blocks.join('') : fullCss;
  const urls = [...new Set([...css.matchAll(FONT_URL_RE)].map((m) => m[1]))];
  const dataUrls = new Map<string, string>();
  await Promise.all(
    urls.map(async (u) => {
      const buf = await fetch(u).then((r) => r.arrayBuffer());
      dataUrls.set(u, `data:font/woff2;base64,${arrayBufferToBase64(buf)}`);
    })
  );
  fontEmbedCssCache = css.replace(FONT_URL_RE, (_, u) => `url(${dataUrls.get(u) ?? u})`);
  return fontEmbedCssCache;
}

export async function downloadElementAsImage(
  element: HTMLElement,
  options: {
    /** Without extension. */
    filename: string;
    format: ImageFormat;
    width: number;
    height: number;
    backgroundColor: string;
    /** 2 renders at twice the width and height. Default 1. */
    pixelRatio?: number;
  }
): Promise<void> {
  const { filename, format, width, height, backgroundColor, pixelRatio = 1 } = options;
  const { toPng } = await import('html-to-image');
  // Make sure fonts are loaded, then inline them so the export isn't a fallback font.
  await document.fonts?.ready;
  let fontEmbedCSS: string | undefined;
  try {
    fontEmbedCSS = await getFontEmbedCss();
  } catch {
    fontEmbedCSS = undefined; // fall back to html-to-image's default embedding
  }
  const dataUrl = await toPng(element, {
    width,
    height,
    pixelRatio,
    backgroundColor,
    fontEmbedCSS
  });

  let downloadUrl = dataUrl;
  // For JPG/WebP, re-encode via canvas
  if (format !== 'png') {
    const img = new Image();
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = reject;
      img.src = dataUrl;
    });
    const canvas = document.createElement('canvas');
    canvas.width = width * pixelRatio;
    canvas.height = height * pixelRatio;
    canvas.getContext('2d')!.drawImage(img, 0, 0);
    downloadUrl = canvas.toDataURL(FORMATS[format].mime, FORMATS[format].quality);
  }
  const link = document.createElement('a');
  link.download = `${filename}.${format}`;
  link.href = downloadUrl;
  link.click();
}
