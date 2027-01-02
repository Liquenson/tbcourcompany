# TBC Free Media Infrastructure 2027 · checkpoint de implementación

Fecha: 2027-01-02. Rama candidata local: `tbc-free-media-infrastructure-2027`, creada sobre `origin/main` en `3f7b12c4c160c770b5c032fe96b0ce46e34d960d`.

## Resultado

**Parcial, no finalizado.** Se desplegó el servicio estático separado `tbcourcompany-media` y se verificaron las cuatro fotografías que ya estaban en el catálogo público. Pages no se desplegó y la web de producción no cambió. No se procesaron los demás originales. Los vídeos no se pueden distribuir desde Cloudflare Free conforme a su política vigente; quedan fuera del despliegue bajo el presupuesto de 0 €.

## Arquitectura implementada

```text
TBCOURCOMPANY_MEDIA (lectura local)
        │ inventario SHA-256 privado
        ▼
.tbc-media/ (privado, fuera de Git y del servidor)
        │ derivados WebP aprobados y validados
        ▼
workers/tbcourcompany-media/public (espejo local, ignorado por Git)
        │ Wrangler · assets-only · objetos por hash
        ▼
https://tbcourcompany-media.liquenson-cloud.workers.dev
        ▲
        └── Pages puede leer el catálogo en navegador; mantiene sus fichas locales si falla la lectura.
```

El proyecto Pages existente permanece separado. El Worker no tiene código de ejecución ni bindings: las peticiones coincidentes son estáticas. El staging actual copia únicamente objetos del catálogo público ya existente, y conserva objetos previos sin eliminarlos. El catálogo Worker enumera las mismas cuatro fotos ya públicas; el código de la rama solo habilita la lectura externa para los dominios exactos autorizados y no añade fotografías duplicadas a las fichas compiladas.

Se añadieron `scripts/media/worker-stage.mjs`, `worker-assets-check.mjs`, `worker-deploy.mjs`, configuración `workers/tbcourcompany-media/wrangler.jsonc`, cabeceras estáticas, comandos npm y pruebas. Los derivados, el catálogo generado y el manifiesto detallado permanecen fuera del índice Git. El check interno limita despliegues a 16.000 archivos y 24 MiB por recurso, rechaza enlaces y formatos originales, valida SHA-256 y bloquea explícitamente MP4/MOV/HLS.

## Inventario real del directorio oficial

Verificado recursivamente el 2027-01-02, lectura solamente:

| Medida | Resultado |
|---|---:|
| Rutas multimedia | 80 |
| Fotografías | 64 |
| Vídeos MOV/MP4 candidatos | 16 |
| Bytes totales de originales | 3.886.892.900 (3,89 GB decimales; 3,62 GiB) |
| SHA-256 únicos | 68 |
| Grupos duplicados | 10 (8 de fotos y 2 de vídeo) |
| Apariciones redundantes | 12 (10 de fotos y 2 de vídeo) |
| Obras únicas | 54 fotos y 14 vídeos |
| Archivos auxiliares macOS ignorados | 17 |
| Carpetas de categoría bajo la raíz | 32; 8 con contenido y 24 vacías |
| Enlaces simbólicos observados | 0 |

El inventario detallado con rutas y SHA-256 se guardó localmente en `.tbc-media/reports/source-inventory-2027-01-02.json`, con permisos 0600 dentro de un directorio 0700. No se añadió a Git ni a este informe. No se volvió a leer ni escribir en originales para la publicación: el Worker recibió solo copias WebP que ya formaban parte del catálogo público.

## Cloudflare, cuotas y coste

