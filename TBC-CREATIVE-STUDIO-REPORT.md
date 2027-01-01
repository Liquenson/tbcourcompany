# TBC Creative Studio V3.0 — estado técnico y evidencias

Fecha de corte: 2027-01-01. Rama local: `tbc-plug-and-publish`. Coste adicional: **0 €**.

## Resultado de esta continuación

- Se incorporó una excepción de alcance específica a `AGENTS.md` para el worktree `tbc-control-center`, el remoto `Liquenson/tbcourcompany` y `tbc-plug-and-publish`. Sigue prohibiendo otros worktrees/proyectos, secretos, originales y obras nuevas públicas. El resto de reglas no se amplió.
- Se corrigió `media:plan --full`. La causa era el escaneo de sidecars AppleDouble como multimedia y un MP4 sin estructura decodificable que interrumpía toda la planificación. El escáner ahora omite auxiliares y deja medios inválidos en revisión; el plan verifica la procedencia de la raíz y reconoce pares exactos `src`/miniatura que ya están en el catálogo.
- Se archivó la conciliación anterior y se adoptó explícitamente la raíz configurada. Resultado real de `npm run media:plan -- --full`: `status=ok`, 42 entradas examinadas, 0 duplicados, 37 omitidas, 1 caso multimedia inválido en revisión, 0 altas/cambios/bajas y 5 trabajos pendientes. Los 25 pares públicos existentes se conservaron. El plan fue de solo lectura.
- Se generaron y cotejaron 60 copias privadas con crédito visual incrustado: 30 Natural y 30 Signature (dos variantes para cada una de 25 fotografías y cinco vídeos reproducibles). Suman **116.660.919 bytes**. Sus manifiestos registran SHA de fuente y salida, `reviewRequired=true`, `published=false`, sin cambio en derechos ni aprobación editorial. No se repitió el revelado RAW ni el máster base de vídeo. Las 30 obras nuevas siguen privadas.
- El import directo de `creative_media.py` fallaba al no encontrar `worker` fuera del contexto del supervisor. Se corrigió la ruta local de importación; ahora las pruebas unitarias se pueden ejecutar sin estado de importación implícito.
- La interfaz de revisión permite comparaciones de versiones, selección individual y por lote, suma de archivos y bytes, y conserva `tbc` en lectura. Los POST de revisión requieren el rol `operator`, CSRF y mismo origen. Una aprobación editorial no cambia derechos ni publicación.

## Inventario y publicación

El inventario real de origen previamente cotejado contiene 25 ARW y seis MP4; cinco vídeos tienen estructura decodificable y uno queda para revisión técnica. Hay 11 entradas AppleDouble auxiliares en el escaneo conciliado. No se modificaron fuentes. Los 30 materiales con flujo creativo terminado (25 RAW y cinco vídeos) conservan `rights=pending`, `editorial=pending` y `publishable=false`.

No se han añadido medios privados, manifiestos, metadatos ni exportaciones al índice de Git. No se cambió el catálogo público ni se desplegó la web. Las 25 obras públicas anteriores y los siete iconos SVG sociales de `730a75f` permanecen en la rama.

## Arquitectura V3.0 y estado real

| Área | Estado | Evidencia y límite actual |
| --- | --- | --- |
| Media Library / DAM | **Verificado, parcial** | Inventario privado, SHA-256, EXIF/FFprobe, clasificación, duplicados, vistas y derivados. Ingesta detecta auxiliares; el único MP4 malformado sigue aislado para revisión. |
| Photo Studio | **Verificado, parcial** | Revelado completo RawTherapee desde 25 mosaicos ARW, TIFF de 16 bits, perfil editable por pieza, alternativa Darktable y WebP privado. No es retoque artístico manual por pieza ni una interfaz de edición paramétrica en vivo. |
| Video Studio | **Verificado, parcial** | Cinco MP4 analizados, procesados y decodificados; variantes H.264, audio AAC cuando está presente, comparación y crédito. No hay línea de tiempo multiclip, speed ramping ni estabilización aprobada. |
| Cheo Smoke Signature Look | **Candidato privado** | Preset v0.1 reproducible y 30 variantes técnicas. Requiere criterio y revisión artística humana; no se presenta como look final aprobado. |
| Créditos/marcas | **Verificado en derivados privados** | 60 copias con crédito incrustado y SHA comprobado. No conceden autoría legal, derechos ni permiso de distribución. |
| Creative Studio / revisión | **Verificado** | Comparación Natural/Darktable/Signature/marcada, selección individual y por lotes, bytes, rol de solo lectura, auditoría y protección CSRF. No se registraron aprobaciones. |
| Audio Studio | **Parcial** | Se conserva AAC o se codifica AAC en el pipeline de vídeo. No hay reducción de viento/ruido, mezcla DAW, Whisper ni subtítulos automáticos. |
| Color Lab | **Parcial** | FFprobe identifica etiquetas; el flujo evita transformaciones HDR ambiguas y conserva Rec.709 cuando está declarado. Sin scopes profesionales ni gestión OpenColorIO demostrada. |
| Effects Studio | **Parcial** | Estilo Signature y marca incrustada implementados en variantes. Sin biblioteca de los 24 estilos/efectos V3.0 ni efectos avanzados validados. |
| AI Studio | **Bloqueado para visión** | Ollama y `qwen2.5-coder:1.5b` están disponibles para código; no es un modelo de visión. No hay inferencia visual avanzada local validada y no se descargó otro modelo. |
| Automatización / Supervisor | **Verificado en alcance existente** | `tbc-agents.service`, `tbc-control-center.service` y `tbc-plug.timer` activos; cola sin tareas pendientes/en ejecución en la comprobación. Solo una tarea multimedia pesada y controles de presión existentes. |
| Social Studio | **Preparación privada** | Los siete canales se conservan; se pueden preparar borradores, no se verificó autenticación ni publicación externa y no se envió contenido. |
| Publishing / Licencias / Monetización | **Bloqueado para acción externa** | No se publica ni se cobra. El gating sigue requiriendo derechos/editorial por obra y canal, con registro separado. |
| Control Center / acceso móvil | **Verificado por emulación** | HTTPS privado Tailscale y loopback activos; Playwright Chromium con iPhone 13 emulado en revisión. No existe prueba física de iPhone/Safari. |

