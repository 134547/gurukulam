let cachedFontEmbedCssPromise: Promise<string> | null = null;

async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to encode font asset'));
    reader.readAsDataURL(blob);
  });
}

async function fetchAndInlineFontStylesheet(href: string): Promise<string> {
  try {
    const res = await fetch(href, { mode: 'cors', cache: 'force-cache' });
    if (!res.ok) return '';
    const cssText = await res.text();
    const urlMatches = Array.from(cssText.matchAll(/url\((["']?)(https?:\/\/[^)"']+)\1\)/g));
    if (urlMatches.length === 0) return cssText;

    const uniqueUrls = Array.from(new Set(urlMatches.map((m) => m[2])));
    const dataUrlMap = new Map<string, string>();

    await Promise.all(
      uniqueUrls.map(async (fontUrl) => {
        try {
          const fontRes = await fetch(fontUrl, { mode: 'cors', cache: 'force-cache' });
          if (!fontRes.ok) return;
          const dataUrl = await blobToDataUrl(await fontRes.blob());
          if (dataUrl) {
            dataUrlMap.set(fontUrl, dataUrl);
          }
        } catch {
          // Skip unreachable font subset silently
        }
      })
    );

    return cssText.replace(/url\((["']?)(https?:\/\/[^)"']+)\1\)/g, (full, _q, fontUrl) => {
      const inlined = dataUrlMap.get(fontUrl);
      return inlined ? `url(${inlined})` : full;
    });
  } catch {
    return '';
  }
}

/**
 * Safely fetches & embeds Google Fonts CSS without ever accessing `CSSStyleSheet.cssRules`
 * on cross-origin stylesheets (preventing html-to-image SecurityError in all browsers).
 * Always resolves to a string (empty string fallback if offline) so html-to-image skips
 * its own document.styleSheets scan.
 */
export function getSafeFontEmbedCss(): Promise<string> {
  if (cachedFontEmbedCssPromise) return cachedFontEmbedCssPromise;

  cachedFontEmbedCssPromise = (async () => {
    if (typeof document === 'undefined') return '';
    const fontLinks = Array.from(
      document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"][href]')
    )
      .map((link) => link.href)
      .filter((href) => href.includes('fonts.googleapis.com'));

    if (fontLinks.length === 0) return '';

    const parts = await Promise.all(fontLinks.map((href) => fetchAndInlineFontStylesheet(href)));
    return parts.filter(Boolean).join('\n');
  })().catch(() => '');

  return cachedFontEmbedCssPromise;
}
