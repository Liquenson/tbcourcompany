# Operación del archivo TBC

## Preparación

Desde Ubuntu en WSL2, usa la rama `agentes-tbcweb`, Node 24 actualizado o la versión 26 probada, npm, FFmpeg con libx264 y libwebp, FFprobe y flock. Instala el árbol bloqueado con `npm ci` en un checkout nuevo. El flujo requiere los nombres de carpeta exactos de [scan.mjs](media/scan.mjs). No coloques el proyecto ni su caché en D. El programa solo lee los originales de `D:\TBC_MEDIA`.

| Operación | Resultado local |
| --- | --- |
| `npm run media:scan -- --full` | Recalcula SHA-256 y metadatos de origen y copias estáticas |
| `npm run media:compare` | Compara por sección, con muestras RGB de 32 × 32 y dos fotogramas por vídeo |
| `npm run media:sync` | Actualiza inventario, deriva archivos nuevos y verifica la caché existente |
| `npm run media:publish` | Solo prepara el catálogo aprobado. Falla si faltan decisiones |
| `npm run orchestrate -- --media` | Valida software, inventario y derivados locales sin publicar |

El script anterior `bash scripts/sync-tbc-media.sh` ahora llama a la sincronización privada. No vacía la galería. Las carpetas actuales son imprescindibles para evitar confundir un montaje ausente con una biblioteca vacía. Las subcarpetas se leen recursivamente. Las rutas enlazadas se rechazan. La comprobación incremental usa tamaño y fecha de modificación. Ejecuta `--full` tras restaurar copias o si una herramienta conserva esos valores. La preparación de publicación siempre vuelve a calcular los hashes.

## Resultados privados

Todo queda en `.tbc-media/`, excluido de Git, del servidor de desarrollo y de la salida estática. No sirvas esta carpeta por HTTP ni la subas entera al bucket. Guarda sus decisiones y registros en un respaldo privado fuera de D.

- `inventory.json` incluye originales, copias web locales y candidatos por nombre. Los hashes de archivos recodificados suelen cambiar. `comparisons.json` indica el vecino visual más próximo de la misma sección. El umbral de revisión es una diferencia absoluta media menor de 6 en RGB de 8 bits y menos de un segundo de diferencia en duración. Ninguno de estos criterios otorga derechos.
- `prepared.json` enumera las piezas procesadas y sus claves en `objects/`. Sharp autoorienta y limita el lado mayor a 2560 px, WebP 86. FFmpeg genera MP4 H.264, audio AAC si existe, lado mayor hasta 1920 px y faststart. Cada pieza recibe una miniatura WebP de hasta 640 px. Se omiten RAW, formatos inválidos para la sección, animaciones de varias páginas, cuadrados, orientaciones incoherentes y duplicados. Un archivo corrupto puede interrumpir el lote. Revisa la causa antes de reintentar.
- `cache/` conserva referencias por perfil y SHA-256. Si cambian las reglas de exportación, incrementa el perfil en `derive.mjs` y revisa de nuevo los objetos. `work/` guarda temporales de operaciones incompletas. Las salidas válidas se renombran de forma atómica. No se purgan copias.
- `reports/` conserva resultados por ejecución. Un código distinto de cero indica bloqueo o fallo. Las lecturas y conversiones tienen reintentos limitados. Repite el comando para reutilizar objetos válidos. Un bloqueo de flock evita dos ejecuciones multimedia simultáneas mediante npm.

## Windows

Desde PowerShell o el Programador de tareas, ejecuta el programa `wsl.exe` con los siguientes argumentos desde la cuenta propietaria de Ubuntu.

```text
--distribution Ubuntu-22.04 --cd /home/liquenson/workspace/tbcourcompany --exec bash scripts/windows-media.sh sync
```

Como opción de operación, programa el comando cada 15 minutos, sin instancias paralelas, con reintento tras un error y ejecución al recuperar una tarea omitida. No se ha registrado ninguna tarea. La configuración actual deja todo lo nuevo en revisión. `scan` y `compare` son modos adicionales y `publish` en este lanzador solo genera una simulación. Si D no se monta, comprueba la unidad en Windows y la configuración de automontaje de WSL. Mantén detenida la ingesta hasta recuperar el acceso de lectura. La web sigue sirviendo la última versión disponible.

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

## Conexión posterior a Cloudflare

Solo con autorización de publicación, decisiones de derechos y presupuesto resuelto.

1. Prepara un bucket R2 Standard exclusivo para derivados públicos. Asocia un dominio HTTPS y configura [CORS](https://developers.cloudflare.com/r2/buckets/cors/) según [el ejemplo para el panel](media/cors.example.json). Añade explícitamente el origen de vista previa autorizado para probarlo. CORS no impide descargar un objeto público.
2. En la máquina de publicación inyecta R2_ACCOUNT_ID, R2_BUCKET, R2_ACCESS_KEY_ID y R2_SECRET_ACCESS_KEY mediante un gestor de secretos con alcance de lectura y escritura de objetos del bucket. No los incluyas en Pages, Git, argumentos ni variables PUBLIC_. El script lee el entorno del proceso.
3. Tras autorización, `npm run media:publish -- --confirm-r2` carga solo los derivados aprobados ausentes. El SDK de S3 usa el endpoint del identificador de cuenta. Verifica tamaño y metadato de hash con HEAD. Publica catalog.json al final con condición ETag o de inexistencia. Ante conflicto, revisa el catálogo remoto antes de reintentar. No borra objetos. Las instantáneas locales de catálogo representan intentos de publicación, no prueban su éxito. Conserva la última lista aprobada y los derivados para poder restaurarla con una nueva publicación autorizada.
4. Configura PUBLIC_MEDIA_CATALOG_URL con la URL HTTPS absoluta del JSON en una vista previa de Pages. Compila con `npm run build` y sirve `dist`. Verifica CORS, tipos MIME, respuesta 206 de vídeo, actualizaciones de catálogo y alternativa estática. Usa una caché de 60 s para el catálogo y objetos inmutables con hash. No apliques reglas que mantengan obsoleto el JSON.
5. Tras validar y obtener permiso para producción, incorpora la configuración a la web una vez. Los cambios posteriores del JSON se consultan al cargar portada y archivo, sin recompilar. No hace falta un Worker nuevo. Las piezas dinámicas no tienen ficha estática ni entrada propia en el mapa del sitio. El apagado del PC detiene nuevas ingestas, no el servicio de Pages y R2.

Para incidencias de permisos de publicación, suspende las cargas. Retirar una entrada del catálogo no revoca el acceso por URL directa ni a las copias estáticas. Tramita la retirada y purga separadamente con autorización.