- `npm run cloudflare:check`: **verificado**. La zona de TBC aparece vinculada y activa; el proyecto Pages existe y tiene rama de producción configurada.
- API de suscripciones: aparecen planes de zona Free. Workers Free es el uso predeterminado documentado; el listado visible pasó de cuatro a cinco Workers después de retirar el Worker de prueba mal nombrado. El servicio definitivo está presente.
- Pages API: dos proyectos visibles; 31 filas de despliegue de TBC y una de otro proyecto en enero de 2027. Son filas de despliegue visibles, no un medidor completo de intentos fallidos. El límite oficial documentado es 500 builds Pages mensuales Free. No se inició un build Pages en esta intervención.
- Workers Static Assets: Cloudflare documenta solicitudes estáticas gratuitas e ilimitadas y sin coste adicional de almacenamiento. Límites Free documentados: 20.000 activos por versión y 25 MiB por archivo. El preflight del proyecto aplica los límites internos más conservadores indicados arriba.
- Workers ejecutables Free: la documentación lista 100.000 solicitudes al día y 10 ms de CPU por invocación. Esta implementación es assets-only, por lo que las solicitudes de fotos no invocan el script.
- Workers Builds: el límite oficial consultado es 3.000 minutos al mes. El endpoint de uso intentado no está disponible con el endpoint/token actual (HTTP 404). Esta intervención desplegó con Wrangler directamente y no inició un build de Workers Builds; no se afirma un total mensual de minutos de la cuenta.
- Coste adicional de esta intervención: **0 €**. No se activaron R2, Stream, Images, facturación ni planes pagos.
- `media.tbcourcompany.com`: no se configuró. El token REST de lectura devolvió HTTP 403, error 10000, para DNS. `workers.dev` es funcional. Para un hostname propio hace falta un token limitado a la zona TBC con permisos DNS Read y DNS Edit, o una sesión autorizada de Wrangler con ese alcance.

