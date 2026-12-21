# TBC OUR COMPANY · Informe y registro de validación

## Auditoría final del 21 de diciembre de 2026

Tres agentes independientes revisaron seguridad, automatización, originales e interfaz. La [corrección c0d3b7c](https://github.com/Liquenson/tbcourcompany/commit/c0d3b7c76a13c1fd7ab4293bc825b6874d171ff6) pasó 40 pruebas y siete fases de validación local. Consulta el [informe vigente](docs/TBC_MULTIAGENT_IMPLEMENTATION_REPORT.md) y la [guía de cuotas y autorizaciones](scripts/README-tbc-media.md). La publicación de obras y el lanzamiento en producción siguen pendientes de permiso.

## Primera validación del 21 de diciembre de 2026

La [versión 4725f1f](https://github.com/Liquenson/tbcourcompany/commit/4725f1f67fb9bde02d3c085c687081212b6dd3e8) integra GitHub y Cloudflare Pages sin R2. La web estática conserva 41 piezas públicas y funciona sin conexión al equipo de ingesta. Los 50 originales y los respaldos se mantienen intactos. Se comprobaron cuatro MP4 optimizados en privado. No se autorizó ninguna obra nueva.

Las 31 pruebas locales pasaron. Windows continúa en simulación cada 15 minutos. La agrupación de 30 minutos y el máximo de un envío automático cada 24 horas requieren autorización del lote. Coste adicional previsto de 0 €/mes. El saldo conjunto de Cloudflare sigue pendiente de acceso de lectura.

Consulta el [informe vigente](docs/TBC_MULTIAGENT_IMPLEMENTATION_REPORT.md), la [guía operativa](scripts/README-tbc-media.md), [Actions](https://github.com/Liquenson/tbcourcompany/actions?query=branch%3Aagentes-tbcweb) y la [Preview](https://agentes-tbcweb.tbcourcompany.pages.dev/).

## Registro histórico del 20 de diciembre

Las instrucciones anteriores de activación de R2 quedan sin efecto.

**20 de diciembre de 2026 · Hora de Madrid (CET) · Rama `agentes-tbcweb`**

La versión [`610e797`](https://github.com/Liquenson/tbcourcompany/commit/610e797ab9aaffd3078276cfe1d4feed5e96a408) superó los controles de GitHub y Cloudflare. La tarea de Windows continúa en **simulación cada 15 minutos**. La cuenta de Cloudflare requiere acceso de lectura para confirmar el estado de R2. La publicación de piezas y el lanzamiento en producción siguen pendientes de autorización.

[Vista previa verificada](https://daeeb511.tbcourcompany.pages.dev/) · [Galería](https://daeeb511.tbcourcompany.pages.dev/proyectos/) · [Vista previa de rama](https://agentes-tbcweb.tbcourcompany.pages.dev/) · [Dominio público](https://tbcourcompany.com/)

## Qué se recuperó y quién lo verificó

El coordinador recuperó 11 archivos modificados y 10 nuevos, incluida la plantilla de entorno. La base local y remota coincidía en `9422cfd`. El examen de integridad de Git terminó sin errores. Se conservaron los respaldos, la galería estática y las ramas `main` y `archivos23`.

| Responsable | Trabajo realizado |
| --- | --- |
| Coordinador | Integración, controles de seguridad y publicación S3, orquestación, comprobación remota, corrección del reproductor y entrega en GitHub |
| Agente de medios, fotografía y vídeo | Lecturas independientes de integridad, decodificación, contenedores, orientación y caché |
| Agente de interfaz, QA, accesibilidad, rendimiento y SEO | Contrato del catálogo, pruebas en Chromium, navegación, reproducción, enlaces y mediciones |
| Agente de Windows | Inspección del programador, configuración, límites y exclusión de ejecuciones simultáneas |

Los 16 perfiles de trabajo se validaron como instrucciones. Participaron tres agentes especializados además del coordinador. La aprobación editorial corresponde al responsable de derechos.

## Biblioteca y conservación de originales

| Sección | Originales | Galería estática | Preparados | RAW pendientes |
| --- | ---: | ---: | ---: | ---: |
| Fotografía vertical | 20 | 15 | 20 | 0 |
| Fotografía horizontal | 14 | 9 | 9 | 5 |
| Vídeo vertical | 8 | 9 | 8 | 0 |
| Vídeo horizontal | 8 | 8 | 8 | 0 |
| **Total** | **50** | **41** | **45** | **5** |

- **Verificado**. Las dos lecturas completas de los 5.546.127.103 bytes de origen coincidieron en SHA-256, ruta, tamaño y fecha de modificación de los 50 archivos. No hubo bajas, altas ni duplicados binarios. La sincronización reutilizó las 45 piezas y conservó el índice de preparados.
- **Verificado**. Se decodificaron 29 fotografías, 16 vídeos y 45 miniaturas, con 348.789.846 bytes en conjunto. Los 74 WebP carecían de EXIF, XMP e IPTC. Los 16 MP4 usaban H.264, audio AAC y faststart. Se superaron 48 búsquedas en vídeo. La diferencia máxima de duración con el original fue de 39 ms.
- **Bloqueado para publicación**. Se detectaron 31 similitudes visuales y otra probable tras alinear siete muestras de vídeo. Las cinco previsualizaciones RAW quedaron pendientes. Ninguna coincidencia concede derechos. La simulación de publicación se detuvo correctamente con `MISSING_APPROVALS`.
- **Privacidad verificada**. Ninguno de los 50 originales ni de los 90 objetos privados coincidió por SHA-256 con los 130 archivos de la compilación final. Los inventarios, los registros detallados por pieza y las decisiones privadas permanecen en `.tbc-media/`, fuera del índice de Git.

## Registro de ejecución

Las horas corresponden al 20 de diciembre de 2026. Se conservan los resultados agregados, incluidas las incidencias y las comprobaciones posteriores.

| Hora CET | Operación | Resultado observado |
| --- | --- | --- |
| 23:21:29 | `npm run media:publish` sin confirmación | **Bloqueado** por ausencia de aprobaciones. Sin escritura en R2 |
| 23:23 | `npm run media:review` | **Verificado**. 45 piezas, 5 previsualizaciones RAW y 0 fallos |
| 23:23:53–23:24:29 | `npm run orchestrate -- --media` | **Verificado**. Las 6 fases se completaron correctamente |
| 23:26:37 | Tarea automática de Windows | **Verificado**. Código 0, simulación activa, 45 reutilizables, 5 omitidos y 0 ausencias |
| 23:27:15 | Primer envío de la reanudación | **Verificado**. GitHub confirmó `e210869`. [CI](https://github.com/Liquenson/tbcourcompany/actions/runs/50688516525), Pages y Workers Builds correctos |
| 23:28–23:29 | Reproducción en la [primera vista previa](https://6e668ded.tbcourcompany.pages.dev/) | **Fallido**. En dos MP4, la búsqueda temporal no avanzaba con respuestas HTTP 200 |
| 23:30:37–23:31:03 | Prueba de regresión | **Fallido**. Chromium anunciaba un intervalo de búsqueda cuya duración era cero |
| 23:31:21–23:31:56 | `npm run orchestrate` tras corregir el reproductor | **Verificado**. 4 fases correctas, incluida la búsqueda en pausa en ambas orientaciones |
| 23:32:17 | Segundo envío de la reanudación | **Verificado**. SHA local y remoto idénticos en `610e797` |
| 23:33–23:34 | Validación de la vista previa y controles remotos | **Verificado**. Salto al 50 % en pausa y reproducción hasta el final. Actions, Pages y Workers Builds correctos |

Al preparar este documento, el coordinador repitió la validación del software entre las 23:39:04 y las 23:39:40 CET. Se superaron las cuatro fases, con 19 pruebas correctas y dos compilaciones de 44 páginas. En esta repetición no se procesó la biblioteca.

### Duración registrada por el orquestador

| Comando | Ejecución con biblioteca | Ejecución tras la corrección del vídeo |
| --- | ---: | ---: |
| `npm audit` | 869 ms | 504 ms |
| `npm run check` | 3.391 ms | 2.929 ms |
| `npm test` | 2.983 ms | 2.851 ms |
| `npm run test:browser` | 27.386 ms | 28.509 ms |
| `npm run media:plan` | 840 ms | Sin ejecutar |
| `npm run media:sync` | 959 ms | Sin ejecutar |

## Validación de la web

| Área | Evidencia |
| --- | --- |
| Entorno | Node 26.14.0, npm 12.2.3 y Chromium 161.0.8219.4 en local. Node 24 en GitHub Actions |
| Astro y TypeScript | 44 páginas compiladas. 0 errores, 0 avisos y 0 sugerencias. Se restauró la compilación normal tras las pruebas |
| Seguridad y pruebas | 0 vulnerabilidades notificadas por npm y 19 de 19 pruebas Node superadas |
| Galerías y navegación | Cuatro grupos, carruseles, pausa, filtros, búsqueda, visor, teclado y Escape verificados. 41 fichas canónicas y 24 miniaturas |
| Accesibilidad | Sin desbordamiento a 320, 390, 768 y 1440 px. Axe sin infracciones a 390 y 1440 px en los recorridos locales |
| Catálogo dinámico | Una alta sintética aprobada apareció en portada y archivo al recargar, con código y compilación intactos. Se comprobó la desconexión de la fuente y el retorno a la galería estática al caer el almacén |
| Vista previa remota | Portada y archivo con 41 piezas estáticas, 0 dinámicas, 0 errores JavaScript y 0 infracciones de axe a 390 px. Ambos mapas devolvieron 200 y la ruta inexistente devolvió 404 |
| Pendientes | Revisión con lector de pantalla y dispositivos físicos, subtítulos, color, sonido, permisos editoriales y pruebas contra R2 real |

### Rendimiento y reproducción

Mediciones de laboratorio a 390 px, con movimiento reducido y catálogo de prueba. Se midieron los recursos un segundo después de la carga. Los valores excluyen el tráfico real de R2.

| Página | Transferencia | Carga tras la corrección | Carga al documentar | Peticiones iniciales de vídeo |
| --- | ---: | ---: | ---: | ---: |
| Portada | 2.632 KiB | 68 ms | 81 ms | 0 |
| Archivo | 927 KiB | 46 ms | 56 ms | 0 |

[Cloudflare Pages responde con HTTP 200 a las solicitudes de rango](https://developers.cloudflare.com/pages/configuration/serving-pages/). El reproductor comprueba si el navegador dispone de un intervalo útil. Si falta, prepara una URL de objeto para el MP4 estático seleccionado. Puede requerir otra descarga y hasta 25 MiB por pieza. El cambio conserva los enlaces de descarga y deja intactos los objetos de R2.

Se verificó en la vista previa final el salto al 50 % con el vídeo pausado y la reproducción hasta el final en el visor vertical y horizontal, la portada y una ficha individual.

## Automatización y recuperación

La tarea **TBC Our Company - Media Plan** usa Ubuntu-22.04 en WSL2 con la sesión interactiva de Windows y alimentación de red. Ejecuta `plan` cada 15 minutos, omite instancias simultáneas, recupera ejecuciones pendientes y tiene un límite de 12 minutos. Admite dos reintentos separados por dos minutos. El lanzador rechaza la confirmación de publicación.

Para consultar la tarea y simular el inventario desde la raíz del proyecto en WSL se dispone de estos comandos.

```bash
bash scripts/windows-schedule.sh status
npm run media:plan -- --full
```

La simulación escribe informes privados. La preparación manual utiliza `npm run media:sync -- --full`, `npm run media:compare` y `npm run media:review`, en ese orden. Una ausencia de originales o la pérdida de un hash preparado bloquea la operación afectada. Se deben conservar índices y respaldos, comprobar el montaje y repetir el plan cuando la fuente vuelva a estar disponible.

La integración local con el SDK S3 y un servidor HTTP de prueba verificó transferencias interrumpidas, reintentos, concurrencia, datos corruptos, conflicto HTTP 412 y pérdida de confirmación. El publicador comprueba por GET el SHA-256 de los objetos. Escribe `catalog.json` al final, condicionado por el ETag anterior o por la inexistencia del catálogo, y confirma su contenido antes de avanzar el registro de versión verificada.

La atomicidad cubre el JSON. En un bucket público, un objeto ya enviado puede ser accesible por URL directa aunque la transferencia del lote se interrumpa. Ante un conflicto, hay que comprobar el catálogo remoto, reconciliar las decisiones autorizadas y conservar las instantáneas privadas. No se debe forzar el ETag. Apagar el ordenador detiene la ingesta. La web estática y, una vez conectado, el último catálogo alojado en R2 siguen disponibles.

## GitHub y Cloudflare

| Commit de la reanudación | Alcance |
| --- | --- |
| [`419e9fd`](https://github.com/Liquenson/tbcourcompany/commit/419e9fd) | Validación del catálogo y navegación multimedia |
| [`449e346`](https://github.com/Liquenson/tbcourcompany/commit/449e346) | Integridad, automatización, simulación y publicación condicional |
| [`e210869`](https://github.com/Liquenson/tbcourcompany/commit/e210869) | Procedimientos e informe de implementación |
| [`610e797`](https://github.com/Liquenson/tbcourcompany/commit/610e797) | Búsqueda en MP4 estáticos cuando Pages ignora los rangos |

**Versión técnica verificada** · `610e797ab9aaffd3078276cfe1d4feed5e96a408`

| Control de esa versión | Estado |
| --- | --- |
| [GitHub Actions](https://github.com/Liquenson/tbcourcompany/actions/runs/50689051480) | Verificado · success |
| [Cloudflare Pages](https://github.com/Liquenson/tbcourcompany/runs/156412122985) | Verificado · success |
| [Cloudflare Workers Builds](https://github.com/Liquenson/tbcourcompany/runs/156411922032) | Verificado · success |

Los controles de Pages y Workers identificaron el proyecto `tbcourcompany` en la cuenta prevista y la rama de vista previa. El dominio principal y www devolvieron HTTP 200. Las consultas A, AAAA y CNAME de `media.tbcourcompany.com` devolvieron NXDOMAIN.

**Acceso administrativo bloqueado.** Wrangler solo mostraba otra cuenta. Las consultas de la cuenta y la zona previstas devolvieron HTTP 403 con código 9109. Pages, DNS y el listado de R2 devolvieron HTTP 403 con código 10000. La existencia de la suscripción y del bucket `tbc-media` sigue sin confirmar. El diagnóstico S3 se detuvo por falta de configuración. No se realizaron escrituras en R2, cambios DNS, altas de servicios, activación de facturación ni despliegues de producción.

### Coste estimado

Una copia de los derivados ocupa unos 0,349 GB. Una carga inicial de los 90 objetos más el catálogo requeriría 91 operaciones PUT sin reintentos. La simulación programada no consulta R2. La estimación incremental es **0 USD al mes** si hay cuota gratuita disponible en la cuenta.

Según las [tarifas de R2 Standard](https://developers.cloudflare.com/r2/pricing/) consultadas durante la validación, la cuota mensual incluye 10 GB-mes, un millón de operaciones A y diez millones B. Los excesos de operaciones cuestan 4,50 y 0,36 USD por millón, respectivamente. La salida a Internet es gratuita. Cloudflare anunció un cambio de 0,015 a 0,0185 USD por GB-mes en 2027 según la suscripción. Quedan sin comprobar la factura y el consumo de la cuenta.

## Pasos pendientes para el lanzamiento

1. **Administración de Cloudflare.** Seleccionar Default account, con el identificador oficial terminado en `b79c`, y la zona de tbcourcompany.com terminada en `9778`. Inyectar `R2_ACCOUNT_ID`, `CLOUDFLARE_ZONE_ID` y `CLOUDFLARE_API_TOKEN` de lectura, acotado a Pages, metadatos de R2, zona y DNS. Ejecutar `npm run cloudflare:check` y comprobar el destino de producción entre Pages y Workers.
2. **Suscripción y recursos.** Revisar R2 Object Storage → Overview. Si aparece el [proceso de contratación](https://developers.cloudflare.com/r2/get-started/), detenerse hasta obtener permiso de facturación. Comprobar los buckets existentes. Solo con autorización, crear `tbc-media` si falta, en Standard, inicialmente privado y con r2.dev deshabilitado.
3. **Credenciales S3.** En R2 → Overview → Account Details → API Tokens → Manage, generar con autorización un [token limitado al bucket](https://developers.cloudflare.com/r2/api/tokens/). Usar Object Read only para el diagnóstico y reservar Object Read & Write para la publicación aprobada. Inyectar `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_JURISDICTION`, `R2_ACCESS_KEY_ID` y `R2_SECRET_ACCESS_KEY` desde el gestor de secretos. Ejecutar `npm run r2:check` y `npm run r2:check -- --remote`.
4. **Dominio y DNS.** Confirmar que todos los objetos del bucket puedan ser públicos. Tras obtener permiso, aplicar la [configuración CORS](scripts/media/cors.example.json) y conectar [el dominio personalizado](https://developers.cloudflare.com/r2/buckets/public-buckets/) desde Settings → Custom Domains → Add → media.tbcourcompany.com → Continue → Connect Domain.
5. **Derechos y publicación.** Revisar cada pieza, título, audio, miniatura y sustitución. Preparar la lista completa privada en `.tbc-media/approved.json`. Simular con `npm run media:publish` e identificar el lote con `sha256sum .tbc-media/approved.json`. Solo tras autorización expresa para ese lote y destino, verificar de nuevo el digest y ejecutar `npm run media:publish -- --confirm-r2`. La tarea de Windows permanece en simulación.
6. **Vista previa y producción.** Tras autorizar la configuración externa, definir únicamente `PUBLIC_MEDIA_CATALOG_URL=https://media.tbcourcompany.com/catalog.json` en Preview. Comprobar CORS, MIME, caché, rangos HTTP 206 de R2, galerías, altas sin recompilar y alternativa estática. Solicitar por separado la autorización de producción con el SHA de Git, el digest del lote, el destino, la fecha y la versión de retorno.

## Documentos de referencia

- [Informe de implementación e historial anterior](docs/TBC_MULTIAGENT_IMPLEMENTATION_REPORT.md)
- [Manual de automatización, aprobación y recuperación](scripts/README-tbc-media.md)
- [Instrucciones y perfiles del proyecto](AGENTS.md)
- [Plantilla de variables sin claves](.env.example)
