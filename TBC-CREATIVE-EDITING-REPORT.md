# TBC Creative Studio — informe de edición previa a publicación

Fecha de corte: 2026-12-31 20:53 UTC
Rama local: `tbc-plug-and-publish`
Coste adicional: 0 €

## Estado ejecutivo

La fase multimedia está implementada y ejecutándose en la cola persistente local. **El procesamiento del inventario nuevo todavía no está completo y ninguna de esas obras se ha publicado.** La automatización actual mantiene el trabajo privado y exige revisión editorial y de derechos antes de cualquier publicación.

## Inventario real

La conciliación recursiva identificó 31 archivos multimedia reales, con un tamaño total de 9.101.373.790 bytes: 25 Sony ARW y 6 MP4. No se hallaron duplicados SHA-256 entre esos candidatos. Ocho nombres terminados en `.ARW` eran auxiliares AppleDouble y se ignoraron. Cinco MP4 se pudieron analizar; uno no tiene un átomo `moov` utilizable y permanece aislado para revisión. No se reparó ni escribió ningún original.

Los 25 originales que ya figuraban en el catálogo público permanecen intactos. El inventario nuevo tiene hashes distintos y sigue privado. No se modificaron las galerías públicas ni se hizo un despliegue.

## Revelado fotográfico

El agente 9 produce máster TIFF de 16 bits directamente desde el mosaico RAW de RawTherapee. El JPEG de cámara se conserva solo como referencia comparativa. Darktable genera una segunda interpretación privada independiente. Cada obra dispone de un perfil PP3 individual editable. El perfil Natural Professional usa las curvas Auto-Matched de RawTherapee: Low hasta ISO 400, Medium entre ISO 401 y 1599, High desde ISO 1600; el perfil High activa reducción de ruido más intensa. Se respaldó el perfil privado anterior antes de cambiar la base.

La primera pasada llegó al revelado TIFF y se detuvo por dos errores del agente, ya corregidos: ExifTool devuelve la profundidad por canal como `16 16 16`, y la salida de Darktable se buscaba en una carpeta distinta de la usada al exportar. Los reintentos están en la cola persistente. **A la fecha de corte no hay ninguna fotografía nueva marcada como terminada.**

La curva y los indicadores automáticos no certifican una decisión artística. Balance de blancos, encuadre, retoque local, selección de color y aprobación final necesitan inspección humana. El estilo Cheo Smoke Signature Look sigue pendiente de desarrollo y revisión.

## Vídeo

FFprobe determina códec, duración, rotación y etiquetas de color. La conversión a Rec.709 se aplica solo si los metadatos acreditan un perfil HDR BT.2020 compatible; ante perfiles ausentes o ambiguos se omite la conversión. Para SDR Rec.709 se aplica un ajuste tonal leve. No se hizo estabilización ni reducción de ruido automática sin evidencia visual.

A la fecha de corte, **los 5 vídeos reproducibles** tienen máster H.264 privado, versión web de hasta 720p, miniatura y fotogramas de comparación. Se decodificó cada máster completo antes de registrarlo. El MP4 sin `moov` sigue en revisión. Las cinco obras procesadas mantienen derechos y estado editorial `pending`, con `publishable=false`.

## Calidad, comparaciones y biblioteca privada

El agente registra percentiles de luminancia, altas luces y sombras recortadas, saturación media, medida de bordes e ISO para señalar posibles problemas técnicos. Estas señales solo solicitan revisión; no determinan calidad artística. Las fotos y vídeos se muestran en Creative Studio con sus referencias y derivados privados, además del estado de proceso. Los archivos se guardan fuera del directorio servido y bajo permisos de usuario privado.

La interfaz `/creative/media` es de solo lectura y reutiliza autenticación existente. Se verificaron respuestas 401 sin autenticación, 200 con sesión, y 404 para recursos no inscritos en el manifiesto. La prueba Playwright actual abrió los cinco reproductores sin errores de página en Ubuntu desktop, iPhone emulado en vertical y horizontal; las tres medidas quedaron sin desborde horizontal. No se hizo una prueba física desde un iPhone.

La prueba live de hoy se ejecutó por HTTP loopback y HTTPS privado Tailscale: autenticación de biblioteca y Creative Studio, reproductores para los cinco vídeos del manifiesto y respuesta 206 a un rango de 64 bytes de cada derivado editado. La página no incluye nombres de cámara ni rutas del sistema.

