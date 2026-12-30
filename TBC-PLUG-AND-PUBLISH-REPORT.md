# TBC Plug & Publish · Informe de implantación local

30 de diciembre de 2026 · Rama exclusiva `tbc-plug-and-publish` · Base `1694ca1c1b30b71e3480868982fae6bca41659de`. Codex realizó la implementación y la revisión propia bajo los perfiles de coordinación, arquitectura, multimedia, seguridad, operaciones y QA. Sin revisión independiente ni autorización editorial. Presupuesto adicional consumido de 0 €.

## Arquitectura y archivos

- `scripts/plug/configure.py` prepara una configuración privada de primera instalación con una raíz, un hostname y una contraseña aleatoria. El directorio local `.tbc-media/plug` requiere permisos 0700 y la configuración 0600. Se conservó el hostname de la modificación local previa del panel. La lista externa está vacía y el lector solo usa la raíz principal.
- `scripts/plug/worker.py` implementa un único consumidor, SQLite con migraciones 1 y 2, transacciones, índices, auditoría y copia en línea. El inventario plano admite PNG, JPEG, WebP, ARW, MOV y MP4. Cada pasada calcula SHA-256 completo. Los cambios de contenido quedan pendientes y las bajas se marcan sin purgar derivados. Una fuente vacía o inaccesible interrumpe el escaneo antes de actualizar la tabla de archivos. Una interrupción deja trabajos recuperables al volver a escanear.
- Los duplicados se retienen por hash en `holds`. Se excluyen todas las apariciones del procesamiento y de las rutas multimedia. La retención persiste al retirar una copia. No se ofrece liberación automática ni autorización editorial desde el panel.
- ExifTool extrae datos privados. FFprobe aporta duración, códec y rotación. Un giro de 90 o 270 grados intercambia los ejes. Se considera panorámica una relación ancho/alto de al menos 2. ImageMagick genera WebP hasta 1920 y miniaturas hasta 480 sin ampliar. Para ARW se usa el JPEG incrustado. FFmpeg genera MP4 H.264 y AAC cuando hay audio, con el índice al inicio y límites de 1280 × 720 o 1920 × 1080 invertidos en vertical.
- `scripts/plug/library.mjs`, `scripts/social/control-center.mjs` y `scripts/dam/catalog.mjs` integran la biblioteca. Se reutilizan la ubicación y lectura JSON de Media Manager, la clasificación DAM con ARW, la evaluación de Copyright y el panel con su planificador Social Manager. El catálogo SQLite se mantiene separado de las solicitudes sociales, el catálogo público y los permisos de publicación.
- `scripts/plug/tbc-plug.service` y `scripts/plug/tbc-plug.timer` definen la ejecución de usuario. Límites configurados de dos CPU equivalentes, 3 GiB de memoria, 64 tareas y dos horas por pasada. Cada herramienta tiene 30 minutos. El proceso limita cada archivo a 2 GiB y comprueba antes de cada trabajo que queden 6 GiB libres y que el primer nivel del estado no supere 18 GiB. Este último umbral puede sobrepasarse durante un trabajo. La primera pasada manual usó límites por proceso e hilos, sin la cuota de CPU de systemd.
- Las pruebas específicas están en `scripts/plug/test_worker.py`, `check.mjs`, `browser.mjs` y `verify.py`. Los manifiestos, trazas, credenciales, catálogos y derivados permanecen excluidos de Git. Este informe y `docs/TBC_MULTIAGENT_IMPLEMENTATION_REPORT.md` documentan el cambio.

## Seguridad y operación

El servidor escucha en loopback. La portada anterior conserva su acceso y solo presenta el resumen social. La biblioteca y sus derivados exigen autenticación HTTP Basic con la cuenta local `tbc`. Consultar la contraseña únicamente en el archivo privado `config.json` desde una sesión local autorizada. Usar exclusivamente loopback o el HTTPS privado de Serve. La validación de Host restringe destinos. El panel solo acepta GET. No hay API de escritura ni autorización por roles. Para habilitar cambios futuros se necesitarán permisos individualizados, protección CSRF y auditoría de identidad.

