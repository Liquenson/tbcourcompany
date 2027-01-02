/** The browser only consumes the public projection. No file names from the source library. */
export type MediaItem = {
  id: string;
  type: 'photo' | 'video';
  orientation: 'vertical' | 'horizontal' | 'square';
  width: number;
  height: number;
  title: string;
  src: string;
  thumb: string;
  replaces?: string;
  featured?: boolean;
  categories?: string[];
  aboutOnly?: boolean;
};

const fields = new Set(['id', 'type', 'orientation', 'width', 'height', 'title', 'src', 'thumb', 'replaces', 'featured', 'categories', 'aboutOnly']);
export const catalogLimit = 8 * 1024 * 1024;
export const defaultMediaCatalogUrl = 'https://tbcourcompany-media.liquenson-cloud.workers.dev/catalog.json';
const productionSiteHosts = new Set(['tbcourcompany.com', 'www.tbcourcompany.com']);
const allowedRemoteMediaOrigins = new Set([
  'https://tbcourcompany-media.liquenson-cloud.workers.dev',
  'https://media.tbcourcompany.com',
]);

function isItem(value: unknown): value is MediaItem {
  if (!value || typeof value !== 'object' || Object.keys(value).some(key => !fields.has(key))) return false;
  const item = value as Partial<MediaItem>;
  const dimension = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n > 0;
  if (item.type !== 'photo' && item.type !== 'video') return false;
  if (item.featured !== undefined && (typeof item.featured !== 'boolean' || (item.featured && item.type !== 'photo'))) return false;
  if (item.orientation !== 'vertical' && item.orientation !== 'horizontal' && item.orientation !== 'square') return false;
  if (item.categories !== undefined && (!Array.isArray(item.categories) || item.categories.length > 128 ||
    item.categories.some(category => typeof category !== 'string' || category.length > 180 ||
      !/^[a-z0-9]+(?:[/-][a-z0-9]+)*$/.test(category)) || new Set(item.categories).size !== item.categories.length)) return false;
  if (item.aboutOnly !== undefined && (typeof item.aboutOnly !== 'boolean' ||
    (item.aboutOnly && (item.type !== 'photo' || !item.categories?.includes('sobre-nosotros'))))) return false;
  const folder = item.type === 'photo' ? 'fotografias' : 'videos';
  const prefix = '/galeria/' + folder + '/' + item.orientation + '/';
  return typeof item.id === 'string' && /^[a-f0-9]{64}$/.test(item.id)
    && typeof item.title === 'string' && !!item.title.trim() && item.title.length <= 256
    && dimension(item.width) && dimension(item.height)
    && (item.orientation === 'vertical' ? item.height > item.width
      : item.orientation === 'horizontal' ? item.width > item.height : item.width === item.height)
    && typeof item.thumb === 'string' && /^objects\/[a-f0-9]{64}\.webp$/.test(item.thumb)
    && item.src === 'objects/' + item.id + (item.type === 'photo' ? '.webp' : '.mp4')
    && (item.replaces === undefined || (typeof item.replaces === 'string'
      && item.replaces.startsWith(prefix) && /^[^/?#\\]+\.[a-z0-9]+$/i.test(item.replaces.slice(prefix.length))));
}

export function parseCatalog(value: unknown, base: URL): MediaItem[] {
  if (!value || typeof value !== 'object' || !('version' in value) || value.version !== 1
    || Object.keys(value).some(key => key !== 'version' && key !== 'items')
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

// El límite cuenta los bytes descomprimidos aunque falte Content-Length.
export async function readCatalogResponse(response: Response, url: URL): Promise<MediaItem[]> {
  if (!response.ok || !response.body || !/^application\/json(?:;|$)/i.test(response.headers.get('Content-Type') ?? '')) {
    throw new Error('Catálogo no disponible');
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let bytes = 0;
  let text = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > catalogLimit) throw new Error('Catálogo demasiado grande');
      text += decoder.decode(value, { stream: true });
    }
    return parseCatalog(JSON.parse(text + decoder.decode()), url);
  } finally {
    await reader.cancel();
  }
}

export function allowCatalog(url: URL, hostname: string) {
  const local = url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    && url.hostname === hostname;
  const remote = url.protocol === 'https:' && allowedRemoteMediaOrigins.has(url.origin);
  return (local || remote) && !url.username && !url.password && url.pathname === '/catalog.json' && !url.search && !url.hash;
}

export async function loadCatalog(): Promise<MediaItem[]> {
  const configured = import.meta.env.PUBLIC_MEDIA_CATALOG_URL ||
    (productionSiteHosts.has(location.hostname) ? defaultMediaCatalogUrl : undefined);
  if (!configured) return [];
  try {
    const url = new URL(configured);
    if (!allowCatalog(url, location.hostname)) return [];
    const response = await fetch(url, {
      credentials: 'omit', redirect: 'error', cache: 'no-cache', referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(6000),
    });
    const items = await readCatalogResponse(response, url);
    // Cloudflare Free assets can carry the photo catalogue only. Local fixtures may
    // still exercise the video UI without creating a public delivery route.
    const allowVideoPlayback = url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    // Durante una migración, una pieza ya compilada conserva su ficha y su prioridad.
    const compiled = new Set(Array.from(document.querySelectorAll<HTMLElement>('[data-src^="/media/objects/"]'),
      card => card.dataset.src));
    const replaced = new Set(Array.from(document.querySelectorAll<HTMLElement>('[data-replaces]'),
      card => card.dataset.replaces));
    return items.filter(item => (allowVideoPlayback || item.type === 'photo') &&
      !compiled.has('/media/' + new URL(item.src).pathname.slice(1))
      && !(item.replaces && replaced.has(item.replaces)));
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
  const paused = new WeakSet<HTMLVideoElement>();
  function start(video: HTMLVideoElement) {
    if (paused.has(video) || motion.matches || connection?.saveData || document.hidden || document.querySelector('dialog[open]')) return;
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
    setPaused(video: HTMLVideoElement, value: boolean) {
      if (value) {
        paused.add(video);
        video.pause();
      } else if (paused.delete(video) && visible.has(video)) start(video);
    },
    forget(video: HTMLVideoElement) {
      observer?.unobserve(video);
      visible.delete(video);
      video.pause();
    },
    pause: () => visible.forEach(video => video.pause()),
    resume: () => visible.forEach(start),
  };
}
