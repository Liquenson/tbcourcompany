# Operación del archivo TBC con GitHub y Cloudflare Pages

## Anexo 2027 · infraestructura multimedia estática

El candidato `tbc-free-media-infrastructure-2027` mantiene Pages para el sitio y añade el Worker assets-only `tbcourcompany-media`. Los recursos WebP se copian desde el catálogo público ya validado, se guardan localmente fuera de Git y se publican por Wrangler; futuras compilaciones de Pages no borran esa versión de assets. La página puede leer el catálogo desde el hostname exacto de `workers.dev` o desde `media.tbcourcompany.com` si DNS se habilita con permisos limitados. El preflight interno restringe cada archivo a 24 MiB y el despliegue a 16.000 archivos.

Cloudflare indica que las solicitudes de Workers Static Assets coincidentes se sirven sin ejecutar el Worker y son gratuitas, pero su política de entrega prohíbe usar la red de Free para entregar vídeo. El staging y el control de Pages rechazan MP4, MOV y HLS con `VIDEO_DELIVERY_BLOCKED_ON_FREE`; FFmpeg puede preparar una copia local para revisión, pero no se despliega vídeo a Cloudflare mientras el coste autorizado sea 0 €. La respuesta estática observada a `Range` fue 200 sin `Content-Range`; no se promete reproducción Safari de MP4 en este servicio.

Comandos de la infraestructura:

```sh
npm run media:worker:stage
npm run media:worker:check
npm run media:worker:deploy
```

El despliegue se bloquea por `flock`, no acepta originales ni rutas no listadas y verifica SHA-256 de objetos WebP. No vacía el almacén local ni borra objetos viejos de forma automática. Mantén la rama candidata separada hasta que sus pruebas, GitHub Preview y revisión del coordinator sean satisfactorias.

Astro incorpora la selección durante la compilación. Pages sirve HTML, fichas, mapas, fotos y vídeos incluso con el equipo de ingesta apagado. Para incorporar cambios hay que volver a compilar. El repositorio y las vistas previas son públicos. La rama permitida es `tbc-plug-and-publish`. El coste adicional previsto es 0 €/mes, sin R2, medios de pago, facturación, Git LFS ni servicios nuevos. Las antiguas instrucciones de R2 quedan sin efecto. Las pruebas heredadas de S3 usan dobles o un servidor de bucle local.

## Preparación

Desde Ubuntu en WSL2, usa la rama `tbc-plug-and-publish`, Node 24 actualizado o la versión 26 probada, npm, FFmpeg con libx264 y libwebp, FFprobe y flock. Instala el árbol bloqueado con `npm ci` en un checkout nuevo. El flujo requiere los nombres de carpeta exactos de [scan.mjs](media/scan.mjs). No coloques el proyecto ni su caché en D. El programa solo lee los originales de `D:\TBC_MEDIA`.

| Operación | Resultado local |
| --- | --- |
| `npm run media:plan` | Simula diferencias, verifica objetos y escribe solo informes. Con `--full` recalcula los SHA de entrada |
| `npm run media:scan -- --full` | Recalcula SHA-256 y metadatos de origen y copias estáticas |
| `npm run media:compare` | Compara por sección, con muestras RGB de 32 × 32 y dos fotogramas por vídeo |
| `npm run media:sync` | Actualiza inventario, deriva archivos nuevos y verifica la caché existente |
| `npm run media:review` | Tras sync y compare, recalcula SHA, decodifica y revisa proporciones, metadatos, audio, faststart y previsualizaciones RAW |
| `npm run media:publish` | Solo prepara el catálogo aprobado. Falla si faltan decisiones |
| `npm run media:auto` | Sin autorización solo prepara derivados privados. Con autorización válida puede crear un commit y enviarlo a la rama de Preview |
| `npm run pages:history` | Mide el historial local disponible y el margen del presupuesto interno |
| `npm run pages:prepush` | Comprueba un envío de software tras compilar y hacer commit. No envía nada |
| `npm run build` | Comprueba public, compila y comprueba dist. `npm run pages:check` repite el control sobre dist |
| `npm run orchestrate -- --media` | Valida software, inventario y derivados locales sin publicar |

