import retired from "../../../workers/legacy-gallery-block/retired-media-paths.json" with { type: "json" };

const retiredPaths = new Set(retired.paths);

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
  return retiredPaths.has(pathname) ? gone() : next();
}
