# TBC OUR COMPANY · Informe de implementación

## Continuación Creative Studio V3.0 · 2027-01-01

El estado actualizado de Creative Studio está en [TBC-CREATIVE-STUDIO-REPORT.md](../TBC-CREATIVE-STUDIO-REPORT.md) y el checkpoint estructurado en [TBC-CREATIVE-STUDIO-STATE.json](../TBC-CREATIVE-STUDIO-STATE.json). Evidencia de esta fase: `media:plan --full` terminó en `ok` sin mutar catálogo; `npm test` pasó 84/84; las pruebas Python del procesador y de revisión pasaron 12/12 y 2/2; Playwright Chromium comprobó selección/revisión móvil emulada sin enviar una aprobación real; HTTP local y HTTPS privado Tailscale respondieron correctamente.

La generación de crédito/marca quedó idempotente y aislada: 60 variantes privadas, todas con revisión requerida y ninguna publicada. Se corrigió además el import local de `worker` para pruebas directas de `creative_media.py`. La contabilidad de derechos y la decisión editorial siguen independientes. Esta nota no certifica Safari físico, publicación, push, CI, merge ni despliegue. Los módulos de audio, color avanzado, efectos, IA visual, herramientas editoriales completas y capacidades externas permanecen parciales o pendientes según el informe de estado.

En esta fase no hubo actividad de subagentes ni coste externo. La rama candidata conservó el cambio local de `origin/main` que introdujo los siete iconos SVG sociales. En el checkpoint previo al cierre, la sincronización quedaba condicionada a `pages:prepush`, revisión del staging y CI; el cierre siguiente registra la integración completada. No debe incluirse ningún medio o estado privado.

**Cierre de integración:** `pages:prepush` pasó con el SHA exacto del catálogo sin cambios. PR #25 (`11af573`) superó CI y los checks de Preview, y se fusionó como `1989b368`. Pages producción devolvió `success` para ese SHA; apex y `www` dieron 200. El primer build de Workers falló por faltar el pin de catálogo en la configuración de producción; se respaldó esa configuración, se agregó solo el pin exacto del catálogo existente y un build manual posterior terminó `success`. El check original de fallo se conserva como evidencia; el build manual exitoso no expone su commit hash. Detalle y límites en el informe enlazado.

## Auditoría independiente y preparación de producción · 21 de diciembre de 2026

