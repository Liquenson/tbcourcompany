# TBC Creative Studio — informe de edición previa a publicación

Fecha de corte: 2026-12-31 22:13 UTC
Rama local: `tbc-plug-and-publish`
Coste adicional: 0 €

## Estado ejecutivo

El lote actual terminó el revelado automatizado de **25/25 RAW** y el tratamiento de **5/5 vídeos reproducibles**. Se conservaron las fuentes y no se publicó ninguna obra nueva. Las 30 piezas nuevas siguen con derechos y aprobación editorial pendientes; la preparación técnica no equivale a aprobación artística ni autoriza su publicación.

## Inventario real

La conciliación recursiva identificó 31 archivos multimedia reales, con un tamaño total de 9.101.373.790 bytes: 25 Sony ARW y 6 MP4. No se hallaron duplicados SHA-256 entre esos candidatos. Ocho nombres terminados en `.ARW` eran auxiliares AppleDouble y se ignoraron. Cinco MP4 se pudieron analizar; uno no tiene un átomo `moov` utilizable y permanece aislado para revisión. No se reparó ni escribió ningún original.

Los 25 originales que ya figuraban en el catálogo público permanecen intactos. El inventario nuevo tiene hashes distintos y sigue privado. No se modificaron las galerías públicas ni se hizo un despliegue.

## Revelado fotográfico

El agente 9 produce máster TIFF de 16 bits directamente desde el mosaico RAW de RawTherapee. El JPEG de cámara se conserva solo como referencia comparativa. Darktable genera una segunda interpretación privada independiente. Cada obra dispone de un perfil PP3 individual editable. El perfil Natural Professional usa las curvas Auto-Matched de RawTherapee: Low hasta ISO 400, Medium entre ISO 401 y 1599, High desde ISO 1600; el perfil High activa reducción de ruido más intensa. Se respaldó el perfil privado anterior antes de cambiar la base.

Se corrigieron los errores iniciales del flujo: ExifTool devuelve la profundidad por canal como `16 16 16`, y la salida Darktable debe validarse en la carpeta de exportación especificada. La prueba real encontró además miniaturas DAM preexistentes; se conservaron y no se sobrescribieron. La salida creativa queda en `TBC_CREATIVE_STUDIO/Exports/Web` y `TBC_CREATIVE_STUDIO/Previews/Photos`, con candidatos DAM privados copiados únicamente cuando faltaban. Se corrigió también la idempotencia para que manifiestos completos se validen, se marquen terminados y no se reencolen. **Los 25 RAW** tienen máster TIFF 16 bits por canal, perfil PP3, interpretación Darktable alternativa, WebP editado, web derivative y miniatura. Los 25 cotejaron su fuente antes/después. El tiempo real por flujo fue de 79 a 196 s, promedio 113 s; RSS máximo 2.644.592 KiB (~2,52 GiB). Todas las piezas continúan con `rights=pending`, `editorial=pending` y `publishable=false`.

Natural Professional usa perfiles Auto-Matched Low/Medium/High según ISO; el perfil High activa reducción de ruido más intensa. Es un revelado real desde el mosaico ARW, no una exportación del JPEG incrustado. La automatización aplica una base uniforme y señales técnicas; no realizó retoque local ni una corrección artística manual individual de balance de blancos, exposición o color. Los 25 deben pasar inspección humana antes de llamarse versiones artísticamente aprobadas. El estilo Cheo Smoke Signature Look sigue pendiente de desarrollo y revisión.

## Vídeo

FFprobe determina códec, duración, rotación y etiquetas de color. La conversión a Rec.709 se aplica solo si los metadatos acreditan un perfil HDR BT.2020 compatible; ante perfiles ausentes o ambiguos se omite la conversión. Para SDR Rec.709 se aplica un ajuste tonal leve. No se hizo estabilización ni reducción de ruido automática sin evidencia visual.

A la fecha de corte, **los 5 vídeos reproducibles** tienen máster H.264 privado, versión web de hasta 720p, miniatura y fotogramas de comparación. Se decodificó cada máster completo antes de registrarlo. El sexto MP4 no contiene un átomo `moov` utilizable y permanece aislado, sin reparación. Los cinco vídeos mantienen derechos y estado editorial `pending`, con `publishable=false`.

## Calidad, comparaciones y biblioteca privada