El script anterior `bash scripts/sync-tbc-media.sh` ahora llama a la sincronización privada. No vacía la galería. Las carpetas actuales son imprescindibles para evitar confundir un montaje ausente con una biblioteca vacía. Las subcarpetas se leen recursivamente. Las rutas enlazadas se rechazan. La comprobación incremental usa tamaño y fecha de modificación. Ejecuta `--full` tras restaurar copias o si una herramienta conserva esos valores. La preparación de publicación siempre vuelve a calcular los hashes.

## Resultados privados

Todo queda en `.tbc-media/`, excluido de Git, del servidor de desarrollo y de la salida estática. No sirvas esta carpeta por HTTP ni la incluyas en Git. Guarda sus decisiones y registros en un respaldo privado fuera de D.

- `inventory.json` incluye originales, copias web locales y candidatos por nombre. Los hashes de archivos recodificados suelen cambiar. `comparisons.json` indica el vecino visual más próximo de la misma sección. El umbral de revisión es una diferencia absoluta media menor de 6 en RGB de 8 bits y menos de un segundo de diferencia en duración. Ninguno de estos criterios otorga derechos.
- `prepared.json` enumera las piezas procesadas y sus claves en `objects/`. Sharp autoorienta y limita el lado mayor a 2560 px, WebP 86. FFmpeg genera MP4 H.264, audio AAC si existe, lado mayor hasta 1920 px y faststart. Cada pieza recibe una miniatura WebP de hasta 640 px. Se omiten RAW, formatos inválidos para la sección, animaciones de varias páginas, cuadrados, orientaciones incoherentes y duplicados. Un archivo corrupto puede interrumpir el lote. Revisa la causa antes de reintentar.
- `cache/` conserva referencias por perfil y SHA-256. Si cambian las reglas de exportación, incrementa el perfil en `derive.mjs` y revisa de nuevo los objetos. `work/` guarda temporales de operaciones incompletas. Las salidas válidas se renombran de forma atómica. No se purgan copias.
- `reports/` conserva resultados por ejecución. Un código distinto de cero indica bloqueo o fallo. Las lecturas y conversiones tienen reintentos limitados. Repite el comando para reutilizar objetos válidos. Un bloqueo de flock evita dos ejecuciones multimedia simultáneas mediante npm.

## Windows y preparación de un lote

La tarea `TBC Our Company - Media Plan` de Ubuntu-22.04 usa la cuenta interactiva limitada de Windows, cada 15 minutos y con alimentación de red. Ejecuta `scripts/windows-media.sh plan`. Ignora instancias simultáneas, recupera ejecuciones omitidas, limita cada una a 12 minutos y permite dos reintentos a intervalos de dos minutos. El bloqueo compartido con npm devuelve 75 en el lanzador si está ocupado. El lanzador rechaza argumentos adicionales, incluida la confirmación de R2.

Desde la raíz en WSL, `bash scripts/windows-schedule.sh status` valida la configuración y muestra la última ejecución. El modo `test` solo se ejecuta en `plan` y comprueba su resultado. Si la acción programada es `auto`, se detiene antes de iniciar la tarea. Usa `install` únicamente si falta la tarea y su registro está autorizado. El modo `disable` la pausa con autorización. No reinstales sobre una configuración diferente. Revisa el código de Windows y la hora del último informe, ya que el último éxito puede ser anterior a un fallo.

1. Deposita las nuevas exportaciones en la sección que corresponda mediante el flujo editorial habitual. El operador de la ingesta solo lee D. Revisa `reports/plan.json` y `reports/last-plan.json` bajo `.tbc-media/`. La simulación nunca acepta un inventario, convierte piezas ni publica.
2. Para preparar el lote ejecuta en orden `npm run media:plan -- --full`, `npm run media:sync -- --full`, `npm run media:compare` y `npm run media:review`. Detente ante un fallo. La revisión de vídeo puede comparar siete fotogramas alineados en el tiempo. Los RAW permanecen en revisión incluso si se reconoce una previsualización.
3. Ante una baja, un cambio que deje sin fuente un derivado o un montaje ausente, consulta el informe de fallo y, si existe, `reports/blocked.json`. Comprueba el montaje y solicita al custodio la reconciliación con el respaldo. Repite el plan completo cuando la fuente vuelva a estar disponible. No vacíes índices ni sustituyas automáticamente un SHA aprobado.
4. Si el equipo se apaga, las nuevas altas quedan pendientes. Pages continúa sirviendo el último despliegue correcto. Al recuperar el equipo, comprueba el montaje y la hora del último plan.

