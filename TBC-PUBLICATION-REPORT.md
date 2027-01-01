# TBC Our Company — informe de preparación y publicación

Fecha de comprobación: 2027-01-01 (hora local del equipo).

## Resultado

**Candidato preparado localmente; producción aún no actualizada.** La página pública sigue sirviendo el catálogo vacío. No se afirma que las cuatro portadas estén publicadas.

## Material y derivados

- Revisados 5 originales seleccionados: cuatro portadas PNG y una fotografía cuadrada para la página «Sobre nosotros». Sus SHA-256 se comprobaron en esta fase y permanecen fuera del repositorio.
- Las cuatro portadas se prepararon sin ajustes creativos ni recorte: orientación de presentación, límite de 2560 píxeles, conversión WebP y miniaturas derivadas.
- Se incorporaron al candidato 4 WebP principales y 4 miniaturas WebP: 3.248.814 bytes en total. El mayor archivo mide 1.042.126 bytes.
- Las cuatro portadas están marcadas como destacadas en el catálogo local y alimentan el carrusel. La foto de Cheo Smoke aparece solamente en «Sobre nosotros» y conserva la comprobación de autorización por SHA-256 del perfil.
- El CMS privado tiene 30 categorías configuradas; el descubrimiento encontró además la carpeta reservada del perfil, excluida de la biblioteca pública. No hay carpetas de categoría configuradas ausentes ni otras carpetas sin clasificar. Las pruebas aceptan árboles con 75 categorías y subcategorías anidadas.
- Marca aplicada a las portadas: `© TBC Our Company`, Inter Light 300, marfil, 65 %, esquina inferior derecha, margen 2,5 %. No se añadió el usuario de Instagram a la marca.
- No se añadieron originales, inventarios privados, datos EXIF de cámara ni manifiestos locales al conjunto público.

## Experiencia y protección

- Carrusel con intervalo de 3 segundos, fundido, controles táctiles accesibles, pausa al ocultar la página y respeto por `prefers-reduced-motion`.
- Las imágenes conservan el encuadre completo (`object-fit: contain`) en lugar de recortarse para llenar la pantalla.
- Se añadió una Pages Function para devolver `410` y `no-store` a las 50 rutas de objetos retirados; las piezas nuevas fuera de esa lista se sirven normalmente.
- Wrangler Pages local comprobó las 50 rutas con GET y HEAD: 50/50 devolvieron `410`; un derivado nuevo devolvió `200`.
- La purga selectiva de caché se ejecutó previamente para esas 50 URL. La comprobación de origen muestra que al menos una URL antigua del dominio raíz aún da `200`; www da `404`. La función nueva todavía no está en producción. La protección persistente requiere publicar este candidato.

## Pruebas

- `npm test`: 88/88 pruebas pasaron.
- `npm run check`: 85 archivos, 0 errores, 0 advertencias.
- `npm run build`: 15 páginas; 44 archivos estáticos; 3.854.431 bytes en la compilación final. El control de Pages Free aceptó los límites locales.
- `npm run test:browser`: Chromium local verificó página, archivo, cuatro portadas, autoplay, controles, comportamiento sin JavaScript y estados de catálogo. No se realizó prueba física en iPhone/Safari.
- Pruebas del CMS dinámico: 5/5 pasaron, incluidos descubrimiento, subcategorías, 75 categorías, rechazo de traversal/enlaces simbólicos y escritura privada con respaldo y auditoría.
- Catálogo en producción consultado al final: `tbcourcompany.com` y `www.tbcourcompany.com` devolvieron HTTP 200 con 0 piezas.
- `/galeria/` respondió `410` en ambos dominios. Una URL antigua de objeto consultada respondió `200` en el raíz y `404` en www.
- Preview desplegada y verificada en `https://257b6aef.tbcourcompany.pages.dev` (alias `https://tbc-cms-dinamico.tbcourcompany.pages.dev`): catálogo 200 con 4 piezas, 8/8 derivados 200, portada con 4 slides y controles, perfil 200, y 50/50 objetos retirados 410. Esta Preview no afecta producción.

## Cuotas comprobadas

- Cloudflare Pages API: 22 despliegues TBC y 1 despliegue de otro proyecto en enero de 2027; total de cuenta observado: 23/500.
- Workers Builds API: historiales de los 4 Workers legibles; 18 compilaciones registradas en enero y 18 minutos redondeados a partir de sus intervalos de ejecución, frente al límite publicado de 3.000 minutos.
- No se activó facturación ni se incurrió en coste adicional.

## Servicios locales

- `tbc-agents.service`: activo; 32 registros en la cola, 30 agentes en modo activo, Photo Optimization detenido y Website Publishing pausado. La salud del supervisor muestra presión de RAM/swap; ambos estados se conservaron y no se reactivaron.
- `tbc-control-center.service`: activo; HTTP local `200` en `127.0.0.1:4783`.
- `tbc-plug.timer`: habilitado para la sincronización periódica.
- El estado de Tailscale no se modificó en esta fase.

## GitHub y pendientes

- La rama `tbc-cms-dinamico` parte del `main` actualizado e integra los cuatro commits del perfil, la protección Worker y el candidato de portadas. El worktree de integración está limpio en el último commit comprobado.
- El worktree original `tbc-plug-and-publish` conserva íntegros sus cambios previos; no se hizo push ni se alteró ese worktree.
- PR #28 se fusionó en `main` como `461ddc2e0f66685258a65dd342e6f9ea16965a15`; los dos CI de GitHub y Workers Builds pasaron en el SHA final de la rama.
- El despliegue Pages que inició el merge falló al compilar la Function porque el bundler de Cloudflare no acepta importaciones JSON con `with { type: "json" }`. La producción permaneció en el deployment anterior y el catálogo siguió vacío. La causa quedó corregida localmente mediante un módulo JavaScript compartido; `npm run check`, `npm run build`, 88 pruebas y compilación local con Wrangler pasaron.
- Quedan pendientes publicar y validar la corrección de Pages, un despliegue de producción satisfactorio y verificar individualmente las 4 portadas en los dos dominios.
- No se han declarado operativos individualmente los 32 agentes. La cola informa sus estados agregados, y los controles de software prueban componentes concretos.

## Recuperación

Los originales continúan en su ubicación fuente y no se modificaron. Para revertir el candidato basta con revertir el commit de integración; la ruta de recuperación no requiere restaurar ni tocar originales. La función Pages protege las rutas retiradas con `410` y no depende del Worker que conserva las rutas heredadas.
