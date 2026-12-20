/** The browser only consumes the public projection. No file names from the source library. */
export type MediaItem = {
  id: string;
  type: 'photo' | 'video';
  orientation: 'vertical' | 'horizontal';
  width: number;
  height: number;
  title: string;
  src: string;
  thumb: string;
  replaces?: string;
};

function isItem(value: unknown): value is MediaItem {
  if (!value || typeof value !== 'object') return false;
  const item = value as Partial<MediaItem>;
  const dimension = (n: unknown) => typeof n === 'number' && Number.isSafeInteger(n) && n > 0;
  if (item.type !== 'photo' && item.type !== 'video') return false;
  if (item.orientation !== 'vertical' && item.orientation !== 'horizontal') return false;
  const folder = item.type === 'photo' ? 'fotografias' : 'videos';
  const prefix = '/galeria/' + folder + '/' + item.orientation + '/';
  return typeof item.id === 'string' && /^[a-f0-9]{64}$/.test(item.id)
    && typeof item.title === 'string' && !!item.title.trim() && item.title.length <= 256
    && dimension(item.width) && dimension(item.height)
    && typeof item.thumb === 'string' && /^objects\/[a-f0-9]{64}\.webp$/.test(item.thumb)
    && typeof item.src === 'string' && /^objects\/[a-f0-9]{64}\.(webp|mp4)$/.test(item.src)
    && item.src.endsWith(item.type === 'photo' ? '.webp' : '.mp4')
    && (item.replaces === undefined || (typeof item.replaces === 'string'
      && item.replaces.startsWith(prefix) && /^[^/?#\\]+\.[a-z0-9]+$/i.test(item.replaces.slice(prefix.length))));
}

export function parseCatalog(value: unknown, base: URL): MediaItem[] {
  if (!value || typeof value !== 'object' || !('version' in value) || value.version !== 1
    || !('items' in value) || !Array.isArray(value.items) || value.items.length > 5000) {
    throw new Error('Catálogo incompatible');
  }
  const ids = new Set<string>();
  const replacements = new Set<string>();
  return value.items.map((item: unknown) => {
    if (!isItem(item) || ids.has(item.id) || (item.replaces && replacements.has(item.replaces))) {
      throw new Error('Pieza inválida o duplicada');
    }
    ids.add(item.id);
    if (item.replaces) replacements.add(item.replaces);
    return { ...item, src: new URL(item.src, base).href, thumb: new URL(item.thumb, base).href };
  });
}

export async function loadCatalog(): Promise<MediaItem[]> {
  const configured = import.meta.env.PUBLIC_MEDIA_CATALOG_URL;
  if (!configured) return [];
  try {
    const url = new URL(configured);
    const local = url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if ((!local && url.protocol !== 'https:') || url.username || url.password) return [];
    const response = await fetch(url, {
      credentials: 'omit', redirect: 'error', cache: 'no-cache', referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) throw new Error('Catálogo no disponible');
    return parseCatalog(await response.json(), url);
  } catch {
    console.warn('Se conserva la selección local. No se pudo cargar el catálogo multimedia.');
    return [];
  }
}

/** Templates keep Astro's scoped style attributes without parsing remote HTML. */
export function fromTemplate(id: string) {
  const template = document.getElementById(id) as HTMLTemplateElement;
  return template.content.firstElementChild!.cloneNode(true) as HTMLElement;
}

/** Never start background downloads for every video on the page. */
export function observePreviews() {
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  const visible = new Set<HTMLVideoElement>();
  function start(video: HTMLVideoElement) {
    if (motion.matches || connection?.saveData || document.hidden || document.querySelector('dialog[open]')) return;
    video.muted = true;
    void video.play().catch(() => { /* Manual controls remain available. */ });
  }
  const observer = 'IntersectionObserver' in window ? new IntersectionObserver(entries => {
    for (const entry of entries) {
      const video = entry.target as HTMLVideoElement;
      if (entry.isIntersecting && entry.intersectionRatio >= 0.12) {
        visible.add(video);
        start(video);
      } else {
        visible.delete(video);
        video.pause();
      }
    }
  }, { threshold: [0, 0.12] }) : null;
  document.addEventListener('visibilitychange', () => {
    visible.forEach(video => document.hidden ? video.pause() : start(video));
  });
  motion.addEventListener('change', () => visible.forEach(video => motion.matches ? video.pause() : start(video)));
  return {
    observe: (video: HTMLVideoElement) => observer?.observe(video),
    forget(video: HTMLVideoElement) {
      observer?.unobserve(video);
      visible.delete(video);
      video.pause();
    },
    pause: () => visible.forEach(video => video.pause()),
    resume: () => visible.forEach(start),
  };
}
