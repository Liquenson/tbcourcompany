import { getArchiveEntries } from '../lib/archive';

export function GET() {
  const links = getArchiveEntries().map(({ slug }) =>
    `<url><loc>https://tbcourcompany.com/proyectos/${slug}/</loc></url>`);
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${links.join('\n')}
</urlset>`, { headers: { 'Content-Type': 'application/xml' } });
}
