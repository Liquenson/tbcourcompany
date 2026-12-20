# Operación del archivo TBC

## Preparación

Desde Ubuntu en WSL2, usa la rama `agentes-tbcweb`, Node 24 actualizado o la versión 26 probada, npm, FFmpeg con libx264 y libwebp, FFprobe y flock. Instala el árbol bloqueado con `npm ci` en un checkout nuevo. El flujo requiere los nombres de carpeta exactos de [scan.mjs](media/scan.mjs). No coloques el proyecto ni su caché en D. El programa solo lee los originales de `D:\TBC_MEDIA`.

| Operación | Resultado local |
| --- | --- |
| `npm run media:plan` | Simula diferencias, verifica objetos y escribe solo informes. Con `--full` recalcula los SHA de entrada |
| `npm run media:scan -- --full` | Recalcula SHA-256 y metadatos de origen y copias estáticas |
| `npm run media:compare` | Compara por sección, con muestras RGB de 32 × 32 y dos fotogramas por vídeo |
| `npm run media:sync` | Actualiza inventario, deriva archivos nuevos y verifica la caché existente |
| `npm run media:review` | Tras sync y compare, recalcula SHA, decodifica y revisa proporciones, metadatos, audio, faststart y previsualizaciones RAW |
| `npm run media:publish` | Solo prepara el catálogo aprobado. Falla si faltan decisiones |
| `npm run orchestrate -- --media` | Valida software, inventario y derivados locales sin publicar |

El script anterior `bash scripts/sync-tbc-media.sh` ahora llama a la sincronización privada. No vacía la galería. Las carpetas actuales son imprescindibles para evitar confundir un montaje ausente con una biblioteca vacía. Las subcarpetas se leen recursivamente. Las rutas enlazadas se rechazan. La comprobación incremental usa tamaño y fecha de modificación. Ejecuta `--full` tras restaurar copias o si una herramienta conserva esos valores. La preparación de publicación siempre vuelve a calcular los hashes.

## Resultados privados

Todo queda en `.tbc-media/`, excluido de Git, del servidor de desarrollo y de la salida estática. No sirvas esta carpeta por HTTP ni la subas entera al bucket. Guarda sus decisiones y registros en un respaldo privado fuera de D.

- `inventory.json` incluye originales, copias web locales y candidatos por nombre. Los hashes de archivos recodificados suelen cambiar. `comparisons.json` indica el vecino visual más próximo de la misma sección. El umbral de revisión es una diferencia absoluta media menor de 6 en RGB de 8 bits y menos de un segundo de diferencia en duración. Ninguno de estos criterios otorga derechos.
- `prepared.json` enumera las piezas procesadas y sus claves en `objects/`. Sharp autoorienta y limita el lado mayor a 2560 px, WebP 86. FFmpeg genera MP4 H.264, audio AAC si existe, lado mayor hasta 1920 px y faststart. Cada pieza recibe una miniatura WebP de hasta 640 px. Se omiten RAW, formatos inválidos para la sección, animaciones de varias páginas, cuadrados, orientaciones incoherentes y duplicados. Un archivo corrupto puede interrumpir el lote. Revisa la causa antes de reintentar.
- `cache/` conserva referencias por perfil y SHA-256. Si cambian las reglas de exportación, incrementa el perfil en `derive.mjs` y revisa de nuevo los objetos. `work/` guarda temporales de operaciones incompletas. Las salidas válidas se renombran de forma atómica. No se purgan copias.
- `reports/` conserva resultados por ejecución. Un código distinto de cero indica bloqueo o fallo. Las lecturas y conversiones tienen reintentos limitados. Repite el comando para reutilizar objetos válidos. Un bloqueo de flock evita dos ejecuciones multimedia simultáneas mediante npm.

## Windows y preparación de un lote

La tarea `TBC Our Company - Media Plan` de Ubuntu-22.04 usa la cuenta interactiva limitada de Windows, cada 15 minutos y con alimentación de red. Ejecuta `scripts/windows-media.sh plan`. Ignora instancias simultáneas, recupera ejecuciones omitidas, limita cada una a 12 minutos y permite dos reintentos a intervalos de dos minutos. El bloqueo compartido con npm devuelve 75 en el lanzador si está ocupado. El lanzador rechaza argumentos adicionales, incluida la confirmación de R2.

Desde la raíz en WSL, `bash scripts/windows-schedule.sh status` valida la configuración y muestra la última ejecución. El modo `test` ejecuta la simulación y comprueba su resultado. Usa `install` únicamente si falta la tarea y su registro está autorizado. El modo `disable` la pausa con autorización. No reinstales sobre una configuración diferente. Revisa el código de Windows y la hora del último informe, ya que el último éxito puede ser anterior a un fallo.

