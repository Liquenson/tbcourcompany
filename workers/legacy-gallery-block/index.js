import { retiredPaths } from "./retired-media-paths.js";

const retiredMediaPathSet = new Set(retiredPaths);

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

export default {
  fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/galeria" || url.pathname.startsWith("/galeria/")) return gone();
    if (retiredMediaPathSet.has(url.pathname)) return gone();
    return fetch(request);
  },
};
