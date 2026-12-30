# TBC Our Company · monetización

## Estado actual

**Preparación local verificada; cobros, licencias publicables y conversiones externas desactivados.** Coste adicional observado: **0 €**.

La web incorpora una ruta de catálogo en preparación. El estado actual presenta cero obras autorizadas. Las licencias fotográficas/audiovisuales, productos digitales, colaboraciones y afiliación quedan como posibilidades que requieren revisión editorial, derechos, términos, proveedor y aprobación por pieza/alcance. No se crearon enlaces de cobro ni se enviaron ofertas.

El Agente 28 (Monetization) evaluó 25 activos, encontró cero ofertas elegibles y mantiene los cobros deshabilitados. El planificador social y los siete agentes de canal solo preparan/validan borradores locales; no publican. El agente de Marketing usa el modelo Ollama local disponible y no envía contenido. Analytics agrega métricas locales de operación; no se dispone de audiencias ni conversiones comerciales verificadas.

## Controles

- Derechos y decisión editorial independientes, asociadas al SHA-256 exacto.
- El crédito artístico no implica titularidad legal ni autorización comercial.
- El catálogo público falla cerrado cuando el catálogo multimedia no coincide con la aprobación de build requerida; no hay una aprobación válida configurada.
- No se configura Stripe, PayPal, afiliación, suscripciones, descarga de obras ni cobro real.
- No se activaron APIs externas, campañas, publicaciones ni servicios con coste.

## Verificaciones

- `TBC-AGENT-CENTER-REPORT.md`: agente 28 concluyó “0 ofertas · 25 activos evaluados · cobros deshabilitados”; 16–24 sin piezas elegibles y sin envío.
- En la validación final local `npm test`: 67/67; `npm run check`: 0 errores/avisos; `npm run build`: 30 archivos, 506.524 bytes, 0 medios añadidos.
- El sitio público está desplegado en `https://tbcourcompany.com/` y `https://www.tbcourcompany.com/`; el catálogo público sigue vacío. `main` `2a9981a` pasó CI `52862269435`; Pages deployment `484de8a2-9e68-4b12-acec-b2e15e507422` está activo.

## Tareas pendientes

Para habilitar un catálogo comercial más adelante: registrar evidencia legal y editorial por obra/SHA, condiciones de licencia y territorio/uso, validar identidad fiscal/contractual y política de devoluciones, seleccionar solo un proveedor sandbox dentro de la cuota gratuita y probarlo sin crear transacciones reales. Cualquier activación de cobros reales o publicación externa necesitará autorización específica.