Los originales se abren con descriptor relativo a la raíz, sin seguir enlaces, y se rechazan archivos especiales y enlaces duros. Las URL de derivados admiten únicamente SHA-256 y sufijos previstos para registros presentes, terminados y sin retención. Los nombres se escapan, la caché se deshabilita y los metadatos completos permanecen en SQLite. El usuario local propietario es de confianza. No se evaluaron ataques de otro proceso con los mismos privilegios ni se aisló cada decodificador en una máquina virtual.

### Arranque, parada y recuperación

Ejecutar desde la raíz del proyecto con el usuario propietario. En una instalación nueva ejecutar una sola vez `python3 scripts/plug/configure.py`. Conservar la configuración existente. Instalar las dos unidades de `scripts/plug` en el directorio de unidades de usuario, sin sustituir personalizaciones. Después ejecutar lo siguiente.

```sh
systemctl --user daemon-reload
systemctl --user start tbc-plug.service
systemctl --user enable --now tbc-plug.timer
systemctl --user start tbc-control-center.service
systemctl --user list-timers tbc-plug.timer
journalctl --user -u tbc-plug.service -n 20
```

El temporizador espera 15 minutos desde la activación o el fin de la ejecución anterior. Para suspender la vigilancia usar `systemctl --user disable --now tbc-plug.timer`. Dejar acabar el trabajo activo o detenerlo con `systemctl --user stop tbc-plug.service`. El panel se detiene por separado con `systemctl --user stop tbc-control-center.service`.

Para generar 1080 bajo demanda, suspender la vigilancia y ejecutar `python3 scripts/plug/worker.py --1080 SHA256` sustituyendo el identificador por el de un vídeo. Omitir el identificador solicita todos los vídeos. La biblioteca sirve 720. Reanudar el temporizador al terminar.

Ante fallo de fuente, comprobar disponibilidad y permisos antes de reintentar. Ante interrupción, iniciar otra vez el servicio y comprobar `audit`. Para recuperar SQLite, parar temporizador, consumidor y panel, preservar el catálogo y sus archivos auxiliares en un directorio privado nuevo y verificar `PRAGMA integrity_check` sobre una copia de `backup.db`. Restaurar mediante la API SQLite de backup en un catálogo nuevo con permisos 0600, ejecutar el consumidor y `python3 -B scripts/plug/verify.py`, y reanudar los servicios tras verificar. La copia local se actualiza en cada pasada y no protege ante pérdida del disco. Para revertir el panel se conservan el controlador previo y la unidad original en el estado privado. Comparar primero los cambios posteriores, preservar el estado actual y validar el controlador recuperado antes de reiniciar. Nunca restaurar secretos en archivos versionados.

## Resultados observados

| Formato | Vertical | Horizontal | Total |
| --- | ---: | ---: | ---: |
| PNG | 13 | 4 | 17 |
| Sony ARW | 0 | 1 | 1 |
| MOV | 4 | 2 | 6 |
| MP4 | 0 | 1 | 1 |
| Total | 17 | 8 | 25 |

**Verificado.** 3.201.216.764 bytes originales, cero cuadrados, cero panorámicos y cero duplicados. Los 25 archivos siguen privados y pendientes de revisión editorial y derechos. Se compararon con `cmp` los manifiestos privados `before`, `after` y `final.sha` de `sha256sum`, sin diferencias después del procesamiento inicial y de la prueba de 1080.

| Derivados verificados con FFprobe | Cantidad | Bytes finales |
| --- | ---: | ---: |
| Miniaturas WebP | 25 | 502.932 |
| Fotos WebP, incluido el JPEG del ARW convertido | 18 | 4.778.248 |
| MP4 de perfil 720 | 7 | 64.543.166 |
| MP4 de perfil 1080 solicitado en la prueba | 1 | 7.421.140 |

Total de 77.245.486 bytes en 51 derivados. La carpeta de trabajo privada ocupaba 78.073.217 bytes lógicos al medirla, incluidos registros y copias. La prueba 1080 actualizó el cartel de esa pieza. Los ocho MP4 derivados tienen H.264, formato de píxel yuv420p y AAC. Se comprobaron dimensiones, proporciones y diferencias de duración inferiores a medio segundo. La versión final reprodujo una foto PNG y el ARW con resultados idénticos byte a byte.

