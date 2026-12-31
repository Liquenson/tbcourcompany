# TBC Our Company · Agent Center

30 de diciembre de 2026 · Rama local `tbc-plug-and-publish` · Base `1694ca1c1b30b71e3480868982fae6bca41659de`

**Resultado.** Las 32 tareas produjeron resultados locales en dos recorridos completos de la cola. En el último hubo 23 capacidades locales verificadas y 9 con un bloqueo adicional explícito. El análisis visual avanzado y las entregas externas de web y redes siguen bloqueados. Los borradores no generan publicaciones ni cobros. El servicio está activo, habilitado y separado de Codex. Coste adicional de 0 €.

Se conservaron los 25 originales y sus 3.201.216.764 bytes. Los manifiestos privados antes y después coincidieron entre sí y con el inicial de Plug & Publish. Las 25 piezas siguen privadas y pendientes de aprobación. Se mantiene la identidad Cheo Smoke, TBC Our Company, @cheosmoke y el crédito «© TBC Our Company · @cheosmoke». El crédito no acredita titularidad, licencia ni permiso comercial.

## Inventario y pruebas individuales

La tabla recoge la ejecución real etiquetada `verificación final` en la tabla privada `tasks`. Cada fila representa un proceso de trabajo terminado. El tiempo incluye el arranque y el sondeo del consumidor, de unos 200 ms. «Local» se limita a la tarea descrita. «Parcial» identifica la capacidad adicional bloqueada. Los resultados detallados se consultan en el panel o en el estado privado.

| ID | Agente | Estado | Resultado medido | ms |
|---|---|---|---|---:|
| 01 | Media Scanner | Local | 25 SHA-256 comprobados · 0 altas · 0 cambios · 0 bajas · 0 pendientes | 11447 |
| 02 | Media Inventory | Local | 25 archivos · 3201216764 bytes | 200 |
| 03 | Metadata | Local | 25 fichas técnicas comprobadas · 0 extraídas | 201 |
| 04 | Classification | Local | vertical 17 · horizontal 8 · cuadrado 0 · panorámico 0 | 201 |
| 05 | Duplicate Detection | Local | 0 grupos duplicados · 0 apariciones · 0 retenidas | 201 |
| 06 | Thumbnail | Local | 25 miniaturas comprobadas · 0 generadas | 401 |
| 07 | Photo Optimization | Local | 17 derivados comprobados · 0 generados | 1402 |
| 08 | Video Optimization | Local | 8 derivados comprobados · 0 generados | 1002 |
| 09 | RAW Processing | Local | 1 derivados comprobados · 0 generados | 401 |
| 10 | DAM Manager | Local | 25 privadas · 25 preparadas · 0 retenidas · SQLite íntegro | 201 |
| 11 | Visual AI | Parcial | 25 miniaturas · luminancia, contraste y RGB · sin modelo visual | 401 |
| 12 | Copyright | Local | 25 SHA revisados · 25 bloqueados para web | 200 |
| 13 | Watermark | Local | 4 copias marcadas verificadas por SHA-256 · 0 generadas por encargo | 201 |
| 14 | Editorial | Local | 25 fichas privadas para revisión humana | 201 |
| 15 | Licensing | Local | 25 SHA × 8 canales · 0 usos comerciales elegibles | 201 |
| 16 | Social Media Planner | Local | 7 canales · 0 solicitudes revisadas · 0 opciones elegibles | 201 |
| 17 | Website Publishing | Parcial | Catálogo público válido · 0 entradas · 0 borradores elegibles | 201 |
| 18 | Instagram | Parcial | Carrusel o reel · 25 formatos analizados · 0 elegibles | 201 |
| 19 | Facebook | Parcial | Enlace al archivo · 25 formatos analizados · 0 elegibles | 201 |
| 20 | YouTube | Parcial | Vídeo horizontal · 7 formatos analizados · 0 elegibles | 201 |
| 21 | TikTok | Parcial | Vídeo vertical · 7 formatos analizados · 0 elegibles | 201 |
| 22 | X | Parcial | Texto con enlace · 25 formatos analizados · 0 elegibles | 201 |
| 23 | Pinterest | Parcial | Pin vertical · 18 formatos analizados · 0 elegibles | 201 |
| 24 | Threads | Parcial | Conversación · 25 formatos analizados · 0 elegibles | 201 |
| 25 | Marketing | Local | Propuesta privada generada con Ollama local | 11647 |
| 26 | SEO | Local | 2 fuentes Astro y mapas del sitio · 0 incidencias | 201 |
| 27 | Analytics | Local | 24 h · 10 escaneos · 26 trabajos · 0 errores | 200 |
| 28 | Monetization | Local | 0 ofertas · 25 activos evaluados · cobros deshabilitados | 200 |
| 29 | Security | Local | Permisos privados, exclusión Git, loopback y Serve privado verificados | 201 |
| 30 | Backup | Local | Dos copias SQLite verificadas · 208896 bytes | 200 |
| 31 | Automation | Local | 25 SHA-256 cotejados con el catálogo · temporizador y panel activos | 15277 |
| 32 | Supervisor | Local | 32 agentes · cola y seguridad verificadas · 0 fallos en siete días | 201 |

