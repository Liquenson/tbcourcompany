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
- `npm test` en el corte previo a la fase actual: 61/61 correctas, incluidos gates DAM, Copyright, canal, estado público y no publicación por defecto.
- Las nuevas rutas web declaran el catálogo vacío mientras no haya piezas autorizadas. La compilación integrada y la comprobación final de dist están pendientes.

## Tareas pendientes

Para habilitar un catálogo comercial más adelante: registrar evidencia legal y editorial por obra/SHA, condiciones de licencia y territorio/uso, validar identidad fiscal/contractual y política de devoluciones, seleccionar solo un proveedor sandbox dentro de la cuota gratuita y probarlo sin crear transacciones reales. Cualquier activación de cobros reales o publicación externa necesitará autorización específica.