**Rendimiento verificado.** Primera pasada manual de 25 trabajos en 501,92 s y cero errores. GNU time midió 1.282,76 s de CPU de usuario, 15,25 s de sistema, 258 % de CPU media y RSS máximo de 457.128 KiB. El RSS máximo no mide la suma simultánea de procesos. La segunda pasada por systemd aplicó la migración 2 y terminó en 10,66 s con cero trabajos y cero errores. La solicitud individual de 1080 terminó en 24,47 s incluida la lectura completa de la fuente. Evidencias privadas en `run.log` y eventos `scan` de la tabla `audit`.

## Pruebas y estado operativo

- **Verificado.** `python3 -B scripts/plug/test_worker.py` superó dos pruebas. Se emplearon copias reales para comprobar altas, cambios, bajas, retención de duplicados, recuperación del estado en ejecución y rechazo de enlaces y traversal. Las relaciones de aspecto se probaron como unidades. Un segundo consumidor concurrente recibió un error de bloqueo. No se provocó una caída real durante la conversión.
- **Verificado.** `python3 -B scripts/plug/verify.py` comprobó catálogo, derivados, permisos lógicos e integridad SQLite de original, backup y restauración en memoria. Las tablas de las tres copias coincidieron. Se preservó `first.db` antes de migrar.
- **Verificado.** `node scripts/plug/check.mjs` comprobó 50 rutas de la biblioteca, acceso sin credenciales, contraseña incorrecta, Host, POST, identificador desconocido, traversal codificado, búsqueda escapada y rangos 206 y 416. `node scripts/plug/browser.mjs` comprobó en Chrome 360, 768 y 1440 píxeles sin desbordamiento, filtro de siete vídeos y reproducción con salto del primero.
- **Verificado.** Tras respaldar el controlador y la unidad existentes y probar el nuevo servidor en loopback alternativo se reinició el panel. Servicio activo en 127.0.0.1:4783. En HTTP local y HTTPS con certificado validado por Serve privado, portada 200, biblioteca 401 sin credenciales y 200 con 25 tarjetas autenticadas. Serve sigue limitado a la red privada. No se probó desde un segundo dispositivo.
- **Verificado.** Unidades validadas con `systemd-analyze --user verify`. Servicio de escaneo de ejecución puntual con salida 0. Temporizador habilitado y activo con primera activación prevista a las 15:42:06 WET. Linger ya estaba habilitado. **Sin ejecutar** la observación del primer disparo automático y de un reinicio de Ubuntu.
- **Fallido.** Tras instalar dependencias locales con `npm ci --ignore-scripts --no-audit --no-fund`, `npm test` superó 52 de 58 pruebas. Las seis restantes de Pages recibieron `DAM rights blocked`. Una extracción aislada de HEAD reprodujo los seis fallos en 14 pruebas de Pages. No se relajaron los controles ni se usaron las muestras de regresión como evidencia del inventario. Revisar la preparación de permisos de esas pruebas antes de cualquier entrega pública.
- **Fallido en nativo y verificado con alternativa local.** GDB ubicó SIGILL en el compilador nativo Linux x64 de Astro. El paquete WASI 0.5.3 cotejado con el SHA-512 del lock y cargado mediante un adaptador local ignorado permitió ejecutar `ASTRO_TELEMETRY_DISABLED=1 NODE_OPTIONS="--require=$PWD/node_modules/.tbc-wasi/astro.cjs" npm run check` con 56 archivos, cero errores y dos sugerencias. Una reinstalación de dependencias puede retirar el adaptador. El panel no depende de Astro.
- **Bloqueado** el orquestador global por su condición de rama anterior. Se ejecutaron comprobaciones específicas por separado. `git diff --check` correcto. Estado remoto sin comparar. Sin commit, push, publicación, cobros, despliegues ni cambios en Cloudflare, Funnel o discos externos.

## Pendientes

Operaciones debe comprobar el primer disparo periódico y ensayar la recuperación completa con los servicios parados en una ventana autorizada. QA debe resolver la incompatibilidad del compilador nativo y revisar los seis casos de Pages. Quedan sin validar un original con giro por metadatos, un RAW sin JPEG incrustado, la reproducción completa de todos los vídeos y la evaluación visual editorial. El escaneo se limita al primer nivel. No se ha habilitado escritura HTTP, publicación ni procesamiento de discos externos. Las personas responsables deben revisar derechos por SHA-256 antes de cualquier uso público.