## Aprobación editorial

Tras verificar derechos, título, metadatos, color, reproducción, audio y cartel de cada pieza, crea localmente `.tbc-media/approved.json`. Usa un array con la lista completa de piezas autorizadas para el catálogo estático. Copia los campos id, src y thumb de cada pieza desde prepared.json. Añade title y, solo si corresponde, la ruta codificada de la copia estática a sustituir en la galería. Ejemplo de estructura con valores incompletos a propósito.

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

El esquema solo admite los campos del ejemplo. Las decisiones negativas, revocaciones, fechas o notas libres dentro de una entrada bloquean el lote. Conserva los justificantes por separado. Si la pieza es nueva omite replaces. Un cambio de bytes exige renovar la decisión. Una sustitución explícita conserva la URL de la ficha y el archivo público anterior. La nueva versión queda visible en la ficha al compilar. No es un mecanismo para retirar obras. Revisa la simulación con `npm run media:publish`. El catálogo público proyectado solo usa identificadores de derivados, títulos, tipos, orientaciones, dimensiones, rutas de objetos y sustituciones opcionales.

## Lote para Preview

La autorización para enviar código no permite publicar obras. El coordinador necesita autorización expresa para cada SHA, título, uso de imagen y sonido, sustitución y difusión en GitHub público y Preview. Conserva la evidencia fuera de Git. Los archivos de control locales se confían al operador de la cuenta y no constituyen una firma digital.

1. Comprueba `git status -sb`, la rama, las URL de lectura y escritura de origin y el SHA de `git ls-remote origin refs/heads/tbc-plug-and-publish`. Debe coincidir con `git rev-parse HEAD`. Revisa la proyección privada de `reports/pages-candidate.json` y la capacidad con `npm run pages:history`.
2. Solo con permiso de envío, registra en `.tbc-media/pages-release.json` el canal, la rama, el commit completo de partida, el resultado de `sha256sum .tbc-media/approved.json` y la caducidad ISO en UTC. Registra también el consumo agregado de la cuenta que muestra Cloudflare para el mes en curso. Usa números enteros en `pagesBuilds` y `workersMinutes`, redondeando los minutos hacia arriba e incluyendo las compilaciones ya comprometidas. La hora `checkedAt` debe estar dentro de las últimas 24 horas y del mismo mes UTC. Las fechas admiten segundos y, opcionalmente, tres dígitos de milisegundos. Nunca copies secretos ni datos de pago. El ejemplo es deliberadamente inválido.

```json
{
  "channel": "github-pages-preview",
  "branch": "tbc-plug-and-publish",
  "base": "<40 caracteres hexadecimales>",
  "approvedSha256": "<64 caracteres hexadecimales>",
  "expiresAt": "<fecha y hora ISO terminada en Z>",
  "quota": {
    "checkedAt": "<fecha de la lectura ISO terminada en Z>",
    "pagesBuilds": "<entero del panel>",
    "workersMinutes": "<entero del panel>"
  }
}
```