Límites oficiales: [Workers Static Assets: billing and limitations](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/), [Workers limits](https://developers.cloudflare.com/workers/platform/limits/), [Pages limits](https://developers.cloudflare.com/pages/platform/limits/) y [Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/limits-and-pricing/).

## Vídeo: bloqueo de política en plan Free

Cloudflare indica que desde Free, Pro y Business no se debe usar su red para entregar bits de vídeo; si detecta ese uso puede redirigir el contenido o tomar otras medidas. Stream es la vía recomendada de vídeo bajo demanda y Stream Delivery es Enterprise. HLS sigue siendo entrega de vídeo, por lo que segmentarlo no elimina la restricción. Esos productos no son compatibles con el coste máximo de 0 € y están excluidos por la orden del propietario.

El preflight de Workers y el catálogo público de Pages ahora bloquean MP4/MOV/HLS en la infraestructura Free. Los 16 originales siguen locales y sin modificar; 14 SHA únicos quedan pendientes de una vía de publicación sin coste cuya licencia permita expresamente entregar vídeo. El Worker estático responde `200` al encabezado `Range`, sin `Content-Range` ni `Accept-Ranges`; no se promete reproducción Safari de MP4. No se subió ningún vídeo.

Política de Cloudflare: [Delivering videos with Cloudflare](https://developers.cloudflare.com/fundamentals/reference/policies-compliances/delivering-videos-with-cloudflare/) y [Developer Platform service-specific terms](https://www.cloudflare.com/service-specific-terms-developer-platform/).

## Despliegues y prueba HTTP

Se ejecutó primero un despliegue sintético para comprobar Wrangler. Se detectó el nombre mal escrito, se desplegó el nombre correcto y se retiró únicamente el Worker de prueba mal nombrado.

- Worker definitivo: `https://tbcourcompany-media.liquenson-cloud.workers.dev`
- Versión comprobada: `21ca6f9f-56c5-48b3-aaa5-27c757113518`
- Cuatro fotos del catálogo existente y ocho objetos WebP (foto más miniatura): 3.248.814 bytes.
- Catálogo: HTTP 200, JSON, CORS `*`, `Cache-Control: public, max-age=60, must-revalidate`.
- Ocho objetos comprobados individualmente: HTTP 200, `image/webp`, SHA-256 igual al hash del nombre, caché `public, max-age=31536000, immutable`.
- Ruta ausente: HTTP 404.
- `Range: bytes=0-4` en un activo de prueba devolvió HTTP 200 con el objeto completo, sin respuesta parcial.
- No se modificó ni se desplegó Cloudflare Pages; producción continúa en el estado del checkpoint indicado por el propietario.

## Pruebas y estado

- `npm test`: **97/97 superadas**, 0 fallos, duración aproximada 43,3 s; incluye bloqueos de MP4/HLS, rutas privadas, SHA y catálogo.
- `npm run check` con SHA exacto `34d821ecce5198935503f91078ca1ad6a334ad81b6b2b4d6bb89f16b392b534e` aprobado para el catálogo público no modificado: Astro revisó 90 archivos, 0 errores, 0 avisos, 0 pistas.
- `npm run build` con el mismo SHA: **15 páginas**, 44 archivos, 3.850.841 bytes, máximo 1.042.126 bytes; el control Pages encontró cuatro fichas ya públicas y no incorporó obras candidatas. La primera llamada sin la aprobación efímera falló de forma segura con `MEDIA_APPROVAL_REQUIRED`; al repetir con el SHA exacto pasó.
- `npm run test:browser`: superado con Chromium 159.0.8154.112. El recorrido cubrió rutas `/` y `/proyectos/`, catálogo local/remoto sintético, desconexión del origen, degradación sin almacén, accesibilidad axe y viewports emulados de 320, 390, 768 y 1440 px. Los recorridos no emitieron solicitudes de vídeo. Son emulaciones de navegador, no pruebas en dispositivos físicos.
- El recorrido browser volvió a compilar el sitio y confirmó el límite Pages: 44 archivos y 3.850.841 bytes.
- Wrangler `deploy --dry-run` y despliegue real assets-only: superados.
- Integridad origen: una pasada recursiva completa SHA-256; no se ejecutó una segunda pasada innecesaria y no hubo operaciones de escritura sobre originales.
- Servicios de usuario observados: `tbc-agents.service` y `tbc-control-center.service` activos; `tbc-plug.timer` activo y esperando, siguiente disparo mostrado a 11:56:19 WET. Esto confirma el timer, no que la cola de publicación autónoma esté completando altas.
- Estado SQLite observado en la instalación: 32 registros; 31 en modo activo y 1 pausado (agente 17). Agente 07: última ejecución `done`, 46 derivados comprobados y 0 generados. Agente 08: última ejecución `done`, 0 vídeos corregidos y 0 candidatos privados procesados. Agente 10: última ejecución fallida (`ValueError`). Agente 17: pausado, tarea en cola. Hay 12 tareas más recientes en cola, 19 completadas y 1 fallida. No se atribuye capacidad operativa a un registro solo por estar en modo activo; no se recuperó 17 ni se modificó la instalación.
- Revisión final de recursos: `balanced`, CPU package 66 °C, GPU edge 54 °C, RAM disponible 3.543.704 kB, swap libre 328 kB; PSI memory avg10 `some/full=0.00/0.00`. No se inició trabajo multimedia pesado.
- `npm run pages:history`: historial Git alcanzable 892.156.523 bytes frente al tope preventivo interno 900.000.000; quedan 7.843.477 bytes. No se deben añadir derivados binarios al historial.
- Consultas HTTP actuales: catálogos de `tbcourcompany.com`, `www.tbcourcompany.com` y el Worker respondieron 200; tamaños 1.816 bytes. Esto verifica solo el catálogo de cuatro fotos, no publica ni valida los 80 candidatos.
- Wrangler `deploy --dry-run` y despliegue real assets-only: superados.
- Integridad origen: se generó una pasada completa SHA-256; no se ejecutó una segunda pasada innecesaria y no hubo operaciones de escritura sobre originales.
- Worker agent; IAM/roles; automación cada 15 minutos; enlaces en producción Pages: no se modificaron ni se declaran verificados en esta fase.

## Ramas, publicación pendiente y recuperación

La rama local candidata parte de `origin/main` en el checkpoint antes citado. Conserva intactos los worktrees Adaptive Hero y Control Center. Todavía no hay commit, push, PR ni despliegue Pages de este candidato. No hay materiales privados ni derivados nuevos de los 80 candidatos en Git.

Para verificar la rama:

```sh
npm run test
TBC_PAGES_APPROVED_CATALOG_SHA256=<huella exacta del catálogo público actual> npm run check
npm run test:browser
npm run media:worker:check
npm run pages:history
```

Para añadir fotos, primero ejecutar la cadena privada y derechos existente, revisar cada derivado y catálogo, producir sus WebP autorizados y conservar el espejo completo de activos local; luego ejecutar `npm run media:worker:stage`, `media:worker:check` y `media:worker:deploy`. Cada hash publicado debe tener derechos/aprobación del flujo privado vigente. No copiar carpetas originales al Worker.

No añadir vídeos ni HLS a Pages o al Worker de Cloudflare mientras se mantenga el plan Free y 0 €. La recuperación del Worker estático es un nuevo `wrangler deploy` desde `workers/tbcourcompany-media` usando el espejo local verificado. La versión anterior conserva el catálogo actual si un despliegue nuevo falla; Pages sigue sirviendo la web con independencia de Ubuntu.

Pendiente: procesar y validar las 54 fotos únicas (sin alterar originales), revisar derechos/derivados de las 14 obras únicas de vídeo y encontrar una vía de entrega gratuita cuya licencia admita vídeo; auditar capacidades individuales de los 32 agentes y corregir DAM/17 en su instalación controlada; integrar Preview/Pages solo si se resuelve el bloqueo de producto y el margen Git; configurar hostname propio solo con permisos mínimos DNS; recuperar el medidor exacto de Workers Builds. No se ejecutó Pages Preview, PR, push, merge ni despliegue Pages.

## Cierre de esta intervención

La rama `tbc-free-media-infrastructure-2027` permanece local, basada en `origin/main` SHA `3f7b12c4c160c770b5c032fe96b0ce46e34d960d`, y ahora contiene el commit `eff065e13cf8664f5522106bf45d9ff1498e875d` (`Add free static media Worker infrastructure`). `npm run pages:history` tras el commit informó 892.283.610 bytes de historial alcanzable y 7.716.390 bytes de margen al tope preventivo interno. No se hizo push ni Pages Preview/PR/deploy. El Worker assets-only sí fue desplegado como servicio separado. Los otros worktrees no se modificaron. Se preservó el catálogo de producción de cuatro fotos. La entrega de vídeos queda bloqueada explícitamente por política de Cloudflare Free; no se subieron MOV/MP4 ni segmentos HLS.

## Intervención fotográfica prioritaria · checkpoint con pausa térmica

- Rama y dos commits anteriores preservados; los cambios actuales siguen sin commit. Estado de fuente: 97 archivos detectados; 64 rutas fotográficas válidas, 54 SHA fotográficos únicos, 16 rutas de vídeo válidas/14 SHA y 17 auxiliares ignorados. Los duplicados fotográficos conservan las categorías de todas sus rutas. Inventario anterior estaba desactualizado por 69.632 bytes; el recuento nuevo proviene de lectura recursiva estable en dos muestras separadas por cinco segundos y no encontró enlaces simbólicos.
- `npm test`: 98/98; `npm run check` con `TBC_PAGES_APPROVED_CATALOG_SHA256` igual al SHA del catálogo local vigente: 0 errores/advertencias. Sin autorización exacta, el check falla cerrado con `MEDIA_APPROVAL_REQUIRED`, como se espera.
- Los primeros 36/54 derivados fotográficos privados fueron generados por tandas de cuatro, con Sharp concurrencia 1 y prioridad CPU/E/S reducida. Cada salida se registró después de revisar límites térmicos, MemAvailable y PSI. A 87 °C el guard monitor interrumpió la tanda vigente. No hay transcodificación de vídeo ni cambios de originales. Resultado pendiente, no publicado. Los derivados permanecen bajo `.tbc-media/`, fuera de Git.
- Estado al checkpoint: 18 fotografías únicas pendientes. Reanudación solo después de enfriamiento sostenido (objetivo ≤75 °C durante 60 s), `MemAvailable` ≥1 GiB y PSI de memoria bajo. La última temperatura medida al corte fue 87 °C; los anteriores 84–86 °C fueron puntuales. No forzar swap ni tocar servicios globales.
- La autorización privada existente incluye 97 hashes con 56 retirados; 16 SHA fotográficos presentes están en ese conjunto retirado. La orden actual autoriza expresamente las fotos válidas presentes. Antes de staging público hay que registrar una autorización de reactivación limitada a los SHA de este inventario fresco; no cambiar derechos comerciales ni derechos de terceros fuera del ámbito web declarado. La base de datos privada actual no se ha modificado.
- No se ejecutó stage/deploy del Worker ni Pages, no hubo push/PR/merge y producción continúa con cuatro fotos. La etapa de publicación debe continuar tras validar el manifiesto SHA, agua visible sin duplicación, categorías, cuotas y persistencia. Los vídeos no se publican en esta intervención.

### Continuación de derivados y límites térmicos (15:10 WET)

- Se reanudó tras enfriamiento; las tandas de cuatro volvieron a alcanzar el límite CPU de 87 °C y el monitor envió SIGINT. Los checkpoints válidos avanzaron a 42/54. A partir de ahí el lote se redujo a un archivo, con 30 s de enfriamiento observado bajo 75 °C entre operaciones. Resultado: 54/54 derivados WebP y miniaturas privados preparados; 0 derivados de vídeo; 0 originales escritos.
- `media:verify-originals` volvió a leer los 97 registros y confirmó igualdad de SHA-256, tamaños y mtime: `unchangedSha256AndStat=true`, 85 SHA de registro incluyendo auxiliares, antes de publicar. Las 64 rutas fotográficas válidas conservan 54 SHA únicos; los 16 vídeos válidos conservan 14 SHA únicos y permanecen fuera del lote.
- El registro local de publicación web de las 54 fotos está creado en modo 0600, vinculado a inventario anterior y sin autorización comercial. La verificación final de originales actualizó el hash del inventario, por lo que habrá que renovar el evento privado contra ese inventario definitivo antes de stage. No se publicó ni se escribió en el catálogo local/Worker.
- Cloudflare REST con las credenciales locales existentes: zona activa y Pages presente. Consulta real de despliegues con `per_page=25`: 31 filas visibles en enero, de las que 20 indicaban producción; límite oficial Pages Free consultado 500 builds/mes, pero la lista no cuenta builds fallidos. Un intento con 100 filas fue rechazado por `8000024`; se corrigió al máximo oficial 25. Workers Static Assets Free: 20.000 activos por versión, 25 MiB por recurso, peticiones estáticas gratuitas/ilimitadas y almacenamiento sin coste extra. `media.tbcourcompany.com` no se necesita. No se hizo deploy.
- Se añadió `worker-stage-photos.mjs` con grant privado por SHA, unión de categorías, `aboutOnly` para Sobre nosotros, preservación del catálogo existente y verificación content-addressed. Se añadió QC fotográfico técnico incremental. El comparador full de fotos elevó CPU de 79 a 87 °C en 37 s y fue interrumpido por el monitor sin persistir resultados; no se repetirá como lote monolítico. No se afirma comparación visual humana.
- Siguiente: actualizar grant, revisar los 54 outputs con QC técnico incremental cuando el host esté térmicamente disponible, ejecutar Worker asset preflight, build/browser/CI, revisar Git por margen, integrar con PR y desplegar Pages antes de sustituir el catálogo del Worker para que el cliente acepte orientación cuadrada y categorías. Verificar cada objeto HTTP en Worker y ambos dominios.

## Checkpoint de publicación fotográfica reanudada (2027-01-02, 15:40 WET)

### Estado real del lote

- Fuente: directorio multimedia oficial del propietario (ruta privada, no publicada). Inventario vigente: 64 rutas fotográficas válidas, 54 SHA fotográficos únicos; 16 rutas de vídeo / 14 SHA únicos, fuera de esta intervención; 17 auxiliares ignorados. Derivados WebP y miniaturas de las 54 fotos existen en el estado privado y pasaron revisión técnica 54/54. La relectura SHA verificó los originales sin cambios. No se repitió revelado ni se reprocesaron los derivados.
- Autorización de publicación web de fotos presente en archivo privado 0600, asociada al SHA del inventario y categorías de cada obra. No habilita vídeo ni licencia comercial. El catálogo Worker local se encuentra preparado con 50 piezas nuevas; cuatro piezas coincidentes por muestreo 32×32 se mantienen en el catálogo Pages actual y no se duplican en el Worker. El muestreo igual a distancia 0 no equivale a prueba del SHA original ni revisión artística humana.
- No se ha desplegado este lote durante este checkpoint. Producción puede continuar en cuatro fotografías hasta completar CI, Preview, push, integración y despliegues. El criterio de todas las fotos visibles no está satisfecho todavía.

### Validaciones de esta reanudación

- `npm test`: 100/100, 0 fallos.
- `npm run check` con catálogo aprobado por SHA `1e92cf83483b871e952bdd914cfde71b51417d730fe9e20ef3a8f23609c4eab8`: 96 archivos, 0 errores/advertencias/pistas.
- `npm run build` con ese SHA: correcto; 15 páginas, 45 archivos, 3.857.032 bytes, máximo 1.042.126 bytes. Cuatro fichas Pages preservadas.
- `npm run test:browser`: Chromium 159.0.8154.112 superó catálogo estático, carga dinámica sintética, catálogo inválido, caída y recuperación, selector/galería, axe y viewports emulados 320, 390, 768 y 1440 px. No hubo descargas de vídeo. Las pruebas no fueron en dispositivos físicos.
- `npm run media:worker:check`: 110 activos, 33.463.317 bytes; ningún archivo supera 24 MiB internos y todos los nombres hash se validan.
- `npm run media:worker:stage` con el catálogo corto de Pages se bloqueó como esperado con `WORKER_CATALOG_REMOVAL_BLOCKED`; esto verifica que un despliegue no quite las 50 piezas actualmente staged en el Worker.
- `npm run cloudflare:check`: zona activa y Pages existente.
- API Pages con paginación de máximo 25: 112 despliegues visibles en historial retenido; 31 filas fechadas en enero de 2027. Cloudflare documenta 500 builds por mes Free, pero el listado de deployment rows no expone builds fallidos ni representa el contador contractual completo. No se inventa el saldo exacto.
- Documentación actual consultada: Pages Free admite hasta 20.000 archivos y 25 MiB por archivo; Worker Free Static Assets admite 20.000 archivos por versión y 25 MiB por archivo. Cloudflare documenta que las solicitudes de activos estáticos son gratuitas e ilimitadas y el almacenamiento no añade coste. El despliegue proyectado queda muy por debajo de límites internos y oficiales; coste adicional previsto 0 €.

### Correcciones y estado Git

- Se ajustaron pruebas del catálogo al grupo cuadrado y a las cuatro fotos estáticas preservadas; se actualizaron las pruebas de integración para contar correctamente el contenido estático base y el lote sintético.
- El guard de CI se amplió al branch candidato, orientaciones cuadradas y metadatos de categoría/`aboutOnly`, manteniendo el SHA exacto para autorizar el catálogo público.
- Rama local `tbc-free-media-infrastructure-2027`, base `origin/main` SHA `3f7b12c4c160c770b5c032fe96b0ce46e34d960d`, conserva los commits `eff065e13cf8664f5522106bf45d9ff1498e875d` y `12d380880586d2e424a7062972667e856f071d0a`. La suite pasa, pero los cambios de esta reanudación siguen locales y sin commit al registrar este texto. Push, PR/Preview, merge, despliegue Pages y despliegue Worker quedan pendientes.
- No se añadieron vídeos, secretos, inventarios privados ni binarios al historial Git. No se activaron R2, facturación, Images o Stream.

### Siguiente paso seguro

Revisar el diff completo, actualizar el historial privado, crear un commit de código/catálogo aprobado (sin binarios), ejecutar `pages:prepush` desde checkout limpio, push a la rama candidata, verificar CI y Preview. Solo con esos controles verdes integrar a `main`, desplegar Pages y Worker preservando el catálogo previo. Luego hacer GET/HEAD individual de 54 fuentes y miniaturas en ambos dominios, comprobar categorías y el estado del autor, registrar hashes/resultados y hacer rollback si alguna pieza no responde.