La marca de agua final de las obras nuevas aún no está verificada y no se ha aplicado como una señal de autorización. Crédito artístico, titularidad legal y autorización comercial siguen separados.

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
- En las muestras observadas, RAM disponible osciló aproximadamente entre 1,9 y 4,8 GiB, swap usada entre 3,8 y 4,0 GiB, PSI de memoria `full` entre 0 y 23,0 y sensores térmicos hasta 92 °C. El supervisor pausó la tarea al cruzar el umbral térmico o de PSI y permitió continuar al bajar de los umbrales de reanudación. Una tarea RawTherapee llegó a unos 2,6 GiB de RSS/PSS reportado por el proceso.
- El área privada manifestada para los cinco vídeos terminados ocupa 184.374.261 bytes, contando máster, copia editada, versión web, miniaturas y comparaciones. El volumen local conserva más de 282 GB libres en la última medición.

## Cambios de código

Se añadieron el procesador `scripts/agents/creative_media.py`, sus pruebas y el informe actual. Se ajustaron `scripts/agents/operations.py` y `scripts/agents/supervisor.py`, el escáner e inventario, las rutas privadas de Creative Studio y los controles multimedia. Los perfiles y artefactos reales permanecen fuera de Git.

## Pruebas ejecutadas

- 23 pruebas unitarias de escáner, gestión multimedia, revelado, color de vídeo, guard de recursos y expiración segura de pausas: aprobadas sin avisos de recursos.
- `py_compile`: aprobado.
- `node --check scripts/creative/center.mjs`: aprobado.
- `git diff --check`: aprobado.
- Prueba real de cinco vídeos con FFprobe y decodificación completa de másteres: aprobada.
- Revelado RAW real con RawTherapee: se verificó la generación de un TIFF de 16 bits en una ejecución privada; la cadena completa de comparación Darktable y derivados fotográficos continúa pendiente tras corregir su destino de exportación.

## Integridad y seguridad

Los 31 archivos reales se identificaron y su SHA-256 se registró antes del procesamiento. El agente de integridad cotejó los 31 hashes con el catálogo después de procesar los cinco MP4: todos coincidieron. Los procesadores vuelven a comprobar la fuente antes y después de cada operación. **Queda programado otro cotejo íntegro al terminar los 25 flujos RAW.** No se modificaron nombres, ubicaciones ni bytes originales intencionalmente.

Los derivados se escriben solo en almacenamiento privado, con manifiestos y estados de derechos pendientes. Los originales RAW y MP4 no se sirven desde el panel. Las rutas del panel se limitan a recursos inscritos, verifican permisos, no siguen enlaces simbólicos y no permiten traversal. No se usaron credenciales externas ni se publicaron obras nuevas.

## Pendientes

1. Completar los 25 revelados RAW con Darktable comparativo, derivados y control técnico; actualmente los 25 siguen pendientes.
2. Revisar visualmente perfiles de color, audio y artefactos de los 5 másteres de vídeo.
3. Revisar a mano exposición, balance, color, nitidez, ruido, composición y resultados artísticos.
4. Desarrollar y aprobar Cheo Smoke Signature Look.
5. Aplicar y verificar marcas de agua en derivados aprobados.
6. Repetir el cotejo integral SHA-256 de originales al terminar el procesamiento.
7. Validar visualmente la biblioteca con una persona en Ubuntu y en un iPhone físico.
8. Obtener aprobación editorial y de derechos individual antes de cualquier publicación.
9. Limpiar los `ResourceWarning` de los fixtures y ejecutar la suite ampliada cuando termine el trabajo pesado.

## Recuperación

El supervisor continúa independiente de Codex y la terminal. Para observar su estado: `systemctl --user status tbc-agents.service`; para la cola, revisar `.tbc-media/agents/queue.db` con `scripts/agents/center.mjs`. No ejecutar RawTherapee, Darktable ni FFmpeg en paralelo con la cola. Si se detiene el servicio, el supervisor recupera las tareas `running` como reintentables al arrancar. Las fuentes permanecen en solo lectura y los temporales incompletos están confinados en `TBC_CREATIVE_STUDIO/Working`.

No se hizo push, merge, despliegue público ni publicación de obras nuevas en este checkpoint.
