# TBC Our Company · retirada de medios de prueba y CMS por categorías

## Alcance

El catálogo público candidato se ha vaciado por completo. Los objetos multimedia que estaban referenciados por la versión pública anterior se retiran del árbol desplegable; no se han restaurado archivos retirados por el propietario ni se han copiado archivos desde bibliotecas privadas. La retirada no borra Git history, respaldos ni originales locales.

## CMS privado

- El panel incorpora la ruta autenticada `GET/POST /library/categories`.
- La edición exige el usuario operador, validación CSRF, origen permitido, cuerpo limitado y validación estricta del árbol.
- Las categorías se cargan desde configuración privada; el número de categorías y niveles no está fijado en código.
- El descubrimiento es recursivo. No sigue enlaces simbólicos, rechaza traversal y conserva las rutas bajo la raíz de medios configurada.
- Guardar crea las carpetas faltantes con permisos privados, conserva una copia anterior y añade una entrada de auditoría SQLite.
- La clasificación adjunta identificador y ruta de categoría a la ficha DAM; las categorías nuevas quedan sin asignar hasta clasificarse y no habilitan publicación.
- El panel mantiene la separación entre autorización, derechos, estado privado y publicación.

## Bloqueo de reincorporación y cola

Los SHA de material de prueba retirado se mantienen en el estado privado de retirada y se excluyen del procesamiento y de la autorización automática. Las tareas multimedia pendientes de ese lote se cancelaron localmente. La sincronización futura no debe recuperar copias de seguridad ni archivos ausentes; un hash retirado queda en revisión privada.

## Marca de agua reutilizable

La política de marca de agua usa el texto `© TBC Our Company`, Inter Light 300, color `#EEE9E1`, opacidad 65 % y márgenes 2,5 %. El motor resuelve la fuente desde el archivo Inter versionado con su licencia SIL OFL 1.1, comprueba los SHA-256 de fuente y licencia y confirma la familia/estilo mediante Pillow antes de renderizar. No se generaron derivados de contenido de prueba en este cambio.

## Pruebas ejecutadas

- Catálogo público vacío y comprobación de medios: 0 elementos y 0 archivos multimedia en el staging de Pages.
- `npm test`: 84/84 pruebas satisfactorias.
- Pruebas Python de CMS: 5/5; incluyen árbol recursivo, 75 categorías, traversal, enlaces simbólicos, persistencia privada, respaldo y auditoría.
- Pruebas Python de marca de agua: 4/4; política exacta, fuente Inter Light real, licencia y render de ejemplo sintético.
- Pruebas de política de propietario/retiro: 3/3; SHA retirado no se autoaprueba al reaparecer.
- `npm audit`: 0 vulnerabilidades.
- `npm run check`: 82 archivos, 0 errores, 0 advertencias, 0 avisos.
- `npm run build`: compilación estática válida; staging multimedia vacío.
- Playwright/Chromium: inicio y archivo con catálogo no disponible, vacío y sintético; diseño responsive, accesibilidad, filtros y estado vacío verificados. Los medios de esta prueba fueron fixtures sintéticos temporales y no se incorporaron al build ni al catálogo.
- Cloudflare REST: zona activa y proyecto Pages vinculado, sin exponer credenciales.
- Panel local y Tailscale: sin autenticación, 401; como operador, 200. La lectura y una escritura no-op del árbol con CSRF devolvieron 200/303 y el SHA de la configuración quedó idéntico. Chromium a 390×844: sin desbordamiento, control táctil de 48 px.

## Coste y estado de publicación

No se contrataron servicios ni se activó facturación. La compilación local no consume cuota del proveedor. La publicación de esta versión vacía queda condicionada al CI y a la comprobación HTTP posterior al merge. Hasta ese momento, este documento no afirma que el dominio público ya haya cambiado.

## Recuperación

La retirada del catálogo se puede revertir restaurando el commit previo solo con una nueva decisión explícita de contenido. Los respaldos privados del catálogo y los originales no se borraron. Para recuperar la operación del CMS, validar primero `npm run check`, las pruebas Python y la autenticación del operador; después reiniciar únicamente el servicio de usuario de TBC y comprobar `/library/categories` en acceso local/Tailscale. No vaciar la cola ni reconstruir el catálogo desde Git history.
