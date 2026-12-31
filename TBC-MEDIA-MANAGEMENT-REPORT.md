# TBC Media Management · informe de implementación

## Estado

**Implementación local activada y pruebas verificadas.** Control Center y supervisor se reiniciaron después de respaldar sus unidades y confirmar que la cola estaba vacía. No se ha movido, renombrado, editado ni eliminado ningún original real. No se ha publicado contenido.

## Inventario real y catálogo

La fuente contiene 25 archivos: 17 fotografías PNG, una fotografía RAW Sony ARW, seis vídeos MOV y un vídeo MP4. El inventario suma 3.201.216.764 bytes. El cotejo final abrió cada original con `O_NOFOLLOW` y comprobó SHA-256 y tamaño contra el catálogo privado: **25/25 coinciden**, cero altas, bajas o cambios. No se imprime ningún nombre de original en la evidencia.

El catálogo SQLite local está en schema v4, íntegro y con 25 registros administrados en estado activo. No hay papelera ni registros archivados/eliminados; el inventario real no presenta duplicados. Los 25 siguen privados y pendientes de revisión editorial y derechos. El crédito artístico no altera la titularidad ni concede permisos.

## Arquitectura implementada

- `managed` asigna UUID por aparición y guarda nombre, SHA-256, bytes, estado, ubicación lógica, captura de metadatos/derechos/crédito, origen de restauración y fechas de papelera/eliminación.
- `management_log`, `management_intent`, `management_confirm` y `management_control` registran actor/acción, recuperación, confirmación temporal, revisión y cambios pendientes de sincronización.
- Se utiliza el lock `dispatch.lock` compartido con el supervisor y el lock único del catálogo Plug & Publish. Una tarea multimedia ocupada bloquea la gestión en vez de consumir reintentos o competir.
- La papelera privada configurada está fuera de la raíz monitorizada, con modo 0700 y en el mismo dispositivo para el movimiento atómico sin sobrescritura. No se incluye la ruta local en este informe.
- Archivar conserva el archivo en la carpeta fuente y marca su estado en SQLite. El escáner reserva las apariciones archivadas/en papelera/eliminadas para que no se reincorporen.
- La papelera no se vacía automáticamente. El borrado definitivo elimina únicamente la aparición que ya está en la papelera, tras reto de dos pasos y frase de confirmación. El backend nunca borra directamente un original desde la raíz.
- Cada cambio invalida aprobaciones editoriales pendientes y sincroniza los agentes de inventario, metadatos, clasificación, duplicados, derivados, DAM, copyright, editorial, licencias, planificador, web, redes, analítica y monetización. La restauración no restaura aprobaciones de publicación.
- La UI filtra por estado/tipo/texto, selecciona una o varias piezas, suma cantidad y bytes, y ofrece exclusión, archivo, papelera, restauración o confirmación definitiva.

## Controles de seguridad

- La ruta requiere el usuario Basic `operator`. El usuario `tbc` conserva acceso de lectura a la biblioteca y recibe 403 en `/library/manage`. La cabecera `Host` no autentica; solo se validan origen, CSRF firmado con revisión y tiempo, método, tipo/tamaño de cuerpo y lista cerrada de acciones.
- La ruta exige origen local exacto o hostname Tailscale configurado. No acepta comandos del navegador. La ruta de archivo procede del UUID/SHA del catálogo, no de parámetros de ruta.
- Los archivos se abren con `O_NOFOLLOW`; se rechazan enlaces, hardlinks, cambios durante lectura, nombres con traversal y destinos existentes. `renameat2(RENAME_NOREPLACE)` más fsync evita sobrescrituras y el movimiento parcial se reconcilia mediante intents.
- La autenticación se comprueba antes de abrir SQLite. Los intentos anónimos no escriben filas; el aviso de journal está limitado a uno por minuto. Las solicitudes denegadas autenticadas sí generan auditoría.
- Copias de checkpoint de catálogo y cola: 266.240 bytes, ambas modo 0600 e `integrity_check=ok`, bajo `.tbc-media/management/backups/`. Se mantiene el respaldo anterior del checkout y las unidades.

## Pruebas ejecutadas

Todas las pruebas de estado se hicieron con copias temporales de dos PNG reales dentro de `.tbc-media/management/test-*`; solo esas copias se eliminaron durante la limpieza del temporal.