El agente registra percentiles de luminancia, altas luces y sombras recortadas, saturación media, medida de bordes e ISO para señalar posibles problemas técnicos. Estas señales solo solicitan revisión; no determinan calidad artística. Las fotos y vídeos se muestran en Creative Studio con sus referencias y derivados privados, además del estado de proceso. Los archivos se guardan fuera del directorio servido y bajo permisos de usuario privado.

La interfaz `/creative/media` es de solo lectura y reutiliza autenticación existente. Se verificaron respuestas 401 sin autenticación, 200 con sesión, y 404 para recursos no inscritos en el manifiesto. La prueba Playwright actual abrió los cinco reproductores sin errores de página en Ubuntu desktop, iPhone emulado en vertical y horizontal; las tres medidas quedaron sin desborde horizontal. No se hizo una prueba física desde un iPhone.

La prueba live de hoy se ejecutó por HTTP loopback y HTTPS privado Tailscale: biblioteca autenticada, cinco reproductores y respuesta 206 a rangos de 64 bytes. Se comprobaron 51 rutas de foto por cada transporte (25 referencias de cámara, 25 versiones editadas y una alternativa Darktable): todas devolvieron tipo y contenido de imagen correctos. Playwright abrió 30 tarjetas, cinco vídeos y una comparación Darktable en escritorio Ubuntu y en emulación iPhone 13 vertical/horizontal sobre Tailscale; no detectó errores JavaScript ni desborde horizontal. No hubo prueba en un iPhone físico ni en Safari físico. La página no incluye rutas de origen.

No se aplicaron marcas de agua a este lote: las órdenes privadas existentes corresponden a otros SHA y no se extendieron a obras nuevas. El crédito artístico, la titularidad legal y la autorización comercial permanecen separados. El crédito y la marca de agua de distribución requieren revisión individual antes de exportar una copia marcada.

## Automatización y recursos

- `tbc-agents.service`: activo, supervisor residente y watchdog de 40 s, sin reinicios observados.
- `tbc-control-center.service`: activo en loopback.
- `tbc-plug.timer`: activo.
- Exclusión mutua: la cola ejecuta una tarea multimedia pesada como máximo.
- Las rutinas del procesador RAW usan un hilo OpenMP; el máster conserva resolución completa y 16 bits. El primer proceso con este límite llegó a aproximadamente 2,6 GiB RSS, similar al proceso anterior; no se ha demostrado una reducción de memoria y sigue bajo control de PSI.
- Escaneos recurrentes: cada 15 minutos; las huellas SHA se reutilizan solo cuando el fingerprint seguro del archivo no cambia.
- Cancelaciones por memoria o temperatura dejan las tareas persistentes y recuperables.
- Si un proceso acumula 180 segundos de pausas de seguridad sin 45 segundos estables de reanudación, el supervisor lo termina y reencola sin consumir un intento adicional. La cola conserva la tarea para recuperarla al normalizarse los recursos. Se añadieron y aprobaron pruebas de los dos umbrales.
- El guard de swap ahora diferencia ocupación histórica de intercambio activo y usa memoria disponible, PSI y tasas de swap. La temperatura usa tanto zonas térmicas como sensores hwmon para incluir CPU package/core.
- En las muestras observadas, RAM disponible osciló entre ~1,9 y 4,8 GiB, swap usada entre ~3,8 y 4,0 GiB, PSI `full` entre 0 y ~23 % y la CPU llegó a 92 °C. El umbral suave se elevó reversiblemente de 2,5 GiB a 2.850 MiB tras 46.402 eventos `memory.high`; `MemoryMax=3 GiB`, `CPUQuota=180%`, PSI, swap y temperatura siguen activos. La cota máxima observada del cgroup fue 2.988.908.544 bytes, sin eventos `max`, `oom` ni `oom_kill`. La última lectura: RAM disponible 4.905 MiB, PSI `full` avg10 0 %, CPU 61 °C, swap ocupada 4.088 MiB, supervisor con cero reinicios.
- El manifiesto de cinco vídeos y 25 fotos contiene 195 archivos privados únicos que ocupan 4.739.203.748 bytes. El volumen Creative Studio conservaba 291.111.047.168 bytes libres. Los perfiles, TIFF de 16 bits, comparaciones y derivados siguen fuera del repositorio.

## Cambios de código