## Herramientas y recursos

Herramientas locales observadas: Darktable 5.4.1, RawTherapee, FFmpeg/FFprobe, ExifTool, ImageMagick, Python/Pillow y Ollama. No se añadieron paquetes del sistema ni modelos. No se detectaron `gimp`, `digikam`, `kdenlive`, `shotcut`, `blender`, `audacity` ni `sox` en PATH durante la comprobación.

En una muestra de esta sesión: RAM disponible 4,7 GiB; swap usada 3,9 de 4 GiB; PSI `some/full` a 10 s en 0%; `vmstat` sí mostró intercambio transitorio; temperatura de paquete entre 58 y 73 °C durante las comprobaciones; disco de la partición de usuario con 271 GiB disponibles. La swap llena no se trató como presión sostenida ni se ejecutó `swapoff`. No se inició otra carga multimedia pesada. Tres servicios de usuario consultados estaban activos; `tbc-agents.service` informó 0 reinicios.

## Pruebas ejecutadas

- `npm test`: **84/84** aprobadas.
- `python3 -B -m unittest test_creative_media -v`: **12/12** aprobadas, incluidas render y decodificación sintéticos y una prueba de idempotencia privada.
- `python3 -B -m unittest test_review -v`: **2/2** aprobadas; la decisión editorial no concede derechos ni visibilidad.
- `node scripts/creative/check_review_ui.mjs`: aprobado para 30 obras, selección/lote y bytes en iPhone 13 Chromium emulado; verifica tbc lectura, CSRF y bloquea el POST real en la prueba.
- `python3 -B scripts/agents/check_live.py`: loopback HTTP y HTTPS Tailscale, ambos OK.
- `npm run media:plan -- --full`: estado `ok`, sin mutación.
- Dos invocaciones iniciales de unittest no encontraron `worker` por el import implícito. Tras corregir el módulo, 12 pruebas ejecutadas con import directo pasaron. No se considera evidencia de fallo de procesamiento de activos.

Playwright WebKit no se pudo iniciar: el runtime local necesita `libevent-2.1-7t64` y `libmanette-0.2-0`, ausentes. No se instalaron dependencias globales ni se usó `sudo`; el resultado no equivale a prueba Safari física.

## Git, coste y continuación

Al inicio de esta fase, HEAD local era `84c6bd9684718ba91584559551bb0e65c7b1d82f`, 15 commits por delante y cero por detrás de `origin/tbc-plug-and-publish`. `origin/main` incluía `730a75f`; el merge local `84c6bd9` conserva los siete iconos sociales. Hay cambios de código y pruebas sin commit; esta evidencia no acredita push, CI, merge ni despliegue. Próximo control: terminar `pages:prepush`, revisar staging para excluir cualquier medio/estado privado y solo entonces crear commit/push de código. No desplegar contenido multimedia nuevo.

Coste adicional: **0 €**. Pendientes: terminar las fases avanzadas de Audio/Color/Effects/AI y presets; instalar solo herramientas justificadas y compatibles bajo los límites locales; resolver el MP4 malformado con una copia/procedencia válida; prueba Safari física; revisión artística y aprobación individual de derechos/editorial de las 30 obras; CI y eventual integración de código tras controles satisfactorios.