| Prueba | Resultado |
|---|---|
| `PYTHONDONTWRITEBYTECODE=1 PYTHONPATH=scripts/plug python3 -B -m unittest -v test_management test_worker` | 6/6 correctas: acciones múltiples, estados, reescaneo que respeta archivo, papelera, restauración, frase incorrecta, eliminación final temporal, recuperación de intent, lock de concurrencia, symlink, revisión obsoleta, catálogo y orientación. |
| `node --check` de rutas HTTP, vista y prueba HTTP | Correcto. |
| `node scripts/plug/check_management_http.mjs` | Correcto en servidor aislado y en el panel activado. Verificó roles, origen/CSRF, 25 registros, selección 1/2, filtros y ausencia de cambios de estado. Una prueba mantuvo un lock SQLite e hizo confirmar 403 aun cuando la fila de auditoría no se pudo escribir. |
| Navegador Chromium local | Desktop Chrome, iPhone 13 emulado vertical y apaisado: selección 1/2, tamaño calculado, filtros, sin desbordamiento y botones táctiles. WebKitGTK en Ubuntu pasó el diseño de 390 px. No se hizo prueba física de iPhone. |
| `npm test` | 64/64 correctas. |
| `npm run test:browser` | Correcto: navegador, catálogo sintético y desconectado, y build estático sin medios heredados ni referencias a `/galeria/`. |
| `npm run check` | Pasó después del ajuste: 0 errores, 0 warnings, 0 hints. |
| `scripts/plug/verify.py` | Correcto: integridad SQLite y copias, inventario privado y derivados verificados. |
| SHA-256 de originales | Cotejo final directo 25/25, tamaños idénticos, total 3.201.216.764 bytes. |

## Recursos y servicios

- Medición local al cierre: `.tbc-media/plug` 94.296.781 bytes; `.tbc-media/agents` 12.639.288 bytes; copias de recuperación 267.516 bytes; papelera vacía. La medición incluye artefactos privados y no se versiona.
- Papelera privada: cero entradas al momento del informe. Los archivos reales siguen en su ubicación original.
- `tbc-control-center.service`, `tbc-agents.service` y `tbc-plug.timer` están activos y habilitados; Tailscale Serve continúa tailnet-only. El supervisor tiene `CPUQuota=180%`, `MemoryHigh=2500M`, `MemoryMax=3G` según la última medición.
- Panel y supervisor reiniciados tras respaldo de unidad y cola sin trabajo; ambos activos, `NRestarts=0`, `ExecMainStatus=0`. En la muestra al cierre el cgroup del panel consumía 35.323.904 bytes y el del supervisor 10.395.648 bytes. `check_live.py` pasó por HTTP loopback y HTTPS privado Tailscale. El supervisor mantiene CPU 180%, `MemoryHigh=2500M`, `MemoryMax=3G`, watchdog 40 s, tareas concurrentes limitadas y linger. El sistema tenía 6.429.749.248 bytes disponibles de RAM y 908.660.736 bytes libres de swap; son lecturas instantáneas, no picos de las pruebas.

## Límites y recuperación

- La prueba de iPhone usa emulación Chromium; no se pudo validar un iPhone físico ni Safari real.
- No se hizo borrado definitivo de contenido real; solo de una copia temporal de prueba. No hay autorización editorial/derechos para publicar las 25 obras.
- Para recuperar una operación interrumpida, el siguiente proceso adquiere `dispatch.lock`, verifica SHA-256 en origen/destino y termina o cancela el intent sin sobrescribir. Antes de restaurar una base, conservar catálogo/WAL/SHM existentes, verificar `PRAGMA integrity_check` del checkpoint y usar SQLite backup hacia un archivo nuevo con modo 0600.
- Para revertir el panel: conservar DB y respaldos; restaurar desde el checkpoint solo si se verifica íntegro y se ha preservado el estado actual. No borrar la papelera ni borrar manualmente intents. Validar `systemctl --user status`, `/library`, `/library/manage` y `/agents` antes de considerar recuperado el servicio.

**Pendiente:** prueba desde iPhone físico, CI del SHA candidato, validación administrativa Cloudflare Pages y resolución de la copia heredada que una consulta previa observó pública. Los commits `3845475` y merge local `a7b17fd` están en la rama exclusiva; no se ha hecho push ni despliegue.

