import { getArchiveEntries } from '../lib/archive';

const root = 'https://tbcourcompany.com';
const staticPages = ['', 'proyectos/', 'about/', 'autor/cheo-smoke/', 'copyright/', 'licencias/', 'colecciones/', 'contacto/', 'colaboraciones/', 'catalogo/'];

export function GET() {
  const paths = [...staticPages.map(path => root + '/' + path),
    ...getArchiveEntries().map(item => root + '/proyectos/' + item.slug + '/')];
  const urls = paths.map(path => `<url><loc>${path}</loc></url>`).join('\n');
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>`, {
    headers:{ 'Content-Type':'application/xml; charset=utf-8' },
  });
}
