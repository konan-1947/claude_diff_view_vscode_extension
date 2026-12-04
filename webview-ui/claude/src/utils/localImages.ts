// Local images in chat markdown (`![x](/tmp/shot.png)`, `![x](docs/a.png)`):
// the iframe runs from srcdoc, so a file path cannot load there. The host reads
// the file and sends it back as a data: URL, cached here for every message.

import { ref } from 'vue';

/** path → data: URL, or null when the host could not read it as an image */
const cache = new Map<string, string | null>();
const inflight = new Set<string>();

/** Bumped when a requested image arrives, so markdown re-renders */
export const localImagesVersion = ref(0);

/** A src the iframe cannot load by itself: a file path, not a URL */
export function isLocalImageSrc(src: string): boolean {
  const s = src.trim();
  if (!s || s.startsWith('#') || s.startsWith('//')) return false;
  if (/^file:/i.test(s)) return true;
  // a Windows drive path (C:\x, C:/x) looks like a URL scheme
  if (/^[a-z]:[\\/]/i.test(s)) return true;
  return !/^[a-z][a-z0-9+.-]*:/i.test(s);
}

/** undefined: not loaded yet; null: failed */
export function cachedLocalImage(src: string): string | null | undefined {
  return cache.get(src);
}

export function loadLocalImage(src: string, read: (path: string) => Promise<{ dataUrl?: string } | undefined>): void {
  if (cache.has(src) || inflight.has(src)) return;
  inflight.add(src);
  read(src)
    .then(res => cache.set(src, typeof res?.dataUrl === 'string' ? res.dataUrl : null))
    .catch(() => cache.set(src, null))
    .finally(() => {
      inflight.delete(src);
      localImagesVersion.value++;
    });
}