## Preparación privada de la biblioteca · 31 de diciembre de 2026

Se configuró el lector local para usar la ruta autorizada de Ubuntu desde el archivo privado con permisos 0600. El escáner ahora acepta un inventario plano, sigue rechazando enlaces simbólicos y clasifica por tipo y orientación detectada. Se redujeron hilos de FFmpeg y el supervisor comparte el lock del proyecto para no competir con una ingesta manual. La rama de trabajo y el origen se verificaron antes de editar.

- **Inventario y fuente:** 25/25 hashes SHA-256 cotejados después del procesamiento contra el manifiesto privado; los 25 archivos siguen presentes y suman 3.201.216.764 bytes. Cero duplicados. No se modificó ningún original.
- **Preparación:** sincronización privada terminada con 25 originales encontrados, 24 preparados y uno omitido por el flujo estático por ser RAW; una vista previa RAW ya estaba disponible en el flujo privado. Revisión: 24 derivados verificados, 1 vista previa RAW detectada, 0 similares y 0 fallos. El directorio privado de objetos medía 48 archivos y 153.233.513 bytes al cierre de esa ejecución. No se copiaron objetos a `public/media` ni a Git.
- **Derechos:** la autorización general recibida se trata como intención de publicación, no como prueba de derechos de terceros ni de revisión editorial por obra. SQLite continúa íntegro con 25 filas, todas `private`, `rights=pending`, `editorial=pending`; no hay decisiones `approved.json`. No se crearon aprobaciones individuales ni se habilitó el publicador.
- **Pruebas locales:** `npm test` 68/68; Chromium/browser y compilación estática correctos; staging público 0 archivos multimedia nuevos; `npm run check` 73 archivos, 0 errores, 0 warnings, 0 hints; `npm audit --omit=dev` 0 vulnerabilidades; pruebas de cola Python 3/3. El chequeo previo con hint de import sin uso se repitió después de corregirlo y terminó sin hints.
- **Servicios:** `tbc-control-center.service`, `tbc-agents.service` y `tbc-plug.timer` activos y habilitados al cierre. El supervisor y el procesamiento pesado no se ejecutaron en paralelo. Se conservaron los límites térmicos y de recursos; el procesamiento terminó sin incidentes ni cambios del servicio público.
- **Producción:** no se hizo push ni despliegue en esta fase. La web pública sigue disponible; el catálogo permanece sin obras mientras falten derechos y decisiones editoriales comprobables por SHA-256.

Para continuar, adjuntar evidencia de derechos/release para cada obra pertinente y convertir solo las piezas verificadas en decisiones individuales de derechos y publicación. Después se debe formar un candidato, ejecutar CI, revisar el contenido público y desplegarlo. Las futuras incorporaciones no heredan esta autorización.

## Reanudación tras autorización individual · 31 de diciembre de 2026

El usuario confirmó la aprobación editorial y los permisos necesarios para cada una de las 25 obras actuales, incluido material de terceros cuando corresponda, y autorizó su publicación web. La declaración quedó vinculada en SQLite por SHA-256 a los 25 registros (`rights=approved`, `editorial=approved`); se conserva `visibility=private` hasta publicar derivados seguros. La declaración del usuario no se registra como prueba externa de titularidad. Los derechos para la web se mantienen separados de licencias comerciales. Las futuras incorporaciones no heredan esta autorización.

