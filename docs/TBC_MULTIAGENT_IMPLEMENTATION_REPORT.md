# TBC OUR COMPANY · Informe de implementación

20 de diciembre de 2026 · Rama [agentes-tbcweb](https://github.com/Liquenson/tbcourcompany/tree/agentes-tbcweb) · Base `c563395`

## Resultado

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
