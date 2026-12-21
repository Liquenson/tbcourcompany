/**
 * Pages devuelve el MP4 entero con 200 aunque se pidan rangos. Si el navegador
 * no puede buscar, convierte la copia estática seleccionada en un recurso local.
 * No modifica objetos de R2 ni las previsualizaciones sin controles.
 */
export function enableVideoSeeking(video: HTMLVideoElement, inline = false) {
  let pending: AbortController | undefined;
  let local = '';
  let selected = !inline;
  const limit = 25 * 1024 * 1024;

  function release() {
    pending?.abort();
    pending = undefined;
    if (local) URL.revokeObjectURL(local);
    local = '';
  }

  // Chromium puede anunciar un único intervalo [0, 0] para una respuesta 200.
  const canSeek = () => video.seekable.length > 0 && video.seekable.end(0) > 0;

  async function prepare() {
    if (!selected || pending || local || !video.controls || !video.currentSrc ||
        !video.readyState || canSeek()) return;
    const url = new URL(video.currentSrc);
    const isStatic = url.pathname.startsWith('/galeria/videos/') || /^\/media\/objects\/[a-f0-9]{64}\.mp4$/.test(url.pathname);
    if (url.origin !== location.origin || !isStatic ||
        !url.pathname.endsWith('.mp4')) return;
    const controller = new AbortController();
    pending = controller;
    try {
      const response = await fetch(url, {
        signal: controller.signal, cache: 'force-cache', redirect: 'error', credentials: 'omit',
      });
      const size = Number(response.headers.get('Content-Length'));
      if (response.status !== 200 || !response.headers.get('Content-Type')?.startsWith('video/mp4') ||
          !(size > 0 && size <= limit)) {
        await response.body?.cancel();
        return;
      }
      const blob = await response.blob();
      if (pending !== controller || blob.size !== size || video.currentSrc !== url.href ||
          canSeek() || !video.isConnected) return;
      const resume = !video.paused && !video.ended;
      const time = video.currentTime;
      local = URL.createObjectURL(blob);
      video.src = local;
      if (time > 0) video.currentTime = time;
      if (resume) void video.play().catch(() => {});
    } catch {
      // Una cancelación o un fallo de red conserva el reproductor original.
    } finally {
      if (pending === controller) pending = undefined;
    }
  }

  video.addEventListener('emptied', () => {
    if (!local || video.src !== local) release();
  });
  video.addEventListener('loadedmetadata', prepare);
  if (inline) {
    const select = () => { selected = true; void prepare(); };
    video.addEventListener('pointerdown', select);
    video.addEventListener('focus', select);
  }
  void prepare();
}