3. Mantén Windows en `plan`. Cada cuarto de hora detecta diferencias y comprueba la caché. El modo `auto` requiere una decisión operativa independiente para programarlo. Si se autoriza el cambio, `bash scripts/windows-schedule.sh auto` guarda una copia XML privada y comprueba la tarea antes de cambiar la acción. El modo `plan` del mismo script permite volver a la simulación. Comprueba después `status` y el último informe. La ejecución manual de `npm run media:auto` también puede enviar un lote autorizado.
4. La primera detección de una autorización inicia 30 minutos de espera. Cambiar la lista o la base reinicia la espera. El envío exige otra ejecución al vencer el plazo, SHA recalculados, autorización vigente y 24 horas desde el último envío automático confirmado. Los intentos sin cambios no generan commits. Los pushes manuales de software son independientes. El límite se aplica a una única instalación con reloj correcto e historial privado conservado.
5. El coordinador comprueba en el SHA exacto los controles de Actions, Pages y Workers Builds. Compara la URL única con la [Preview de rama](https://tbc-plug-and-publish.tbcourcompany.pages.dev/). Tras compilar, `node tests/static-site.mjs` prueba la salida normal con Chromium local. Añadir como argumento el identificador de ocho caracteres de Pages ejecuta ese recorrido contra la Preview. No se admiten dominios de producción. El diagnóstico opcional `npm run cloudflare:check` hace GET de la zona y del proyecto en Default account con Pages Read y Zone Read, usando solo los nombres de [.env.example](../.env.example). La falta de permiso deja pendiente la comprobación administrativa.

## Controles antes del envío

Para un cambio de código, ejecuta `npm run orchestrate`, crea los commits revisados y ejecuta `npm run pages:prepush` con el árbol limpio antes de enviar exclusivamente `tbc-plug-and-publish`. El comando comprueba el historial de todos los commits salientes, incluidas incorporaciones de medios que desaparezcan en el último commit. Rechaza cambios en las galerías, formatos de ingesta, variables de entorno privadas, informes JSON públicos y blobs nuevos mayores de 25 MiB. Vuelve a verificar la salida estática. Esta comprobación es local y no intercepta un push manual que omita el comando. Las piezas solo se tramitan mediante el flujo de autorización.

El envío automático exige capacidad para una compilación de Pages y hasta 20 minutos de Workers Builds. Sin la lectura de cuota, si caduca o falta margen, la preparación sigue siendo privada. El control usa los valores declarados en la autorización y no reserva capacidad en Cloudflare. Antes del push se vuelven a verificar los originales aprobados, el permiso, el destino y el historial, incluso tras una interrupción. Los límites agregados pueden cambiar por otras actividades de la cuenta.

## Límites y recuperación

- El [plan gratuito de Pages](https://developers.cloudflare.com/pages/platform/limits/) admite 20.000 archivos y 25 MiB por recurso, una compilación concurrente, 20 minutos por compilación y 500 al mes. El catálogo admite 5.000 entradas y 8 MiB. Se verifican el SHA de los objetos, la huella conjunta de las 41 rutas y copias de partida y el contenido de public y dist. Un MP4 que exceda 25 MiB se genera desde el original con H.264 en dos pasadas, objetivo de 24 MiB, reserva de 128 kbit/s si lleva audio y lado mayor de hasta 1920, 1600 o 1280 px. Si no cabe o el presupuesto es insuficiente queda bloqueado. Verifica la calidad visual antes de autorizar.
- Un lote cada 24 horas supone hasta 31 compilaciones automáticas en un mes de 31 días. Cuenta también otras ramas, proyectos, reintentos y cambios de código. La integración existente de [Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/limits-and-pricing/) dispone de 3.000 minutos mensuales en Free. [Actions](https://docs.github.com/en/billing/concepts/product-billing/github-actions) usa el ejecutor estándar de Ubuntu en un repositorio público. La tarea de CI solo corre si el repositorio es público y limita cada ejecución a 15 minutos. No persiste las credenciales de checkout, no crea cachés npm ni publica artefactos. Revisa el consumo agregado antes de habilitar envíos. Ante falta de capacidad, mantén la preparación privada y aplaza el lote.
- El presupuesto interno de 900.000.000 bytes suma blobs únicos sin comprimir de todas las referencias locales y, antes de copiar, los nuevos objetos y el catálogo. El control de envío incluye también las ramas y etiquetas de origin. Rechaza clones superficiales y referencias remotas que no pueda medir en la copia local. El valor puede diferir del tamaño remoto o en disco. [GitHub](https://docs.github.com/en/repositories/working-with-files/managing-large-files/about-large-files-on-github) recomienda mantenerse por debajo de 1 GB y bloquea archivos de más de 100 MiB. Si falta margen, revisa la selección con el responsable. No reescribas la historia ni elimines respaldos.
- En caso de corte conserva en privado los archivos de `reports/`. `pages-queue.json` registra la espera, `pages-before-*.json` conserva el catálogo anterior y `pages-transaction.json` identifica el lote y el árbol preparado. Solo `pages-sent.json` confirma el SHA remoto de Git. La aceptación del despliegue requiere verificar Pages aparte.
- Reanuda el mismo lote autorizado con `media:auto`. Se verifican las copias existentes y se completan las pendientes. Un corte antes de confirmar el commit permite recuperarlo por su árbol y padre. Si se perdió la respuesta de GitHub se consulta el SHA remoto antes de repetir el push. Ante divergencias, caducidad, cambios ajenos o datos dañados, conserva el estado y solicita conciliación. No fuerces el envío. Eliminar una ficha no retira copias del historial ni de vistas previas anteriores.
