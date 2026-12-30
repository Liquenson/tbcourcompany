export default {
  fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/galeria" || url.pathname.startsWith("/galeria/")) {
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
    return fetch(request);
  },
};