Se añadieron el procesador `scripts/agents/creative_media.py`, sus pruebas y el informe actual. Se ajustaron `scripts/agents/operations.py` y `scripts/agents/supervisor.py`, el escáner e inventario, las rutas privadas de Creative Studio y los controles multimedia. Las miniaturas creativas quedan aisladas de las miniaturas preexistentes del DAM; las exportaciones DAM se copian sin sustitución y se limitan al espacio privado. Los perfiles y artefactos reales permanecen fuera de Git.

## Pruebas ejecutadas

- 25 pruebas unitarias de escáner, gestión multimedia, revelado, aislamiento y copia no sobrescritora de derivados fotográficos, color de vídeo, guard de recursos y expiración segura de pausas: aprobadas sin avisos de recursos.
- `py_compile`: aprobado.
- `node --check scripts/creative/center.mjs`: aprobado.
- `git diff --check`: aprobado.
- Prueba real de cinco vídeos con FFprobe y decodificación completa de másteres: aprobada.
- 25 revelados RAW reales con RawTherapee y 25 comparaciones Darktable: todos los TIFF reportaron 16/16/16 bits por canal. Las 25 versiones WebP, las miniaturas y los candidatos web privados se validaron.
- Creative Studio live: autenticación 401 sin credenciales; 51/51 rutas de fotografía correctas por HTTP loopback y 51/51 por HTTPS Tailscale; 5/5 vídeos devuelven rangos HTTP 206.
- Playwright: 30 tarjetas y cinco reproductores visibles en escritorio y dos orientaciones iPhone emuladas; sin errores JS ni overflow.
- Cierre de agentes: Security (29), Backup (30) y Supervisor (32) terminaron en estado `done`; el respaldo cotejó dos copias SQLite (823.296 bytes). La auditoría semanal encontró ocho tareas fallidas históricas de esta sesión de procesamiento/corrección. Las últimas ejecuciones de los 32 agentes están en `done`; las capacidades externas o sujetas a revisión humana siguen expresamente bloqueadas según sus resultados.

## Integridad y seguridad

Los 31 archivos reales se identificaron y su SHA-256 se registró antes del procesamiento. Tras completar los 25 RAW, el agente 31 cotejó de nuevo los **31/31 hashes** con el catálogo; coincidieron. Cada procesador verificó la fuente antes/después. No se modificaron nombres, ubicaciones ni bytes originales.

Los derivados se escriben solo en almacenamiento privado, con manifiestos y estados de derechos pendientes. Los originales RAW y MP4 no se sirven desde el panel. Las rutas del panel se limitan a recursos inscritos, verifican permisos, no siguen enlaces simbólicos y no permiten traversal. No se usaron credenciales externas ni se publicaron obras nuevas.

## Pendientes

1. Revisión humana de las 25 fotos RAW y cinco vídeos: composición, exposición, balance, color, detalle, audio y decisión artística.
2. Desarrollar y aprobar Cheo Smoke Signature Look; 21 fotos tienen una señal `ruido_iso_alto_revision` por ISO alto, no un diagnóstico artístico.
3. Aplicar marcas de agua únicamente a copias con encargo privado de SHA individual; las órdenes existentes no cubren estos 25 SHA.
4. Completar la prueba física en iPhone/Safari; la verificación disponible fue emulación iPhone en Chrome y acceso HTTPS privado.
5. Mantener el sexto MP4 en cuarentena técnica hasta obtener un archivo válido; no se intentó repararlo.
6. Derechos y aprobación editorial de las 30 obras nuevas permanecen pendientes; no pueden publicarse.

## Recuperación

El supervisor continúa independiente de Codex y la terminal. Para observar su estado: `systemctl --user status tbc-agents.service`; para la cola, revisar `.tbc-media/agents/queue.db` con `scripts/agents/center.mjs`. No ejecutar RawTherapee, Darktable ni FFmpeg en paralelo con la cola. Si se detiene el servicio, el supervisor recupera las tareas `running` como reintentables al arrancar. Las fuentes permanecen en solo lectura y los temporales incompletos están confinados en `TBC_CREATIVE_STUDIO/Working`.

Commit local de implementación: `8b5376b` (con `3db35a9` y commits previos). La actualización de este informe se cerrará en un commit local separado. No hubo push, merge, despliegue público ni publicación de obras nuevas. Coste adicional: 0 €.