1. Deposita las nuevas exportaciones en la sección que corresponda mediante el flujo editorial habitual. El operador de la ingesta solo lee D. Revisa `reports/plan.json` y `reports/last-plan.json` bajo `.tbc-media/`. La simulación nunca acepta un inventario, convierte piezas ni publica.
2. Para preparar el lote ejecuta en orden `npm run media:plan -- --full`, `npm run media:sync -- --full`, `npm run media:compare` y `npm run media:review`. Detente ante un fallo. La revisión de vídeo puede comparar siete fotogramas alineados en el tiempo. Los RAW permanecen en revisión incluso si se reconoce una previsualización.
3. Ante una baja, un cambio que deje sin fuente un derivado o un montaje ausente, consulta el informe de fallo y, si existe, `reports/blocked.json`. Comprueba el montaje y solicita al custodio la reconciliación con el respaldo. Repite el plan completo cuando la fuente vuelva a estar disponible. No vacíes índices ni sustituyas automáticamente un SHA aprobado.
4. Si el equipo se apaga, las nuevas altas quedan pendientes. Pages sirve la galería estática y, una vez habilitado, R2 conserva el catálogo publicado y los objetos.

## Aprobación editorial

Tras verificar derechos, título, metadatos, color, reproducción, audio y cartel de cada pieza, crea localmente `.tbc-media/approved.json`. Usa un array con la lista completa de piezas autorizadas para el catálogo dinámico. Copia los campos id, src y thumb de cada pieza desde prepared.json. Añade title y, solo si corresponde, la ruta codificada de la copia estática a sustituir en la galería. Ejemplo de estructura con valores incompletos a propósito.

```json
[
  {
    "id": "<SHA-256 del original>",
    "title": "Título aprobado",
    "src": "objects/<SHA-256 del derivado>.webp",
    "thumb": "objects/<SHA-256 de la miniatura>.webp",
    "replaces": "/galeria/fotografias/vertical/ejemplo.webp"
  }
]
```

Si la pieza es nueva omite replaces. Un cambio de bytes exige renovar la decisión. Un reemplazo dinámico conserva la ficha estática anterior y sus URL. No es un mecanismo para retirar obras. Revisa la simulación con `npm run media:publish`. El catálogo público proyectado solo usa identificadores de derivados, títulos, tipos, orientaciones, dimensiones, rutas de objetos y sustituciones opcionales.

## Comprobaciones de Cloudflare

Mantén las credenciales en el gestor de secretos e inyéctalas solo en el proceso que las necesite. [La plantilla](../.env.example) muestra los nombres. Los scripts leen el entorno del proceso. No copies el archivo de claves al proyecto, al programador, a Pages ni a Workers.

