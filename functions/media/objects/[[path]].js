import { retiredPaths } from "../../../workers/legacy-gallery-block/retired-media-paths.js";

const retiredPathSet = new Set(retiredPaths);

function gone() {
  return new Response("Gone", {
    status: 410,
    headers: {
      "Cache-Control": "no-store, max-age=0",
      "Content-Type": "text/plain; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex, noarchive",
    },
  });
}

export function onRequest({ request, next }) {
  const { pathname } = new URL(request.url);
  return retiredPathSet.has(pathname) ? gone() : next();
}