**Versión vigente** en `agentes-tbcweb`. Se auditó la base `5061ed6` y se integraron las [correcciones c0d3b7c](https://github.com/Liquenson/tbcourcompany/commit/c0d3b7c76a13c1fd7ab4293bc825b6874d171ff6). La [guía operativa](../scripts/README-tbc-media.md) especifica los controles. R2 permanece desactivado. No se contrató ningún servicio ni se habilitó facturación.

| Responsable | Resultado |
| --- | --- |
| Agente independiente de Seguridad, DevOps y Negocio | Reprodujo decisiones contradictorias, fechas ambiguas y exposición de datos por URL al faltar JavaScript. Segunda revisión de permisos y cuotas, 19 pruebas focalizadas superadas. Detectó extensiones e informes pendientes de filtrar, que corrigió el coordinador. |
| Agente independiente de Multimedia, Fotografía y Vídeo | Verificó los SHA de 41 copias públicas y los 45 derivados, los respaldos y 99 saltos de reproducción. Corrigió la revalidación de rutas de la fuente y el destino privado tras inventariar. Verificó altas sintéticas y 19 pruebas focalizadas. |
| Agente independiente de Interfaz, Diseño, QA, Rendimiento y SEO | Corrigió envío nativo del formulario, foco del menú, contraste, zoom, filtros en horizontal y pausa de vídeos. Superó 20 giros simulados tras reproducir una incidencia intermitente. Revisó cuatro fichas con y sin JavaScript y la navegación a seis anchos entre 320 y 1440 px. |
| Coordinador | Integró los cambios y reforzó límites, permisos, Windows, CI y cabeceras. Repitió la validación completa, contrastó los originales y comprobó el rechazo de la publicación. Revisión propia de la integración. |

### Evidencia de aceptación local

- **Verificado**. Siete fases de `npm run orchestrate -- --media` y 40/40 pruebas de Node, sin omisiones. Auditoría npm sin vulnerabilidades notificadas. Astro sin errores, avisos ni sugerencias. Navegación con Chromium y axe sin incidencias en las vistas evaluadas. Salida normal con 131 archivos, 210.210.552 bytes y máximo individual de 24.998.662 bytes. Portada y archivo a 390 × 844 con movimiento reducido, 2.632 y 926 KiB de recursos al segundo, sin vídeos iniciales.
- **Verificado**. La tarea de Windows ejecutó el plan a las 12:26:37 CET y pasó la prueba manual a las 12:29:36. El plan completo y el escaneo final concuerdan con los 50 originales de referencia. Se reutilizaron 45 derivados y quedaron cinco RAW en revisión. `media:auto` devolvió `private` y `media:publish` bloqueó por falta de aprobaciones. Ninguna pieza nueva en Git.
- **Verificado en simulación**. Un cambio de bytes tras compilar, una autorización revocada durante la consulta remota o una cuota ausente, caducada o insuficiente impiden enviar el lote. Se mantienen los 30 minutos de agrupación y las 24 horas entre confirmaciones. Los reintentos comprueban también referencias remotas, presupuesto de Git y vigencia del permiso.
- **Verificado**. Tras el commit de código, 740.781.165 bytes de blobs únicos frente al presupuesto de 900.000.000. El control de software revisa los commits intermedios. El repositorio es público y la caché preexistente de Actions ocupaba 376.784.616 bytes. CI usa Ubuntu estándar sin guardar nuevas cachés npm. Véanse las [cuotas de GitHub](https://docs.github.com/en/billing/concepts/product-billing/github-actions), [Pages](https://developers.cloudflare.com/pages/platform/limits/) y [Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/limits-and-pricing/).
- **Bloqueado** para confirmar el saldo agregado de Cloudflare por falta de acceso administrativo de lectura. El presupuesto para lotes emplea el consumo declarado por el responsable en la autorización privada. La medición de archivos es independiente de ese saldo.
- **Sin ejecutar**. Lanzamiento y publicación de obras nuevas, sujetos a permiso expreso. La simulación periódica sigue en `plan`. Los 17 MP4 públicos tienen pista de audio y carecen de pistas de subtítulos integradas. Una pista de audio alcanza como máximo −90 dB o menos. El equipo editorial debe valorar qué sonido necesita transcripción o subtítulos y revisar los textos alternativos. No se certifica accesibilidad completa ni se han probado lectores de pantalla o dispositivos físicos.

La evidencia de [Actions](https://github.com/Liquenson/tbcourcompany/actions?query=branch%3Aagentes-tbcweb) y la [Preview](https://agentes-tbcweb.tbcourcompany.pages.dev/) debe corresponder al último SHA enviado, incluido este informe.

---

## GitHub y Cloudflare Pages · 21 de diciembre de 2026

**Validación inicial** en `agentes-tbcweb`. Se recuperaron los 21 archivos modificados y 8 nuevos que habían quedado en local sobre `6604e5c`. La [implementación 4725f1f](https://github.com/Liquenson/tbcourcompany/commit/4725f1f67fb9bde02d3c085c687081212b6dd3e8) sustituye la operación con R2. Consulta la [guía operativa](../scripts/README-tbc-media.md). Las referencias posteriores a R2 y a lanzamientos anteriores son históricas.

Codex realizó la integración y la revisión propia bajo el perfil de coordinación. Los perfiles de medios, foto, vídeo, seguridad, operaciones, interfaz, QA, accesibilidad, rendimiento y SEO guiaron las comprobaciones. No hubo revisión independiente en esta entrega. Las decisiones editoriales y de derechos corresponden al estudio.

### Resultados locales

| Control | Estado y evidencia |
| --- | --- |
| Integridad | **Verificado**. Plan completo, dos escaneos completos y contraste con el respaldo previo. Coinciden rutas, fechas, tamaños y SHA-256 de 50 originales, 5.546.127.103 bytes. Cero altas, bajas, cambios o duplicados. |
| Catálogo público | **Verificado**. Huella conjunta de las 41 rutas y sus bytes en public y dist. Se conservan 15 y 9 fotografías, 9 y 8 vídeos en vertical y horizontal respectivamente. El catálogo adicional está vacío. El cambio no contiene archivos multimedia. |
| Caché privada | **Verificado**. 29 fotos y 16 vídeos con sus 45 miniaturas, 258.854.492 bytes. Reutilización 45/45, decodificación completa, proporciones, metadatos, AAC, H.264 y faststart. Diferencia máxima de duración entre pistas de 38 ms. Cinco RAW apartados. Las 31 similitudes y una coincidencia temporal adicional requieren criterio humano. |
| Windows | **Verificado**. Prueba de la tarea y ejecución programada a las 12:11:37 CET con código 0, siguiente a las 12:26:36. Simulación incremental en `plan`, sin cambio de acción. Sincronización privada manual satisfactoria. |
| Envío automático | **Verificado en simulación**. Espera de 30 minutos por lote estable, separación de 24 horas desde la confirmación, respaldo, comprobación del árbol Git y recuperación tras cortes de copia, compilación, índice, commit y respuesta remota. No se repitió el push ya aceptado. |
| Publicación real de medios | **Bloqueado**. Sin decisiones editoriales ni autorización del lote. La ejecución manual de `media:auto` devolvió `private` y la proyección manual bloqueó con `MISSING_APPROVALS`. La tarea periódica no prepara ni envía piezas. |
| Software | **Verificado**. Node 26.14.0, npm 12.2.3. Las 28 pruebas recuperadas pasaron. Tras incorporar tres regresiones, 31/31 sin omisiones. Seis fases de `npm run orchestrate -- --media` superadas. Cero vulnerabilidades notificadas, errores, avisos o sugerencias. `git fsck --full --no-dangling` correcto. |
| Interfaz | **Verificado**. Chromium 161.0.8219.4. Cuatro galerías, teclado, filtros, visor, foco y Escape, inicio, búsqueda y final de vídeo en ambas orientaciones, 24 miniaturas, 41 fichas, canónicas y mapa. Sin desbordamiento a 320, 390, 768 y 1440 px. Axe sin infracciones en las vistas evaluadas a 390 y 1440 px. |
| Equipo desconectado | **Verificado en simulación**. Se retiró la fuente sintética y se recorrió la compilación normal restringida al servidor estático, sin consulta del catálogo en el navegador. El apagado físico queda **sin ejecutar**. |
| Rendimiento | **Verificado en laboratorio**. Tres recorridos locales de la salida normal, caché fría, 390 × 844 y movimiento reducido. Recursos al segundo de la carga, sin contar el HTML, 2.631 KiB en portada y 926 KiB en archivo. Carga de 64 a 87 ms y de 39 a 43 ms respectivamente. Cero vídeos iniciales. |

### MP4 privados ajustados a Pages

| Antes en MiB | Después en MiB | Dimensiones finales |
| ---: | ---: | ---: |
| 42,644 | 24,325 | 900 × 1600 |
| 46,823 | 24,209 | 900 × 1600 |
| 52,589 | 22,882 | 720 × 1280 |
| 39,932 | 24,803 | 1920 × 1080 |

Los cuatro respaldos siguen disponibles y se verificó su SHA-256. La revisión visual, de sonido, de títulos, de subtítulos y de derechos queda pendiente del estudio. Falta revisión manual con lector de pantalla y dispositivos físicos.

### Capacidad y entrega

- **Verificado**. 44 páginas y 131 archivos, 210.208.561 bytes. Máximo público de 24.998.662 bytes. [Pages Free](https://developers.cloudflare.com/pages/platform/limits/) admite 25 MiB por recurso y 20.000 archivos. Hasta 31 lotes automáticos en un mes de 31 días, frente a 500 compilaciones compartidas. [Actions estándar en repositorio público](https://docs.github.com/en/billing/concepts/product-billing/github-actions) y [Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/limits-and-pricing/) existentes. Coste adicional previsto de infraestructura de 0 €/mes, sin activar servicios, suscripciones ni facturación.
- **Verificado**. Tras el commit de código, 740.486.267 bytes de blobs únicos alcanzables en todas las referencias locales. El límite interno es 900.000.000. El margen de 159.513.733 bytes no permite volcar toda la caché. El control detiene los lotes excesivos antes de copiar. Se requiere selección editorial y revisión periódica.
- **Bloqueado**. El diagnóstico administrativo carece de token REST de lectura y Wrangler devolvió error de autenticación 10000 en la cuenta prevista. El administrador debe contrastar el consumo total de la cuenta. Las mediciones locales no acreditan el saldo mensual.
- **Entrega**. Para el SHA que incluye el informe, consultar [Actions de la rama](https://github.com/Liquenson/tbcourcompany/actions?query=branch%3Aagentes-tbcweb), los controles de Pages y Workers y la [vista previa de rama](https://agentes-tbcweb.tbcourcompany.pages.dev/). El resultado remoto se obtiene después del push. Producción y cambios en otras ramas quedan fuera del encargo.

---

## Archivo histórico de implementaciones anteriores

20 de diciembre de 2026 · Rama [agentes-tbcweb](https://github.com/Liquenson/tbcourcompany/tree/agentes-tbcweb) · Base de la reanudación `9422cfd`

## Cierre de la reanudación

**Verificado en local.** Se recuperaron los 11 cambios y 10 archivos nuevos encontrados en el árbol, incluida la plantilla de entorno sin claves. La rama coincidía con el remoto en `9422cfd`. El examen completo con `git fsck` terminó correctamente. Se conservaron las copias estáticas, los originales y los respaldos. La ingesta sigue en simulación. No se activaron suscripciones, modificaron recursos de Cloudflare ni autorizaron medios o producción.

| Responsable efectivo | Entrega y comprobación |
| --- | --- |
| Coordinador | Integración, seguridad, operaciones S3, consultas REST y DNS, comprobación del árbol y ejecución del orquestador. Revisión propia del código y de los cambios entregados |
| Agente de medios, fotografía y vídeo | Lecturas SHA-256 independientes antes y después, validación de contenedores, rutas, caché y derivados. Pruebas sobre muestras sintéticas y lectura de la biblioteca |
| Agente de interfaz, QA, accesibilidad, rendimiento y SEO | Contrato público, navegación del vídeo, pruebas de actualización, errores, cuatro galerías y enlaces. Ensayo independiente en Chromium |
| Agente de Windows | Inspección real del programador, controles de configuración, bloqueo y parámetros. Sin reinstalación ni modificación de la tarea |

Los 16 perfiles son instrucciones. El orquestador comprueba el índice, los títulos y las secciones. Los tres agentes participaron en esta reanudación. Los informes recuperados de la etapa anterior incluían una revisión fallida y otra corregida de 45 piezas, además de las seis fases de validación satisfactorias. Se contrastaron con el código integrado.

### Evidencia actual

| Control | Estado y resultado |
| --- | --- |
| Integridad | **Verificado**. Coinciden rutas, tamaños, fechas y SHA-256 de los 50 originales antes y después. 5.546.127.103 bytes, cero bajas o duplicados. Índice de preparados sin cambios |
| Revisión y preparación | **Verificado**. `npm run media:review` valida 29 fotos y 16 vídeos, más 45 miniaturas, 348.789.846 bytes en conjunto. Decodificación completa, 74 WebP sin EXIF/XMP/IPTC y 16 MP4 H.264/AAC con faststart. 48 búsquedas correctas y diferencia de duración máxima de 39 ms. La nueva sincronización reutilizó las 45 piezas |
| Selección | **Bloqueado** para publicación. Cinco RAW horizontales con previsualización, ninguno aprobado. 31 similitudes iniciales y otra probable al alinear siete muestras de vídeo. Sin decisiones de derechos. `npm run media:publish` devuelve MISSING_APPROVALS |
| Software | **Verificado**. `npm run orchestrate -- --media` superó seis fases bajo Node 26.14.0 y npm 12.2.3. 19 pruebas Node, 0 vulnerabilidades notificadas, 0 errores, avisos o sugerencias de Astro. Dos compilaciones de 44 páginas incluida la restauración de la normal |
| Privacidad | **Verificado**. Ningún SHA de los 50 originales ni de los 90 objetos privados aparece entre los 128 archivos de dist. Sin URL de ensayo ni rutas privadas en los textos compilados. Git excluye el estado local |
| Integración S3 local | **Verificado** con SDK y servidor HTTP de prueba. Fallos antes del JSON, recuperación, integridad remota, bajas, interrupción, reintento, conflicto 412, respuesta perdida y catálogo desaparecido. Se rechazan cuentas ajenas y otro bucket. Verificación de lectura REST simulada con datos ficticios |
| Chromium 161.0.8219.4 | **Verificado**. Filtros, carruseles, pausa, visor, teclado, ambos formatos de vídeo con rangos simulados, 41 fichas canónicas y 24 miniaturas. Alta aprobada sintética sin modificar src ni dist. El catálogo sigue disponible con la fuente desconectada. Sin almacén funciona la selección estática |
| Accesibilidad y rendimiento | **Verificado** en emulación. Sin desbordamiento a 320, 390, 768 y 1440 px. Axe sin infracciones a 390 y 1440 px. Con movimiento reducido a 390 px, las dos pasadas dinámicas midieron 2.631 y 926 KiB, 69–73 y 52–59 ms para portada y archivo, sin peticiones iniciales de vídeo. **Sin ejecutar** en dispositivos físicos o con lector de pantalla |
| Windows | **Verificado**. Una tarea interactiva limitada en modo plan cada 15 minutos, sin solapamiento, límite de 12 minutos y dos reintentos a intervalos de dos minutos. ShellCheck y prueba de bloqueo superados. Ejecución automática observada a las 23:26:37 CET, código 0, dryRun activo y 45 reutilizables. Requiere sesión iniciada y alimentación de red |

### Cloudflare y entrega

- **Verificado** en la base `9422cfd`. Actions, Pages y Workers Builds finalizaron satisfactoriamente. Los controles identifican el proyecto y Worker `tbcourcompany` en la cuenta prevista y muestran una vista previa para la rama. El dominio, www y la [vista previa de rama](https://agentes-tbcweb.tbcourcompany.pages.dev/) devolvieron HTTP 200. Las consultas A, AAAA y CNAME de `media.tbcourcompany.com` devolvieron NXDOMAIN.
- **Bloqueado**. Wrangler solo enumeró otra cuenta. Las solicitudes GET de la cuenta y zona previstas, Pages, registros DNS y listado R2 devolvieron 403. No se puede inferir si hay suscripción, bucket o permisos de escritura. Falta acceso REST de lectura de la cuenta correcta y el par de claves S3 específico del bucket. No se ha certificado el destino efectivo de producción ni el consumo acumulado.
- **Sin ejecutar**. Creación de recursos, conexión DNS, escritura o comprobación de CORS y rangos en R2 real, publicación de medios y despliegue de producción. Siguen a cargo de administración y del responsable editorial según la [guía de activación y recuperación](../scripts/README-tbc-media.md).
- **Coste estimado**. Los 0,349 GB de derivados suponen 0 USD adicionales mensuales si quedan cuotas gratuitas de R2 Standard. Una primera carga de los 90 objetos más el catálogo implicaría 91 PUT sin reintentos. El plan de Windows no llama a R2. Aplican las [tarifas y redondeos por unidad de Cloudflare](https://developers.cloudflare.com/r2/pricing/). No es una comprobación de factura.

### Cambios de arquitectura

- [419e9fd](https://github.com/Liquenson/tbcourcompany/commit/419e9fd) restringe campos, origen, identidad y tamaño del catálogo y conserva la búsqueda nativa del reproductor.
- [449e346](https://github.com/Liquenson/tbcourcompany/commit/449e346) integra el plan de Windows, la revisión de medios, las consultas de diagnóstico y la publicación. HEAD comprueba tamaño y metadatos. GET recalcula el SHA de los bytes. El JSON se escribe al final con condición ETag o de inexistencia, y se relee antes de marcarlo como verificado. La operación atómica se limita al JSON. Las copias ya enviadas pueden ser accesibles por URL directa en un bucket público.
- El commit documental de cierre actualiza los procedimientos. Consultar [Actions de la rama](https://github.com/Liquenson/tbcourcompany/actions?query=branch%3Aagentes-tbcweb) y los controles del SHA final para el resultado posterior al push.

### Incidencia detectada en la vista previa y corrección

El primer push de esta reanudación, `e210869`, superó [GitHub Actions](https://github.com/Liquenson/tbcourcompany/actions/runs/50688516525), Pages y Workers Builds. En su [vista previa](https://6e668ded.tbcourcompany.pages.dev/) se verificaron las 41 piezas estáticas, cuatro grupos, dos carruseles fotográficos, búsqueda, visor, ambos mapas y 404. La comprobación remota de vídeo detectó una limitación de [Pages con las solicitudes de rango](https://developers.cloudflare.com/pages/configuration/serving-pages/). El servidor respondió con 200 y Chromium ofreció un intervalo de búsqueda de cero segundos. La reproducción natural podía ocultar que los saltos fallaban.

La corrección en `src/lib/video.ts` permite buscar en el MP4 estático seleccionado mediante una URL de objeto cuando el navegador carece de intervalo útil. Puede suponer una segunda descarga y hasta 25 MiB por pieza seleccionada. No modifica los enlaces públicos ni los vídeos de R2. La prueba de regresión reproduce la respuesta 200 y exige un salto al 50 % en pausa y el final en ambas orientaciones. La primera detección basada en el número de intervalos falló. Tras comprobar la duración del intervalo, pasaron `npm run orchestrate`, 19 pruebas Node, Chromium y las dos compilaciones. La medición dinámica final fue de 2.632 y 927 KiB, 68 y 46 ms respectivamente y cero peticiones iniciales de vídeo con movimiento reducido.

---

## Registro histórico de la primera implementación

Las secciones siguientes documentan el estado anterior desde `c563395` hasta `9422cfd`. Para operar la versión vigente usa el cierre superior y el manual actualizado.

### Resultado inicial

La preparación local funciona con la biblioteca real de Windows. La web consume un catálogo dinámico opcional y conserva una selección estática si la red falla. La publicación externa sigue desactivada. No se han enviado originales, derivados nuevos ni decisiones editoriales a GitHub o R2. No se ha iniciado ningún despliegue de producción, activado facturación, cambiado DNS ni registrado una tarea de Windows.

## Auditoría inicial

- La carpeta de trabajo, `origin` y la rama coincidían con GitHub. El árbol estaba limpio. El trabajo se limitó a `agentes-tbcweb`. Se conservaron las ramas locales `main` y `archivos23`, las ramas de respaldo y `public/galeria`.
- Astro 7.4.14 estático, TypeScript 6.0.3 estricto, portada, archivo, 41 rutas de detalle y 404. La portada y el archivo descubrían contenido por separado en la compilación. El archivo calculaba SHA-256 de las copias web. Se asignaba orientación por carpeta y el contador de fotos de portada indicaba 16 frente a 24 reales.
- La biblioteca web contenía 208.097.099 bytes en Git. La pieza mayor ocupaba 24.998.662 bytes. El sincronizador anterior hacía una copia de respaldo y vaciaba la galería antes de terminar el procesamiento. No se ejecutó esa versión. El antiguo generador de estructura en la raíz es un asistente de inicio y queda fuera de los nuevos flujos.
- La compilación inicial produjo 44 páginas. Faltaba la instalación local de los tipos de Node ya declarados. `astro check` comunicó cinco errores. La auditoría npm no detectó vulnerabilidades conocidas. No había una suite funcional del proyecto. CI validaba cambios a main y proyectos. El mapa del sitio solo incluía la portada.
- GitHub registraba controles satisfactorios de Cloudflare Pages, Workers Builds y CI en el SHA de partida. Pages identificaba la rama como vista previa. Wrangler configura activos estáticos desde dist y un 404. No se ejecutó el comando de despliegue. Las solicitudes HTTPS al dominio de producción y la vista previa agotaron el tiempo localmente. La comparación multimedia usa la galería versionada, sin atribuirle equivalencia con lo servido en vivo.

## Coordinación y capacidades

[AGENTS.md](../AGENTS.md) enlaza las 16 fichas de [.agents](../.agents/). El Master Orchestrator organiza alcance, permisos, dependencias, revisión e integración. Los 15 especialistas cubren dirección creativa, activos, fotografía, vídeo, experiencia, frontend, rendimiento, infraestructura, seguridad, pruebas, SEO, edición, promoción, negocio y analítica. Cada perfil contiene instrucciones para Codex. Ninguno permanece ejecutándose como servicio de IA.

En esta sesión el coordinador se ocupó de la auditoría, los originales, la automatización, la infraestructura, la integración y la validación final. Se delegaron efectivamente tres trabajos a subagentes de Codex, la guía de perfiles, el frontend y las pruebas de navegador. No se atribuyen aprobaciones editoriales, campañas, análisis de visitantes ni revisiones de clientes a agentes inexistentes.

El programa [orchestrate.mjs](../scripts/orchestrate.mjs) comprueba rama, remoto e índice, ejecuta controles npm en serie, registra resultados y devuelve error ante fallos. El modo `--media` añade inventario y preparación local. El flujo de GitHub Actions incluye la rama y usa muestras sintéticas o ya públicas. No requiere D ni secretos de publicación.

## Biblioteca y decisiones de procesamiento

Ubuntu 22.04 en WSL2 pudo leer directamente `D:\TBC_MEDIA` mediante `/mnt/d/TBC_MEDIA`. Se comprobaron los nombres y los SHA-256 de los 50 archivos antes y después, con resultado idéntico. No se detectaron duplicados binarios dentro de la biblioteca ni dentro de la galería. Ningún original coincidía byte a byte con una copia web.

| Sección | Originales | Galería estática | Preparados | Similitudes probables |
| --- | ---: | ---: | ---: | ---: |
| Fotografía vertical | 20 | 15 | 20 | 8 |
| Fotografía horizontal | 14 | 9 | 9 | 8 |
| Vídeo vertical | 8 | 9 | 8 | 8 |
| Vídeo horizontal | 8 | 8 | 8 | 7 |
| Total | 50 | 41 | 45 | 31 |

- Origen de 5.546.127.103 bytes, con 28 PNG, un JPG, cinco ARW y 16 vídeos H.264 con audio AAC en 15 MOV y un MP4. Hay fotos de hasta 7008 px de lado mayor y vídeo Full HD y UHD en ambas orientaciones. Los vídeos suman aproximadamente 638 s. Los ARW tienen metadatos de dimensiones y orientación inventariados. Se reservan para revelado editorial.
- Hay 32 candidatos por nombre y sección. La comparación RGB de fotos y dos fotogramas por vídeo respalda 31 asociaciones como indicio. Quedan 13 fotografías procesables sin pareja, cinco RAW y un vídeo horizontal de nombre coincidente cuya muestra difiere por encima del umbral. Nueve copias web carecen de original del mismo nombre y sección. Revisar esas nueve antes de retirar cualquier selección histórica.
- Se generaron 29 WebP y 16 MP4 con 45 miniaturas, 348.789.846 bytes en conjunto. Se verificaron dimensiones, orientación, duración, H.264, audio AAC, faststart y ausencia de EXIF en WebP. La ejecución incremental reutilizó las 45 piezas. Los inventarios privados están en `.tbc-media/inventory.json`, `comparisons.json` y `prepared.json`. Los registros están en `.tbc-media/reports/`.
- Se corrigió una incompatibilidad de consulta con FFprobe 4.4.2 durante la integración. Se usa una lectura de streams y formato que incluye rotación. La prueba inicial de PowerShell sobre una ruta de red fue rechazada por la política de firma. La entrada directa de Windows a WSL funcionó para inventario y sincronización sin modificar la política.

## Diseño de publicación y recuperación

1. Windows invoca la preparación en WSL. Solo los derivados se escriben en la caché del proyecto. Cada objeto recibe una clave basada en su SHA-256. Se validan los archivos existentes antes de reutilizarlos. Los archivos nuevos o cambiados requieren aprobación explícita por hash, derivado y miniatura.
2. El SDK de S3 para JavaScript permite seleccionar objetos, consultar metadatos, reintentar peticiones y hacer [escrituras condicionales en R2](https://developers.cloudflare.com/r2/api/s3/api/). Esta elección evita incorporar Rclone para una sincronización masiva. El publicador verifica longitud y metadato de hash remoto, sin descargar el objeto de nuevo. El JSON cambia al final y queda protegido por ETag. Un fallo previo conserva el catálogo servido. Los objetos ya enviados se pueden reutilizar. Una retirada de catálogo no purga URLs.
3. Pages sirve HTML y la galería permanente. El navegador consulta el JSON HTTPS configurado, valida el esquema y permite altas o sustituciones en las cuatro secciones. Los nuevos elementos usan visor y enlace directo. Las fichas estáticas y el mapa de sitio siguen asociados a la selección incluida en la compilación. No se requiere otro Worker para este diseño.
4. Sin URL configurada se sirve la selección permanente. Tras configurar y autorizar una primera versión conectada, los siguientes cambios del catálogo se verán al volver a cargar la página, sin reconstruir el sitio. La web alojada seguirá disponible si el equipo está apagado. La ingesta se reanuda al encenderlo.

## Evidencia de validación local

| Comprobación | Resultado |
| --- | --- |
| `npm run orchestrate -- --media` | Seis fases correctas con Node 26.14.0 y npm 12.2.3 |
| `npm run check` y `npm audit` | 0 errores, 0 avisos y 0 vulnerabilidades notificadas |
| `npm test` | 6 pruebas superadas, incluidos duplicados, EXIF, vídeo, caché corrupta, enlaces, permisos, interrupción y reanudación |
| SDK y publicación | Servidor HTTP local compatible con las operaciones probadas. Creación, actualización condicional y reintento sin reenviar objetos. La biblioteca real rechazó la simulación sin aprobaciones |
| Compilación final | 44 páginas, 24 miniaturas estáticas y dos mapas con 43 rutas canónicas existentes. Sin URL de prueba ni rutas privadas en dist |
| Chromium 161.0.8219.4 | Portada y archivo con catálogo de cuatro piezas de prueba, una sustitución y tres altas, JSON inválido y HTTP 503. Verificadas las 41 fichas, filtros, búsqueda, menú, visor, Escape, vídeo, carruseles y pausa |
| Responsive y accesibilidad | Sin desbordamiento de página a 320, 390, 768 y 1440 px. Axe sin infracciones en portada y archivo a 390 y 1440 px con catálogo y con alternativa estática. Se corrigieron contraste y foco. Prueba adicional de proporciones hasta 1920 px |
| Aislamiento | Git ignora el estado privado. Vite devolvió 403 en las dos lecturas del inventario de desarrollo, incluida la petición raw. No se añadieron originales ni derivados privados al índice |

La medición en Chromium local a 390 × 844, caché fría y movimiento reducido sumó transferSize de recursos un segundo después de load. La portada bajó de 42.198 a 2.631 KiB y el archivo de 41.168 a 925 KiB. Las peticiones de vídeo iniciales bajaron de 17 a cero por página. Se generaron miniaturas WebP para la selección pública y se difirió la carga de vídeo hasta su visibilidad. Estas cifras excluyen tráfico real de R2. Faltan dispositivos físicos, revisión con lector de pantalla, subtítulos y validación editorial de color y sonido.

## Costes y dependencias externas

No se han contratado servicios. La preparación local usa disco, CPU y electricidad. La proyección para una copia de los derivados es de unos 0,35 GB. El [precio oficial de R2 Standard](https://developers.cloudflare.com/r2/pricing/) incluye 10 GB-mes, un millón de operaciones A y diez millones B al mes. Con esa capacidad libre en la cuenta y ese tráfico, la estimación incremental es 0 USD al mes. La tarifa publicada para exceso de operaciones es 4,50 USD y 0,36 USD por millón respectivamente, con salida a Internet gratuita. Revisar la transición anunciada de almacenamiento de 0,015 a 0,0185 USD por GB-mes según suscripción y fecha en 2027. Las versiones históricas también consumen capacidad.

Se presupone capacidad disponible en el plan actual de Pages y GitHub Actions. No se ha consultado facturación. Los vídeos externos evitan el [límite de 25 MiB por activo de Pages](https://developers.cloudflare.com/pages/platform/limits/). El coste de dominio, el uso acumulado de la cuenta y posibles funciones adicionales quedan fuera de la estimación.

## Mantenimiento y próximos pasos

Consulta la [guía operativa](../scripts/README-tbc-media.md) para el comando de Windows, política de aprobación, configuración, reintentos y recuperación. En un checkout nuevo instala con `npm ci`, instala FFmpeg y ejecuta `npx playwright install --with-deps chromium --only-shell` antes de las pruebas. En este Ubuntu las bibliotecas NSS y NSPR del navegador se extrajeron en la caché de usuario sin cambiar paquetes del sistema.

1. Revisar las discrepancias privadas y los derechos de cada imagen, música y persona. Preparar decisiones autorizadas en approved.json. No hay piezas nuevas aprobadas.
2. Si se autoriza el servicio, confirmar cuenta, presupuesto y bucket R2, dominio, CORS y claves de objeto restringidas. La web solo necesita PUBLIC_MEDIA_CATALOG_URL. El publicador requiere R2_ACCOUNT_ID, R2_BUCKET, R2_ACCESS_KEY_ID y R2_SECRET_ACCESS_KEY fuera del repositorio.
3. Comprobar la vista previa con R2 real, caché, rangos de vídeo y la ruta efectiva de producción entre Pages y Workers. Solicitar autorización específica antes de publicar medios o desplegar. No se han modificado esos servicios.
4. Activar si se desea la tarea de preparación de Windows descrita en la guía. Mantener el control de publicación por pieza. Vigilar espacio, registros, expiración de permisos y restauración de la última lista aprobada.

## Historial de implementación

| Commit | Alcance |
| --- | --- |
| `70f57b2` | Guía y 16 perfiles |
| `6bea22f` | Ingesta, publicación controlada, automatización y pruebas de integración |
| `4288ebb` | Catálogo en cliente, rendimiento, accesibilidad, SEO, pruebas de navegador y CI |

Este informe se registra en un commit documental posterior. El [historial de la rama](https://github.com/Liquenson/tbcourcompany/commits/agentes-tbcweb/) y los controles del SHA final son la referencia para el estado remoto tras el push.

## Comprobación remota y ajuste posterior

El push de `d818f78` incluyó este informe. El SHA coincidió con el remoto. Pages y Workers Builds confirmaron sus vistas previas. En la [primera ejecución de CI](https://github.com/Liquenson/tbcourcompany/actions/runs/50645731639) pasaron tipos, auditoría y pruebas multimedia. Chromium devolvió EncodingError al pedir la decodificación de una imagen dinámica tras comprobar únicamente su ancho. Se reforzó la sincronización de la prueba de portada y visor para exigir carga completa, dimensiones positivas y decodificación correcta de la misma imagen antes de continuar. Un recurso inválido sigue haciendo fallar la prueba. El estado del último commit se consulta en [GitHub Actions](https://github.com/Liquenson/tbcourcompany/actions?query=branch%3Aagentes-tbcweb).

## Plug & Publish local · 2026-12-30

Sobre la base `1694ca1c1b30b71e3480868982fae6bca41659de`, la rama `tbc-plug-and-publish` incorpora un catálogo SQLite privado y una cola de derivados con temporizador de usuario. La biblioteca consulta los derechos DAM desde Control Center en modo de solo lectura. Ningún registro de la cola se transfiere al publicador. El inventario inicial detectó 25 entradas y cero apariciones duplicadas. Véase [el informe de pruebas y recuperación](../TBC-PLUG-AND-PUBLISH-REPORT.md). Cambios locales sin commit de implementación ni push.

### Identidad artística local

La migración 3 incorpora créditos heredados y excepciones por SHA-256, separados de los permisos de uso. La biblioteca y Copyright Center comparten la identidad y las plantillas de borrador. Se verificaron 25 originales intactos y cuatro marcas sobre derivados privados. Las pruebas móviles son emuladas. El [informe técnico](../TBC-PLUG-AND-PUBLISH-REPORT.md) describe la operación y la validación. Cambios locales sin commit.

## TBC Agent Center · 30 de diciembre de 2026

La rama local `tbc-plug-and-publish` incorpora un registro de 32 tareas ejecutables, una cola SQLite y un único supervisor de usuario. Los 16 perfiles de trabajo anteriores se conservan como guías. El temporizador de ingesta ahora solicita el escaneo mediante una extensión de la unidad y el panel privado admite controles de operador en `/agents/manage`. La revisión de permisos sigue siendo independiente de los créditos. Las comprobaciones de Pages vuelven a exigir evidencias válidas por SHA en sus pruebas. Consulte el [informe de ejecución, límites y recuperación](../TBC-AGENT-CENTER-REPORT.md). La referencia al cambio se puede localizar con `git log -1 -- scripts/agents/supervisor.py`.