1. En el panel elige **Default account** con el ID oficial terminado en `b79c`. Comprueba la zona de tbcourcompany.com terminada en `9778`. Verifica el proyecto Pages `tbcourcompany`, su rama de producción, los dominios y el enrutamiento del Worker antes de decidir dónde desplegar. La rama `agentes-tbcweb` debe generar únicamente vistas previas.
2. Para el diagnóstico usa `R2_ACCOUNT_ID`, `CLOUDFLARE_ZONE_ID` y `CLOUDFLARE_API_TOKEN` con [Pages Read](https://developers.cloudflare.com/api/pages/methods/get/), [Workers R2 Storage Metadata Read](https://developers.cloudflare.com/api/r2/buckets/methods/list/), Zone Read y DNS Read acotados a esa cuenta y zona. Ejecuta `npm run cloudflare:check`. Solo hace GET. Si falta un recurso, el listado es incompleto o se deniega una consulta, devuelve fallo. Un 403 no acredita que R2 esté desactivado.
3. Revisa **R2 Object Storage → Overview**. Si pide [completar la suscripción](https://developers.cloudflare.com/r2/get-started/), detente antes del checkout hasta recibir permiso específico para activar facturación. Incluso dentro de la cuota gratuita se requiere la suscripción. Comprueba todas las jurisdicciones pertinentes y el contenido existente antes de crear nada.
4. Solo con permiso de infraestructura y si falta, selecciona **Create bucket**, nombre `tbc-media`, clase Standard y jurisdicción aprobada. Mantén el bucket privado y `r2.dev` deshabilitado. Si ya existe, verifica que esté dedicado a objetos públicos de TBC y que ninguna regla de ciclo de vida los elimine.
5. En **R2 → Overview → Account Details → API Tokens → Manage** crea, cuando esté autorizado, un [token de objetos S3](https://developers.cloudflare.com/r2/api/tokens/) restringido a `tbc-media`. Para diagnóstico basta **Object Read only**. Reserva **Object Read & Write** para el publicador autorizado. Establece caducidad y guarda Access Key ID y Secret Access Key al generarlos. No uses permisos Admin.
6. Inyecta `R2_ACCOUNT_ID`, `R2_BUCKET=tbc-media`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` y `R2_JURISDICTION` según el bucket (global por defecto, eu, us o fedramp). El SDK usa región auto y el endpoint S3 de la cuenta y jurisdicción. Ejecuta `npm run r2:check` y luego `npm run r2:check -- --remote`. El segundo lista el prefijo del catálogo y lee el JSON si existe. Deja sin probar las escrituras. Un catálogo ausente es admisible en el estreno de un bucket vacío.

## Autorización de lanzamiento

- **Infraestructura pública.** Solicita permiso para el dominio y DNS. Antes de conectarlo comprueba que cada objeto ya almacenado pueda hacerse público por URL directa. En **Settings → CORS Policy** aplica [la lista de orígenes](media/cors.example.json) para GET, HEAD y Range. En **Settings → Custom Domains → Add**, introduce `media.tbcourcompany.com`, pulsa **Continue**, comprueba el registro propuesto, confirma **Connect Domain** y espera el estado activo. La [zona debe pertenecer a la misma cuenta](https://developers.cloudflare.com/r2/buckets/public-buckets/). [CORS](https://developers.cloudflare.com/r2/buckets/cors/) regula lecturas del navegador y no garantiza privacidad.
- **Publicación de piezas.** El responsable valida derechos y vigencia, firma la lista por hash y confirma títulos y sustituciones. Ejecuta `npm run media:publish` y revisa la proyección privada. Identifica el lote mediante `sha256sum .tbc-media/approved.json`. Solicita autorización escrita para publicar ese lote en ese bucket. Verifica de nuevo el digest y solo entonces ejecuta `npm run media:publish -- --confirm-r2` desde WSL con la clave restringida. No programes este comando en Windows.
- **Preview.** Tras autorizar la configuración externa, define solo `PUBLIC_MEDIA_CATALOG_URL=https://media.tbcourcompany.com/catalog.json` en el entorno Preview de Pages. Compila la rama con `npm run build` y salida `dist`. Prueba desde `https://agentes-tbcweb.tbcourcompany.pages.dev`. Si pruebas desde otro origen, su incorporación a CORS requiere autorización. Comprueba JSON, MIME, CORS, solicitudes Range con HTTP 206, las cuatro secciones, actualización al recargar y alternativa estática. Evita cachés que prolonguen la vigencia del JSON.
- **Producción.** Solicita una autorización independiente que especifique SHA de Git, digest del lote, destino de producción confirmado, fecha y versión de retorno. Hasta entonces mantén la configuración de producción y la tarea de simulación. Tras conectar el catálogo una vez, las altas aprobadas se ven al recargar portada y archivo sin modificar código ni recompilar. No generan ficha HTML ni entrada de sitemap.

## Recuperación de publicaciones

El publicador verifica el SHA-256 local, consulta HEAD, crea solo objetos ausentes con condición de inexistencia y comprueba por GET los bytes de todos los objetos. Los objetos son inmutables y tienen un año de caché. El único cambio de visibilidad en el catálogo es el [PUT condicional](https://developers.cloudflare.com/r2/api/s3/api/) final con If-Match sobre el ETag anterior o If-None-Match en el estreno. El JSON admite 5.000 elementos y 8 MiB, con caché de 60 segundos. La atomicidad se limita a ese objeto. Una subida parcial puede dejar objetos accesibles por URL directa.

Ante un corte, conserva `reports/*-previous.json`, `*-candidate.json`, `*-verified.json` y `last-verified.json`. El candidato no confirma la publicación. Comprueba el estado remoto con el diagnóstico S3. Si se perdió la respuesta o hubo un 412, el publicador solo da por confirmado el JSON al verificar el digest remoto exacto. Si hay discrepancias, concilia primero las decisiones con el catálogo vigente. Nunca fuerces el ETag. Reintenta el lote autorizado sin reenviar objetos válidos. Si desapareció el catálogo verificado, detén las cargas y solicita recuperación desde el respaldo.

Para corregir textos, genera un lote autorizado que conserve las piezas vigentes. Una retirada, purga, cambio de hash o restauración que suprima obras requiere una operación separada y autorizada. Mantén también un respaldo privado de las decisiones y de los objetos. Un cambio del JSON no revoca accesos por URL directa ni a las copias estáticas.