## Identidad artística y créditos · 30 de diciembre de 2026

**Alcance local.** Codex realizó la implementación y la revisión propia en `tbc-plug-and-publish`. Se guardaron la unidad del panel, el controlador, el código previo de la biblioteca y una copia de SQLite en el directorio privado `pre-art`. El temporizador de la fase anterior ya registraba una ejecución automática a las 16:14:19 WET.

### Configuración y separación de derechos

La identidad inicial de `scripts/plug/identity.json` contiene la marca TBC Our Company, el autor artístico Cheo Smoke y el identificador @cheosmoke. De esos campos se derivan el texto «© TBC Our Company · @cheosmoke» y el enlace [@cheosmoke](https://www.instagram.com/cheosmoke/). Para cambiar la identidad local se puede editar una copia privada del JSON y aplicarla desde la terminal. La migración 3 de `scripts/plug/worker.py` carga el valor inicial una sola vez. La tabla `credits` guarda la identidad común y las excepciones individuales. La vista `attribution` resuelve la precedencia por SHA-256, incluso después de reescanear. Una pieza con contenido nuevo recibe la configuración común.

En `scripts/plug/library.mjs` el crédito figura bajo cada imagen o vídeo y el enlace abre Instagram solo al pulsarlo, sin enviar la referencia de la página. El nuevo Copyright Center en `/library/copyright` presenta por separado autor artístico, titularidad sin verificar, autorización comercial sin acreditar y revisión pendiente. Se conserva el acceso autenticado de solo lectura. El texto y el símbolo © no constituyen una declaración verificada de titularidad. No se alteró la puerta de derechos.

Las plantillas `webDraft` de `scripts/copyright/credits.mjs` y `socialDraft` de `scripts/social/planner.mjs` generan pies de figura y borradores de texto. La biblioteca utiliza ambas. La segunda se muestra al desplegar el crédito del autor. No hay envío a redes ni incorporación automática de contenido privado al sitio público.

### Operación local

Ejecutar desde la raíz. Sustituir SHA_A y SHA_B por identificadores completos de Copyright Center. Guardar cualquier JSON personalizado en el directorio privado con permisos 0600. Se requieren Python con Pillow, DejaVu Sans, FFmpeg y FFprobe para las marcas.

```sh
# Aplicar la configuración común a piezas sin excepción
python3 -B scripts/plug/credits.py default --identity .tbc-media/plug/identidad.json
# Asignar a una pieza o a un grupo dentro de una transacción
python3 -B scripts/plug/credits.py assign SHA_A --identity .tbc-media/plug/identidad.json
python3 -B scripts/plug/credits.py assign SHA_A SHA_B --identity .tbc-media/plug/identidad.json
# Volver a heredar la configuración común
python3 -B scripts/plug/credits.py reset SHA_A SHA_B
# Crear copias privadas y mostrar sus enlaces en la biblioteca
python3 -B scripts/plug/credits.py mark SHA_A SHA_B
# Recuperar el valor común distribuido con el código
python3 -B scripts/plug/credits.py default
```

En lugar de una lista, `all` selecciona las piezas presentes sin bloqueo. Una asignación explícita masiva fija excepciones y deja de heredar el valor común hasta realizar `reset`. La CLI comparte el bloqueo del consumidor. Si este está ocupado se debe reintentar después. La asignación es transaccional y la exportación se registra pieza a pieza. Los cambios invalidan los enlaces de marcas afectadas y se requiere volver a ejecutar `mark`. Las copias anteriores permanecen privadas en disco. La tabla `watermarks` registra el hash de salida, `audit` registra las operaciones y la CLI actualiza la copia de SQLite.

El rótulo blanco semitransparente con sombra se coloca abajo a la derecha, con margen inferior del 6,5 % en vertical y 5 % en horizontal. El tamaño se ajusta al lado corto y al ancho del texto. Las fuentes son las copias WebP de hasta 1920 píxeles y los MP4 del perfil 720. La exportación de vídeo conserva la pista AAC y vuelve a codificar la imagen en H.264. No se marca el original ni se sustituye el derivado limpio.

### Evidencias de la fase de créditos

- **Verificado.** Los manifiestos privados `credits-before` y `credits-after` de los 25 originales coinciden con la referencia inicial. Todas las piezas heredan la identidad de Cheo Smoke y mantienen los estados privado, derechos pendientes y revisión editorial pendiente. Las filas de `files`, `jobs` y `holds` coincidieron con la copia anterior. El reescaneo de usuario duró 17,32 segundos, con cero trabajos y cero errores. `scripts/plug/verify.py` cotejó también las dos tablas nuevas con la copia y su restauración en memoria.
- **Verificado.** Se crearon cuatro copias de prueba reales, una foto y un vídeo por orientación. `python3 -B scripts/plug/test_credits.py` comprobó sus hashes, dimensiones, contraste en la zona del texto frente al resto de la imagen y códecs de vídeo. Para vídeos se tomó un fotograma a los dos segundos. Se comprobó asignación individual, colectiva, reversión por error, invalidación de enlaces y restablecimiento sobre una copia en memoria. No se asignaron excepciones al catálogo activo.
- **Verificado.** 20 pruebas Node específicas superadas entre `tests/art-credits.test.mjs`, Copyright, DAM y Social. Incluyen escape de HTML, rechazo de destinos ajenos y bloqueo de publicación sin permisos. `node scripts/plug/check.mjs` comprobó 54 rutas de derivados y el acceso a Copyright Center. Tras reiniciar el panel se verificaron portada 200, biblioteca y Copyright Center 401 sin credenciales y 200 autenticados por loopback y HTTPS privado. Ambos mostraron 25 enlaces de perfil. Las cuatro copias dieron 401 sin credenciales y 206 para rangos autenticados. Panel y temporizador activos.
- **Verificado en Ubuntu.** `node scripts/plug/browser.mjs` comprobó Chrome a 360, 768 y 1440 píxeles, reproducción y búsqueda temporal. La emulación de iPhone 13 en Chrome verificó 25 tarjetas, crédito bajo el medio y navegación a Copyright Center en ambas orientaciones sin desbordamiento. `python3 -B scripts/plug/webkit_check.py` comprobó WebKitGTK a 390 píxeles. La ventana fuera de pantalla no admitió OpenGL y se usó renderizado por software solo en la prueba.
- **Sin ejecutar en iPhone físico.** No había dispositivo o sesión de pruebas accesible. Quedan pendientes Safari iOS real, interacción táctil y reproducción de las copias en el dispositivo. No se abrió Instagram ni se publicó contenido. Queda pendiente la valoración estética por el autor.
- **Fallido parcialmente.** `npm test` dio 54 de 60 pruebas superadas. Los nombres de los seis fallos de Pages coinciden con la ejecución previa y todos mantienen el rechazo `DAM rights blocked`. Sin cambios en producción, Cloudflare o la configuración de Tailscale. Coste adicional de 0 € y sin push.

## Actualización posterior · TBC Agent Center

El [informe de Agent Center](TBC-AGENT-CENTER-REPORT.md) actualiza el estado de los seis fallos de Pages, el compilador WASI, los controles de operador y el temporizador. Las mediciones y limitaciones anteriores corresponden a sus fases originales. La biblioteca y Copyright Center siguen siendo de solo lectura.

## Cierre de publicación · 2026-12-30

Los checkpoints de esta sección se escribieron antes de la integración a producción. Después se completaron PR #17, #18 y #19: el sitio nuevo está activo en `tbcourcompany.com`; `main` `d6b52f6` pasó CI `52860020743`; Cloudflare Pages deployment `fb007ccf-7009-47f8-9834-7cf3c9924fe1` está activo. El saneamiento quitó los 107 despliegues/aliases que servían copias heredadas; sus URLs dieron 404 y 78 rutas de medios en apex/`www` dan 410/no-store.

La validación local final pasó `npm run orchestrate` en cinco fases, 67 tests, el browser suite, Astro check y el build seguro. El catálogo de la web continúa vacío por ausencia de aprobaciones por SHA. Coste adicional 0 €. La prueba en iPhone físico sigue sin ejecutar.