- Se cotejaron 25/25 SHA-256 originales con el catálogo privado después de la declaración; 25 obras, 18 fotos y 7 vídeos; tamaño original agregado 3.201.216.764 bytes. No se modificaron los originales.
- El caché privado tiene preparados 25 registros, incluido RAW, y 50 objetos privados (153.437.135 bytes); ninguno se ha copiado a `public/media`. El agente 13 verificó 4 marcas históricas, pero el lote requerido de 25 sigue sin derivado marcado verificado.
- El supervisor y Control Center permanecen activos. La tarea de watermark del lote está en cola: la lectura del host fue 3.980/4.095 MiB de swap usada (97%), superior al umbral existente del 90% que suspende trabajo pesado. No se anuló el límite ni se forzó procesamiento.
- Validación de esta fase: `npm test` 72/72; `npm run check` 0 errores, 0 avisos y 0 hints; browser suite Chromium superada; `check_center.mjs` superado en escritorio y emulación iPhone 13 (vertical y apaisado). Build estático local correcto: 11 rutas, 30 archivos y aproximadamente 0,51 MB, sin nuevo contenido multimedia.
- El código se integró con `origin/main` localmente, se envió a la rama de validación y se abrió [PR #22](https://github.com/Liquenson/tbcourcompany/pull/22). GitHub Actions (`52946287282`), Cloudflare Pages Preview y Workers Builds pasaron para el candidato `631fa42`; se actualizaron checkout a `v7.0.1` y setup-node a `v7.2.0`. El deployment de Preview `fe9e890b-634f-4210-af5c-9a4b13f1b8b7` responde 200 en inicio, proyectos y catálogo, con **0 obras**. La producción existente `3544df5f-e91a-44e4-b637-f9374371e3ca` y los hosts apex/`www` responden 200; el catálogo de producción también contiene 0 obras. No hubo merge a `main` ni deployment de producción.

**Estado actual:** la autorización por SHA está registrada y verificada. La validación de software pasó, pero no cubre el lote multimedia. La publicación efectiva de las 25 obras queda pendiente de liberar el bloqueo de recursos, generar y revisar marcas de agua y miniaturas, confirmar que el lote cabe en el presupuesto interno de Pages, y completar el CI del candidato multimedia, integración, despliegue de producción y verificación individual. Coste adicional observado: 0 €.

## Verificación y candidato de publicación · 31 de diciembre de 2026

Este checkpoint posterior sustituye los estados de cola y catálogo vacío descritos arriba. Se procesó el inventario autorizado mediante un único proceso multimedia a la vez. La declaración de la persona responsable se mantuvo asociada individualmente a los SHA-256 en el catálogo privado; no se presentó como prueba externa de titularidad y no habilitó licencias comerciales. Las nuevas incorporaciones no heredan esta decisión.

- **Originales:** el agente de integridad cotejó otra vez 25/25 SHA-256 y 3.201.216.764 bytes. No se modificó ningún archivo original.
- **Derivados privados:** 25 piezas listas, 18 fotográficas (incluida una vista previa RAW) y 7 vídeos; 50 objetos con marca de agua/miniatura; 96.446.773 bytes. El RAW original no forma parte del catálogo público. Cero duplicados. El preflight de `media:publish` recalculó los hashes de origen, validó 25 decisiones y reportó 25 piezas aprobadas, sin coincidencias heredadas ni objetos ajenos.
- **Staging local:** `npm run media:stage-public` copió únicamente esos 50 derivados verificados y escribió el catálogo al final de la transacción. `pages-check` aceptó el catálogo de 25 elementos. El build local produjo 36 rutas, 105 archivos, 97.157.958 bytes; el archivo mayor midió 23.131.089 bytes, por debajo de 25 MiB.
- **Exposición de hashes:** la validación privada comparó las aprobaciones por SHA de origen con los IDs públicos de derivados y encontró cero hashes de originales en el catálogo versionable.
- **Pruebas:** `npm test` pasó 75/75; `npm run check` pasó con 0 errores, 0 warnings y 0 hints; el build pasó; Chromium verificó portada, archivo, 25 fichas, 18 miniaturas decodificadas, sitemap, navegación responsive, catálogo no disponible/dinámico/inválido, integridad de derivados y degradación con el origen desconectado. Se adaptaron pruebas antiguas que asumían inventario vacío.
- **Privacidad y alcance:** `.tbc-media/` continúa fuera de Git. El catálogo versionable contiene solo campos editoriales públicos y rutas content-addressed de derivados; no incorpora originales, RAW, hashes fuente, EXIF sensible, base de datos ni declaración privada. No se publicaron posts sociales ni hubo cobros.
- **Recursos y servicios:** el trabajo multimedia corrió serializado con `flock`; durante la revalidación el proceso usó un núcleo y la CPU llegó a 65 °C. Al cierre de ese paso quedaban 5,5 GiB de RAM disponible y 3,9 GiB de swap en uso. No se cambió la política térmica ni se reiniciaron servicios. `tbc-agents.service` y `tbc-control-center.service` seguían activos.
- **Pendiente:** esta evidencia es local; no demuestra CI remoto, Preview, merge, despliegue ni disponibilidad pública. El candidato requiere CI exacto, despliegue y verificación HTTP individual. Coste adicional: 0 €.

El candidato se guardó localmente en el commit `9f85eeae82bfcd94b3e0a2da24351455499b2981`. `pages:prepush` aprobó de nuevo el historial en 839.607.475 bytes, con 60.392.525 bytes bajo el límite interno de 900.000.000. El secreto de GitHub `TBC_PAGES_APPROVED_CATALOG_SHA256` ya está configurado para el digest exacto, sin registrar su valor. Wrangler ya estaba instalado globalmente y su sesión OAuth, de permisos 0600, autenticó la cuenta, la zona activa y el proyecto; `npm run cloudflare:check` pasó. No se instaló otra copia.

El envío sigue bloqueado por el control de cuotas: la consulta oficial `GET /accounts/{account_id}/builds/account/limits` devuelve 403 con la sesión Wrangler actual, que no tiene `Workers CI Read`. La documentación oficial confirma topes Free de 500 builds mensuales de Pages y 3.000 minutos mensuales de Workers Builds, pero la API documentada de Pages solo lista proyectos/despliegues y no expone el consumo mensual de cuenta. Falta la lectura del panel para el uso actual de Pages y minutos de Workers; no se ha enviado el candidato ni disparado una Preview.

Los documentos solicitados para TBC Creative Studio V3 (`TBC-CREATIVE-STUDIO-V3.md` y `samsungred.md`) no estaban en las rutas indicadas ni en la búsqueda local disponible; por tanto, no se afirma haberlos leído ni aplicado fases que dependan de su contenido.


## Reanudación de publicación y corrección de Cloudflare · 31 de diciembre de 2026, 17:30 UTC

Se verificó la credencial local en un archivo regular 0600, sin imprimir valores. `npm run cloudflare:check` confirmó zona activa y Pages vinculado. La consulta de disponibilidad de Workers Builds respondió `has_reached_build_minutes_limit=false`; Cloudflare documenta 3.000 minutos Free/mes, pero la API no entrega minutos consumidos. Pages retiene 73 registros de deployment en diciembre (39 `success`, 13 `failure`, 21 `skipped`); no es un contador certificado de builds facturados. El límite publicado es 500 builds Pages/mes. No se halló señal de cuota agotada y la publicación prevista cabe en los límites publicados, con coste de plataforma 0 € si se mantiene el plan Free.

Se mantuvieron los commits `9f85eeae` y `18915751`; el branch local se envió por fast-forward hasta `36b350449bfb71ab448c2d0278cb51898b92f0b4`. `pages:prepush` aprobó el candidato con 839.648.798 bytes de historial, bajo el límite interno de 900.000.000. CI de GitHub `53007922039` pasó (Astro, auditoría de dependencias, pruebas de ingestión/publicación y Chromium). La primera Preview y Workers Build fallaron con `MEDIA_APPROVAL_REQUIRED`: faltaba `TBC_PAGES_APPROVED_CATALOG_SHA256` en sus entornos. La evidencia proviene del log de build, no de una inferencia.

Se respaldó la configuración anterior en `.tbc-media/production-backups/` con modo 0600. Se añadió únicamente el SHA-256 del catálogo público aprobado a los entornos Pages `preview` y `production` y al trigger de Workers Builds; no se modificaron credenciales. La lectura posterior confirmó que los tres valores coinciden con el catálogo actual. El fallo previo permanece registrado y no se oculta: falta repetir Preview con la configuración corregida. PR #22 sigue abierta; no se ha integrado ni desplegado a producción.


## Vista previa de catálogo y derivados verificada · 31 de diciembre de 2026

El commit `2ff63fb1ae6b8756de21f19f54f91cf4a79b7ab5` pasó GitHub Actions `53008841340`, Cloudflare Pages Preview `15bc02cc-2d76-4aa6-bf74-7f33d06b309f` y Workers Builds `4a9fe587-b5b7-4822-a38d-95f944deeade`. La etapa de deploy de Pages terminó `success`. El catálogo de Preview devolvió 25 obras. Se descargaron sus 50 derivados exclusivamente desde `15bc02cc.tbcourcompany.pages.dev`; 50/50 devolvieron HTTP 200, MIME WebP/MP4 correcto y SHA-256 igual al identificador de ruta. Se transfirieron 96.446.773 bytes: 43 WebP y 7 MP4. No había extensiones de originales/RAW en el catálogo. Las 37 rutas estáticas construidas (incluidas las 25 fichas de proyecto) respondieron HTTP 200. No se ha integrado la PR ni desplegado a producción todavía.

## Publicación definitiva verificada · 31 de diciembre de 2026

La PR #22 se fusionó en `main` mediante `d82d553a7dc782b773210037c0dd041c8869f0c1`; CI `53009854129` pasó y Pages deployment `3654f9bf-871d-4768-9021-ecb1ffe16a1a` quedó en producción. La PR #23 añadió crédito visible y enlazado en cada ficha individual, pasó CI `53011449857` más Preview/Workers, se fusionó como `55c22ee3e07c2a30cd5a88329fb5ebf604f272c2`, pasó CI main `53011855098` y produjo Pages deployment `7e7b4db9-dd80-48e5-8ca7-cd9c004dd9a8`.

En apex y `www` se comprobó el catálogo de 25 obras, las 25 fichas individuales con crédito y elemento multimedia correcto, y la portada. Las 50 salidas (43 WebP y 7 MP4; 96.446.773 bytes) ya habían sido comprobadas por HTTP, MIME y SHA-256 en el deployment de producción inicial; el catálogo posterior conserva exactamente el mismo digest. El directorio fuente conserva los 25 originales. El catálogo público no contiene RAW ni extensiones de originales. Las rutas legacy `/galeria/` continúan bloqueadas.

## Creative Studio V3 · integración privada inicial

El cambio local añade `/creative` al Control Center existente. Su render toma recursos del supervisor y datos de las 32 filas reales del registro; presenta 14 módulos con estados derivados de la cola y enlaces a biblioteca, fotografía/vídeo filtrados, Copyright Center, Agent Center y Control Center. La ruta es de lectura: solo operador/lector autenticados, no acepta métodos de escritura, el acceso anónimo devuelve 401 y los paths alternativos devuelven 404. Tiene CSP nonce, `font-src 'self'`, `no-store` y `nosniff`. Prueba HTTP posterior al reinicio: lector 200 y administrador 200, 32 filas en cada caso, anónimo 401. El reinicio solo afectó `tbc-control-center.service`; `tbc-agents.service` y `tbc-plug.timer` permanecieron activos y el PID del supervisor no cambió.

Antes de reiniciar se guardaron las unidades de servicio/temporizador y snapshots online de la cola y catálogo privados, todos con modo 0600; ambos snapshots pasaron `PRAGMA integrity_check=ok`. `npm test` pasó 75/75 y `node --check` pasó para ambos módulos modificados. Los nueve agentes con capacidades parciales, los bloqueos externos y las limitaciones audiovisuales permanecen diferenciados; esta página no los convierte en capacidades completas. No se instaló software ni se descargó un modelo. No se realizó una prueba física con iPhone.

La prueba de `/creative` se repitió sobre HTTPS de Tailscale Serve tailnet-only: anónimo 401, lector 200 y 32 agentes; operador 200 sobre loopback y HTTPS no se habilitó para acceso público. Una consulta que coincidió con los milisegundos iniciales del reinicio fue rechazada por conexión antes de que systemd mostrara el servicio `active`; la repetición pasó. No se modificó configuración de Serve.

La PR #24 integró el incremento local de Creative Center después de Astro CI `53014584179`, Pages Preview `5713cf1f-de89-4511-b665-bd81c6ea070f` y Workers Build `192467c0-e27e-4cf2-a88f-ea125a8f94db` pasaran. Merge `5c8b3d8b8c1d3b39c0fa49792dbcc5a9f6c668b9`; CI main `53014840732` pasó; deployment Pages `4bc0cd78-b17d-45fc-af19-0a17862e6b50` quedó activo. Catálogo y 25 fichas se comprobaron en deployment host, apex y `www`: cada uno devuelve 25 entradas y 25/25 detalles con crédito y elemento multimedia. `/creative` no se publica en Pages, solo el Control Center local lo atiende por acceso privado.

El estado vigente del supervisor mantiene una sola tarea del Media Scanner en la cola. El worker está detenido con SIGSTOP por la política automática de presión de swap (>90%); el evento de suspensión está auditado. No se envió SIGCONT ni se interrumpió el proceso, y la comprobación integral bajo candado queda pendiente hasta que el supervisor libere la tarea.
