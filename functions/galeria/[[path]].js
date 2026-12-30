/** Close the inherited public gallery route before Pages can serve cached assets. */
export function onRequest() {
  return new Response(null, {
    status: 410,
    headers: {
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Robots-Tag': 'noindex, nofollow',
    },
  });
}
