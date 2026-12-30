# TBC Our Company · sistema de diseño

**Estado:** identidad oficial aplicada a las rutas públicas y centralizada en `public/tbc-design-system.css`. Revisión local: 2026-12-30. La hoja se sirve en el mismo sitio; no solicita fuentes a terceros.

## Identidad cromática

| Token | Valor | Uso |
|---|---|---|
| `--tbc-black` | `#080808` | Fondo principal |
| `--tbc-gold` | `#C9AA8B` | Acento principal |
| `--tbc-copper` | `#C79B7B` | Acento secundario |
| `--tbc-ivory` | `#EEE9E1` | Texto principal |
| `--tbc-cream` | `#F1EEE8` | Botones y controles |
| `--tbc-surface` | `#171411` | Superficies |
| `--tbc-black-warm` | `#0B0A09` | Fondo secundario |
| `--tbc-muted` | `#AEB8C4` | Texto secundario |

La hoja compartida declara los tokens `--tbc-*`, alias de compatibilidad para estilos existentes, modo oscuro, tipografías locales y foco visible. `pages-check.mjs` incluye solo este archivo explícito en el staging público seguro.

## Tipografía y rutas

- Cormorant Garamond variable normal e italic y DM Sans variable se empaquetan localmente desde las dependencias aprobadas en `/fonts/`.
- La hoja central está enlazada por inicio, archivo, perfil de autor, páginas editoriales, fichas de proyectos y 404.
- El Control Center privado mantiene la misma paleta y fuentes servidas desde su propia ruta privada; sus archivos no se exponen en Pages.
- La navegación pública conserva cuatro secciones de fotografía y vídeo, separadas por orientación. Las listas vacías muestran estado vacío y no inventan obras.
- El logotipo servido conserva el archivo oficial existente; no se ha cambiado por variantes no seleccionadas.

## Verificación

- `npm run check`: 0 errores, warnings o hints.
- `npm test`: 67/67 pasaron, incluidos staging seguro y protección de rutas antiguas.
- `npm run build`: 30 archivos, 506.524 bytes, 0 medios añadidos; `dist/tbc-design-system.css` presente.
- `npm run test:browser`: Chromium 159 pasó, incluidas comprobaciones de accesibilidad y estados vacíos. Antes de incluir la hoja en la allowlist el test detectó un fallo real de contraste; al corregir el staging se confirmó que la identidad global y las fuentes se cargan y la suite volvió a pasar.
- El browser local comprobó color marfil `rgb(238,233,225)`, acento oro `rgb(201,170,139)` y familia DM Sans en la cabecera; el heading editorial usa Cormorant Garamond.
- La producción se comprobó en 12 rutas de apex, `www` y el hostname único del deployment. No se hizo evaluación en hardware iPhone; la emulación móvil sí pasó.

## Límites

El cambio centraliza los tokens y fuentes; las reglas estructurales de layouts se conservan en sus componentes mientras se migran de forma incremental. No hay revisión estética humana documentada ni autorización para añadir obras multimedia al catálogo. El crédito artístico no sustituye titularidad legal ni permiso comercial.