### Qué se verificó y qué falta

- **01–10.** El catálogo real ya tenía sus derivados. Se validaron 25 miniaturas, 18 fotografías incluido el RAW y ocho MP4 derivados de siete vídeos, uno de ellos también en perfil 1080. Una prueba independiente del catálogo activo utilizó copias de un PNG, un MOV y un ARW reales. Registró tres altas, extrajo tres fichas, produjo tres miniaturas y un derivado de cada clase, comprobó el DAM y no detectó cambios al repetir. Las apariciones duplicadas permanecen retenidas por hash.
- **11.** Pillow midió brillo, contraste y RGB de 25 miniaturas. La interpretación semántica está bloqueada. Como candidato se revisó [SmolVLM-256M-Instruct, ficha de Hugging Face](https://huggingface.co/HuggingFaceTB/SmolVLM-256M-Instruct), con licencia Apache 2.0 y opción ONNX. Para 256 millones de parámetros el orden de magnitud teórico de solo los pesos a 16 bits es 512 MB. No es una medición de memoria de ejecución. Faltan el modelo y un motor compatible. No se encontraron ONNX Runtime, Transformers ni Torch en Python. Tras autorización habría que probar una imagen por vez, CPU, compatibilidad del procesador, calidad en español, latencia, memoria y temperatura dentro del límite del servicio. No se descargó ningún modelo ni se confirmó compatibilidad con el Ollama local.
- **12–16.** Se cotejaron 25 SHA y 200 combinaciones de pieza y canal sin conceder derechos. Se crearon fichas editoriales y un plan de elegibilidad por canal. No había solicitudes sociales. El agente 13 verificó las cuatro marcas existentes. Para crear una nueva copia requiere un encargo explícito en `.tbc-media/agents/watermark-orders.json` con permisos 0600. Se admite una lista de objetos con `sha`, `brand`, `artist`, `instagram` y `privateExport` igual a true. Se cotejan identidad, hash y disponibilidad. La prueba aislada de una foto previamente marcada rechazó el crédito cambiado y reprodujo el SHA de salida correcto una sola vez. No se crearon nuevas marcas en la biblioteca activa.
- **17–24.** Web validó el catálogo público dinámico y la puerta de permisos. Sus cero entradas son independientes de las 41 fichas estáticas. Cada canal produjo una propuesta privada con formato, análisis de recorte y restricciones de piezas. No hay integración de envío autenticada ni autorización de despliegue. Los agentes no llaman a APIs de publicación. Para una entrega futura se requerirían aprobación explícita, comprobación nueva de cada hash, permisos por canal, credenciales y una integración separada.
- **25–28.** Marketing usó la descripción pública y el modelo local existente `qwen2.5-coder:1.5b` con dos hilos, contexto 512, tiempo máximo de 60 s y descarga de RAM tras la solicitud. Se observó `ollama ps` vacío al acabar. Si no responde se conserva la descripción pública. SEO comprueba dos fuentes Astro, robots y mapas, sin consultar producción. Analytics agrega métricas operativas de 24 horas. Faltan datos reales de audiencia y conversiones. Monetización verifica requisitos comerciales, fiscales, de proveedor y de aprobación. No había ofertas ni se inició pago alguno.
- **29–32.** Se comprobó protección del estado, ausencia de archivos privados rastreados, rama, escucha en loopback y Serve privado. Se verificaron copias SQLite, integridad diaria y auditoría de la cola. El agente 32 también corresponde al proceso permanente. Sus controles en el panel afectan a la auditoría programada, para mantener disponible la recuperación del servicio.

## Arquitectura y programación

El registro en `scripts/agents/registry.py` define las 32 capacidades, cinco departamentos y sus dependencias. El supervisor en `supervisor.py` ejecuta acciones cerradas de `media.py`, `editorial.mjs` y `operations.py`. Usa un proceso residente y un único consumidor, con procesos hijos temporales. Los agentes se comunican mediante el catálogo, resultados JSON y SQLite. Se reutilizan el trabajador de Plug & Publish, créditos, DAM, Copyright, Social Manager y la revisión de monetización. Los 16 perfiles de coordinación del repositorio siguen siendo instrucciones de trabajo.

La cola privada usa WAL, transacciones inmediatas, índice único por agente pendiente o activo, prioridades, dependencias, hasta tres intentos y esperas de 10 y 20 segundos. Los fallos agotados quedan visibles y las dependencias esperan a que se resuelva su causa y se vuelva a ejecutar la tarea. Los bloqueos de publicación se registran por separado de un fallo técnico. Hay exclusión entre supervisores y bloqueo compartido con las CLI multimedia. La parada interrumpe el grupo hijo y registra el reintento. Un arranque recupera filas que hayan quedado en ejecución.

| Frecuencia | Trabajo |
|---|---|
| Permanente | Servicio de usuario, señal de vida, comprobación de permisos, rama y presión aproximadamente cada 4 s |
| Arranque y cada 5 min | Seguridad, incluida la comprobación de Serve y loopback |
| Cada 15 min | Escaneo por calendario persistente y temporizador existente con deduplicación. La extensión `queue.conf` cambia el disparo de `tbc-plug.service` a una solicitud de cola |
| Cambios o trabajos pendientes | 02–16 en orden de dependencias. El publicador local y los canales vuelven a evaluar permisos al preparar borradores |
| Cada 24 h | Marketing, SEO, Analytics, Monetización, Backup e integridad multimedia |
| Cada 7 días | Auditoría general del supervisor, SQLite, seguridad, fallos y diferencias Git |
| A petición | Controles de operador por agente o departamento. Web y redes solo preparan material local |

La programación se calcula desde el estado persistido. Tras una indisponibilidad se recupera una ejecución vencida, sin duplicar todos los intervalos perdidos. Una tarea larga puede retrasar el inicio de la siguiente. La hora visible es Canarias. Las frecuencias diaria y semanal se verificaron por configuración y ejecución explícita, sin esperar una semana.

## Servicios, recursos y recuperación probada

`tbc-agents.service` está habilitado en `default.target`, con `Linger=yes`, `Type=notify`, watchdog de 40 s, reinicio a los 5 s y límite de cinco arranques en 120 s. Se verificó el avance de la señal de vida. No se provocó deliberadamente un vencimiento del watchdog ni se reinició Ubuntu. Se comprobó reinicio automático real tras corregir una incompatibilidad del control de rama con Git worktrees. La ruta de HEAD se obtiene con Git. El segundo supervisor terminó con código 73. Un reinicio controlado en pleno escaneo conservó la tarea y su segundo intento acabó correctamente en 13.875 ms.

Se mantienen `tbc-control-center.service`, `tbc-plug.timer` y el servicio puntual `tbc-plug.service`. El temporizador preexistente había disparado antes del cambio. Se probó el disparo manual de la unidad con su extensión y la deduplicación. No se cambió la configuración de Tailscale ni se habilitó Funnel.

- CPU del servicio limitada al equivalente a 1,8 núcleos, prioridad nice 10, memoria alta de 2.500 MiB y máxima de 3 GiB, límite de 96 tareas. El servicio de Ollama es independiente de este grupo.
- Se aplazan tareas no esenciales si quedan menos de 1.500 MiB de RAM disponible o 6 GiB de disco, si se supera el 90 % de swap o si algún sensor alcanza 90 °C. Los trabajos multimedia seleccionados en curso pueden suspenderse y continuar. En la primera pasada, con 94 °C, solo se despachó Seguridad. En la última se registró suspensión y continuación térmica del agente 31.
- Último recorrido completo en 51 segundos de reloj, 46,797 s acumulados de procesos y 28,526 s de CPU medida en los hijos. Máximo RSS individual de 88.560 KiB. Pico de memoria del grupo de 181.276.672 bytes en ese arranque. En otra pasada se observó aproximadamente 1,8 GB de caché de archivos cargada al grupo. Muestra posterior en reposo de 8.232.960 bytes de memoria anónima, RAM disponible 6.285 MiB, swap usada 2.215 de 4.095 MiB y disco libre 316.435 MiB. No son garantías de consumo durante una transcodificación completa.

## Acceso y seguridad

La portada enlaza a `/agents` en el panel local y HTTPS privado. La cuenta de biblioteca `tbc` permite consultar. El usuario `operator` de `/agents/manage` utiliza una credencial independiente que permanece únicamente en el estado privado local. Consultar con el usuario propietario, sin copiarla al historial, informe o Git. La portada social original continúa en modo lectura.

Las órdenes solo se procesan por POST en `/agents/control` con rol de operador, origen exacto, tamaño y formato restringidos, lista cerrada de cinco acciones y firma CSRF por destino, versión y caducidad de diez minutos. Una operación válida cambia la versión y se audita. El navegador no suministra ejecutables, archivos ni argumentos de shell. La pausa permite terminar el trabajo en curso. Detener cancela y bloquea nuevas solicitudes hasta iniciar. Reanudar vuelve al estado activo. Ejecutar agrega una solicitud si el agente está activo y no tiene otra pendiente. La cuenta de operador es compartida y la auditoría identifica el rol, sin atribución individual.

Se verificaron los códigos HTTP de lectura, los dos niveles de acceso, rechazo de origen ajeno, usuario sin privilegios, CSRF ausente o manipulado, destino modificado, acción arbitraria y repetición. Se comprobó pausa y reanudación del departamento Negocio, parada, inicio y ejecución de SEO, y una orden de Seguridad por HTTPS con certificado validado. La prueba se hizo desde Ubuntu. Chrome con sandbox pasó escritorio y emulación iPhone 13 en ambas orientaciones con 32 tarjetas y botones de al menos 44 píxeles. WebKitGTK pasó a 390 píxeles. **Sin ejecutar en un iPhone físico ni desde otro nodo de la red privada.**

## Consolidación y pruebas reproducibles

El respaldo previo en `.tbc-media/agents/recovery` conserva scripts, pruebas, documentación, manifiestos de paquete, unidades y copia del catálogo. La auditoría incluyó inventario Git, comprobación de sintaxis de módulos JS, TS, Python, shell y JSON, revisión de controles de escritura, dependencias, unidades, CI y compilación. No equivale a una auditoría externa. Los cambios de biblioteca y créditos ya existentes en el árbol se consolidan en el mismo commit local para que el centro se pueda recuperar.

Los seis fallos de Pages procedían de muestras que carecían de la autorización DAM exigida por el publicador. Se completó la preparación exclusivamente en las muestras aisladas y se añadieron rechazos por ausencia de evidencia, hash distinto, prohibición comercial, revocación y canal incorrecto. El control de producción se conservó. Estas pruebas de regresión no conceden permisos a los originales.

| Prueba | Resultado |
|---|---|
| `npm test` | 61/61, incluidas 15 de Pages |
| `node --test monetization/readiness.test.mjs` | 4/4 |
| `npm run check` y `npm run build` | Cero errores, dos sugerencias, 44 páginas generadas |
| `npm run test:browser` | Chrome con sandbox, cuatro galerías, 41 fichas, catálogo dinámico y alternativas, restauración de compilación normal |
| `python3 -B scripts/agents/test_queue.py` | Tres pruebas de prioridades, presión, dependencias, recuperación, pausa y límite de intentos |
| `python3 -B scripts/agents/test_export.py` | Reproducción de marca privada desde copia real y rechazo de crédito distinto |
| `node scripts/agents/check_editorial.mjs` | 16 informes privados sobre 25 SHA y siete canales |
| `node scripts/agents/check_center.mjs` | Lectura, controles negativos y visualización. La opción `--controls` cambia brevemente el estado de Negocio y SEO |
| `python3 -B scripts/agents/check_live.py` | HTTP y HTTPS privados. La opción `--run-security` solicita Seguridad |
| `python3 -B scripts/plug/webkit_check.py --agents` | WebKitGTK de Ubuntu |
| Pruebas de catálogo y créditos, `verify.py` y `check.mjs` de Plug & Publish | Cuatro pruebas, cotejo de SQLite y derivados y 54 rutas privadas |

Los datos de operación quedan bajo `.tbc-media/agents`. `queue.db` contiene registro, tareas, eventos y salud. `inventory.json`, `visual.json` y los informes editoriales son privados. Los manifiestos `before` y `after` permiten repetir el cotejo. Los listados y las rutas privadas quedan fuera del commit. Para consultar las métricas originales desde SQLite en modo lectura se puede usar esta consulta.

```sql
SELECT agent, state, attempts, ms, cpu, rss, summary, blocked
FROM tasks WHERE reason = 'verificación final' ORDER BY agent;
```

## Arranque, parada y restauración

Usar la raíz local del proyecto, el usuario propietario y la rama indicada. Se requieren las dependencias multimedia existentes, Pillow, Python con SQLite, Node 26 y las unidades del panel. En este equipo Linux x64 sin AVX2 el compilador nativo generaba SIGILL. Tras reinstalar con `npm ci`, ejecutar `npm run compat:install` para el compilador WASI de igual versión. La carga se limita al compilador de Astro y WASI sigue siendo experimental. No se cambió el motor de producción.

En instalación nueva preparar primero la configuración privada de [Plug & Publish](TBC-PLUG-AND-PUBLISH-REPORT.md). `python3 -B scripts/agents/setup.py` inicializa cola y credenciales sin reemplazar una clave existente. Verificar la ubicación de Node en la unidad y adaptar una copia local si cambia. Las unidades activas ya están instaladas. Para reconstruirlas, comparar primero con las personalizaciones y respaldarlas. Instalar `scripts/agents/tbc-agents.service` en el directorio de unidades de usuario y `scripts/agents/queue.conf` en su subdirectorio `tbc-plug.service.d`.

```sh
systemctl --user daemon-reload
systemctl --user enable --now tbc-agents.service tbc-plug.timer
systemctl --user status tbc-agents.service tbc-control-center.service
systemctl --user list-timers tbc-plug.timer
journalctl --user -u tbc-agents.service -n 30
```

Para detener la automatización sin cerrar el panel, parar primero el temporizador y luego el supervisor. Una parada simple conserva el arranque automático. Para una parada persistente usar `disable --now` en esas dos unidades. Para reanudar usar `enable --now`. Si se alcanza el límite de arranques, corregir la causa y usar `systemctl --user reset-failed tbc-agents.service` antes de iniciar.

Para recuperar bases dañadas, detener además el panel y comprobar que el servicio de escaneo esté inactivo. Preservar el directorio de estado y los archivos WAL y SHM en una ubicación privada nueva. Validar las copias de `backups` mediante `PRAGMA integrity_check` y restaurarlas con la API SQLite de backup en archivos nuevos con permisos 0600. Sustituir solo después de comprobar y preservar los anteriores. Revisar las órdenes pendientes antes de iniciar, revalidar el catálogo y repetir la comprobación de accesos. Las copias diarias locales no protegen ante pérdida de disco ni incluyen claves, originales o derivados. Para volver al flujo anterior, conservar la extensión de cola fuera del directorio de unidades, recuperar los módulos previos desde el respaldo, recargar systemd y validar el panel antes de reiniciarlo. No ejecutar dos consumidores simultáneamente.

**Responsables y límites.** Coordinación e integración por Codex, con encargos especializados de QA, multimedia y editorial. El coordinador verificó los resultados integrados. Sin revisión humana independiente. Los responsables de TBC conservan la aprobación editorial, jurídica y comercial. No se activaron discos, servicios externos, producción, pagos, publicaciones ni push. La referencia exacta del commit local se obtiene con `git log -1 --format=%H -- TBC-AGENT-CENTER-REPORT.md`. El remoto no se comparó.

## Auditoría de continuidad · 30 de diciembre de 2026

Este corte se obtuvo en modo de solo lectura durante la recuperación de la sesión. Rama `tbc-plug-and-publish`, HEAD observado `4be90c80375f6c87e9e56654911697263ac6a7c0`; había cambios locales aún no integrados en gestión multimedia. Por eso el servicio activo corresponde al proceso iniciado a las 16:50 WET y no prueba que ese proceso haya cargado los cambios posteriores del árbol. La base privada `queue.db` tenía modo 0600, 32 filas de agentes y 138 tareas, todas en `done`. La evidencia de cada última tarea se consultó con SQLite en modo solo lectura; las cifras de RSS son KiB y CPU segundos.

| ID | Agente | Último resultado observado | Bloqueo funcional vigente |
|---:|---|---|---|
| 01 | Media Scanner | 25 SHA-256, 0 altas/cambios/bajas | Ninguno en el escaneo realizado |
| 02 | Media Inventory | 25 archivos, 3.201.216.764 bytes | Ninguno |
| 03 | Metadata | 25 fichas técnicas comprobadas | Ninguno |
| 04 | Classification | 17 verticales, 8 horizontales, 0 cuadradas/panorámicas | Ninguno |
| 05 | Duplicate Detection | 0 grupos duplicados, 0 apariciones retenidas | Ninguno en el inventario actual |
| 06 | Thumbnail | 25 miniaturas comprobadas | Ninguno |
| 07 | Photo Optimization | 17 derivados comprobados | Ninguno |
| 08 | Video Optimization | 8 derivados comprobados | Ninguno |
| 09 | RAW Processing | 1 derivado comprobado | Ninguno |
| 10 | DAM Manager | 25 privadas, 25 preparadas, SQLite íntegro | Ninguno |
| 11 | Visual AI | Métricas locales de 25 miniaturas (luminancia, contraste, RGB) | Sin inferencia semántica; requiere modelo visual autorizado y runtime compatible |
| 12 | Copyright | 25 SHA revisados y bloqueados para web | Derechos no verificados por pieza; aprobación humana pendiente |
| 13 | Watermark | 4 copias marcadas verificadas | Nuevas marcas solo bajo encargo privado validado |
| 14 | Editorial | 25 fichas privadas | Revisión humana pendiente |
| 15 | Licensing | 25 SHA × 8 canales, 0 usos elegibles | Sin licencia/autorización comercial demostrada |
| 16 | Social Media Planner | 7 canales, 0 solicitudes y opciones elegibles | Ninguno para planificación; no envía |
| 17 | Website Publishing | Catálogo válido, 0 entradas, 0 borradores elegibles | Publicación deshabilitada; derechos y despliegue requieren autorización verificable |
| 18 | Instagram | 25 formatos analizados, 0 elegibles | Envío deshabilitado; falta conector autenticado y autorización |
| 19 | Facebook | 25 formatos analizados, 0 elegibles | Envío deshabilitado; falta conector autenticado y autorización |
| 20 | YouTube | 7 formatos analizados, 0 elegibles | Envío deshabilitado; falta conector autenticado y autorización |
| 21 | TikTok | 7 formatos analizados, 0 elegibles | Envío deshabilitado; falta conector autenticado y autorización |
| 22 | X | 25 formatos analizados, 0 elegibles | Envío deshabilitado; falta conector autenticado y autorización |
| 23 | Pinterest | 18 formatos analizados, 0 elegibles | Envío deshabilitado; falta conector autenticado y autorización |
| 24 | Threads | 25 formatos analizados, 0 elegibles | Envío deshabilitado; falta conector autenticado y autorización |
| 25 | Marketing | Propuesta privada generada con Ollama local | Sin envío externo |
| 26 | SEO | 2 fuentes Astro/mapas revisados, 0 incidencias | Auditoría local, sin lectura de producción |
| 27 | Analytics | Ventana 24 h: 10 escaneos, 26 trabajos, 0 errores | No hay audiencia ni conversiones externas verificadas |
| 28 | Monetization | 0 ofertas; 25 activos evaluados; cobros deshabilitados | Sin transacciones ni proveedores configurados |
| 29 | Security | Privacidad, Git, loopback y Serve privado verificados | No equivale a auditoría externa |
| 30 | Backup | Dos copias SQLite verificadas, 208.896 bytes | Copias locales no cubren pérdida total del disco |
| 31 | Automation | 25 SHA cotejados; temporizador y panel activos | Dependiente de que Ubuntu siga encendido y conectado |
| 32 | Supervisor | 32 agentes; cola/seguridad revisadas; 0 fallos en siete días | Reinicio completo de Ubuntu y expiración real de watchdog no se provocaron en esta auditoría |

### Servicios y recursos observados

En la consulta actual `tbc-agents.service`, `tbc-control-center.service` y `tbc-plug.timer` informaron `active`; los tres están `enabled`; `Linger=yes`. El supervisor tenía PID vivo, `NRestarts=0`, salida 0 y watchdog configurado en 40 s. El temporizador listó el siguiente disparo de `tbc-plug.timer` aproximadamente quince minutos después del anterior. El servicio declara `CPUQuota=180%`, `MemoryHigh=2500M`, `MemoryMax=3G`, `TasksMax=96`, `Nice=10` y `NoNewPrivileges=yes`. `MemoryCurrent` del grupo era 1.826.107.392 bytes durante la observación; incluye caché del grupo y no representa RSS del proceso ni una medición de pico.

### Evidencia y límites del corte

Comandos de solo lectura usados: `git status -sb`, `git branch --show-current`, `git remote get-url origin`, `git rev-parse HEAD`, `systemctl --user is-active/is-enabled/show/list-timers`, `loginctl show-user -p Linger` y consulta SQLite con URI `mode=ro`. No se inició, detuvo ni reinició ningún servicio; no se ejecutó una tarea nueva ni se modificó el catálogo multimedia. La consulta acredita el estado de cola y servicios observado, no una revisión física en iPhone, una entrega a redes, una publicación, ni la carga del código local sin commit.

### Revisión posterior de Media Management · 30 de diciembre de 2026, 20:59 WET

Lectura de SQLite confirmó `user_version=4`, 25 registros `managed` en estado `active`, `management_control=(revision 0, dirty 0)`, 32 agentes y 140 tareas, todas en `done`. El timer completó el ciclo de 20:48:40 y quedó programado para 21:03:40; el supervisor, panel y timer seguían activos; el supervisor reportó `NRestarts=0`, `ExecMainStatus=0`. Las tareas nuevas 139–140 fueron ejecuciones de Seguridad, no tareas de gestión multimedia. No se provocó cambio de estado ni se ejecutaron operaciones de gestión.

Validación estática: `node --check scripts/plug/manage-http.mjs`, `node --check scripts/plug/manage-view.mjs` y análisis AST con `python3 -B` de `management.py`, `test_management.py` y `worker.py` terminaron sin errores. No se ejecutó `test_management.py`: su flujo integral incluye eliminación definitiva de fixtures, que esta revisión excluyó. Sin prueba HTTP autenticada end-to-end adicional en esta revisión.

### Revisión final independiente · 30 de diciembre de 2026, 21:09 WET

Se repitió consulta read-only después de las pruebas: schema v4, 25 elementos `active`, revisión 0 y `dirty=0`; cola con 32 agentes y 143 tareas `done`, 0 pendientes. `tbc-agents.service`, `tbc-control-center.service` y `tbc-plug.timer` continuaban activos/habilitados; el supervisor mantuvo el mismo PID, `NRestarts=0`, `ExecMainStatus=0`. El timer conservó su cadencia de 15 minutos. No se reinició ninguna unidad.

Pruebas del backend y alcance exacto:

- `python3 -B scripts/plug/test_management.py`: 4/4 pasaron. Usó un subdirectorio temporal privado y copias de dos PNG originales; verificó selección/operación múltiple, exclusión, archivado, bloqueo de reincorporación tras escaneo fixture, restauración, papelera, frase errónea y borrado definitivo solo de la copia temporal, symlink, revisión obsoleta, bloqueo concurrente y recuperación de intención.
- `node scripts/plug/check_management_http.mjs`: pasó en un servidor separado de loopback. Verificó 25 registros, operador, lectura `tbc`, origen inválido, CSRF inválido, catálogo sin cambios, y escritorio/iPhone emulados sin desbordamiento horizontal.
- Manifiesto SHA-256 de los 25 originales cotejado antes y después; coincidencia exacta. Hash agregado: `b8ab615d2ae661ea91c1649deb9f7278f6c64b1442d0a7b48cbfa9cb7847f1d6`.

Estas pruebas no son una prueba física de iPhone ni una comprobación desde otra identidad Tailscale. Las pruebas HTTP escribieron solo dos eventos de denegación autenticada de operador, como esperaba el test; estados y revisión de SQLite permanecieron intactos. No se procesaron derivados nuevos ni se publicaron obras.

### Continuidad y comprobación final de sesión · 30 de diciembre de 2026

Se regeneraron en secuencia los informes privados de los agentes 12 y 14–28 con los datos actuales del catálogo. `check_editorial.mjs` los aceptó: 16 informes, 25 SHA, siete canales, cero solicitudes elegibles, cero cobros. Marketing utilizó el modelo local; sus salidas siguen siendo borradores privados. Los agentes 1–11 y 13 ya tenían pruebas locales independientes registradas en este informe; sus artefactos derivados no se cambiaron durante esta fase.

## Cierre de despliegue · actualización 2026-12-30

Las notas de checkpoints anteriores que decían que no existía push, PR o publicación describían el estado de ese momento. Después, PR #17 a #20 se integraron sin force push. PR #20 pasó GitHub CI, Cloudflare Pages y Workers Builds; `main` `2a9981a` pasó CI `52862269435` y Pages deployment `484de8a2-9e68-4b12-acec-b2e15e507422` quedó activo. Esto acredita la web pública, no convierte los agentes de terceros en integraciones activas.

Los 32 agentes conservan **23 capacidades locales verificadas y 9 parciales/bloqueadas** por modelos, credenciales, aprobaciones o datos externos ausentes. Las redes no publican, monetización no cobra, Visual AI avanzado no dispone de modelo autorizado, y los derechos de cada obra siguen pendientes. El catálogo permanece vacío. TBC Control Center, supervisor, timer y acceso tailnet fueron verificados activos al cierre.

La cola persistente contiene 32 agentes y 154 tareas `done`, 0 `queued`/`running`; el heartbeat del supervisor avanzó tras el reinicio. `npm run orchestrate` pasó sus cinco checks de historial, seguridad, Astro, QA y navegador. `npm audit` reportó cero vulnerabilidades. El panel y supervisor se reiniciaron con respaldo previo, permanecen activos/habilitados y con cero reinicios reportados. `check_center.mjs --controls` pasó Desktop Chrome, iPhone 13 emulado vertical y apaisado, e inició/pausó/reanudó controles autorizados. `webkit_check.py --agents` pasó en WebKitGTK Ubuntu. `check_live.py --run-security` pasó por HTTP y HTTPS tailnet-only y verificó el agente Seguridad. Media Management pasó seis pruebas temporales; el panel real permitió lectura autenticada y rechazó escritura anónima/lectora.

Las pruebas públicas no demostraron una conexión de publicación para Instagram, Facebook, YouTube, TikTok, X, Pinterest o Threads: los siete agentes ejecutaron análisis y prepararon estado privado bloqueado por falta de aprobación y credenciales. Website Publishing prevalidó un catálogo vacío, pero no desplegó. Analytics usó solo auditoría local y Monetization no preparó cobros. Por tanto, estos agentes no se presentan como integraciones externas activas.

El build público local pasó con cero medios. Un checkpoint del 30 de diciembre registró que todavía no había push/PR ni despliegue. En la fase posterior se publicó la versión validada en `main` `824c7b740404493b5d4ab30aa86516860135b718`, deployment Pages `3544df5f-e91a-44e4-b637-f9374371e3ca`. En esta fase `git ls-remote` confirmó ese SHA remoto y las rutas públicas de inicio y catálogo, más `www`, respondieron HTTP 200. El build local de esta fase contiene cero medios nuevos; no se hizo otro push ni despliegue.

## Revalidación de cola y supervisor · 31 de diciembre de 2026

En la fase de preparación privada, el supervisor permaneció activo y habilitado. Se endureció el umbral de presión térmica y el consumidor intenta adquirir el lock del proyecto antes de ejecutar una tarea; así comparte la exclusión mutua que emplea la ingesta multimedia y no ejecuta a la vez un trabajo pesado independiente. La prueba de cola retuvo una tarea mientras el proyecto estaba bloqueado y la completó después de liberar el lock. `python3 -B scripts/agents/test_queue.py`: **3/3 correctas**. La suite del repositorio terminó **68/68**; no se realizó aquí una nueva ejecución individual de los 32 agentes. Se mantienen los estados documentados arriba: 23 capacidades locales verificadas y 9 parciales/bloqueadas, sin publicar en redes ni cobrar.
