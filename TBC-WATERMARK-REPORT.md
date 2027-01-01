# TBC Our Company · política de marca de agua

## Estado

Implementación reutilizable validada en código. No se generaron marcas ni derivados de las obras que el propietario identificó como material de prueba y retiró del catálogo.

## Política oficial

- Texto exacto: `© TBC Our Company`.
- Fuente incluida: Inter v4.1 Light, peso 300, distribuida bajo SIL Open Font License 1.1.
- Color `#EEE9E1`, opacidad 65 %, esquina inferior derecha, márgenes 2,5 %.
- Capa transparente, tracking proporcional y sombra sutil condicional.
- El renderer usa la fuente incluida por ruta fija y valida el SHA-256, el contenido/hash de la licencia y la identidad real `Inter / Light` con Pillow. No se acepta fallback silencioso.
- El perfil está separado de la autoría, derechos, autorización comercial y estado editorial.

## Integración

La política central se consume desde Creative Studio, Copyright/Watermark y los flujos de derivados. El helper genera overlays transparentes para foto o vídeo. No se añade otra marca a derivados que ya la lleven. La automatización de nuevos medios permanece privada hasta el control de integridad, revisión técnica, política de derechos y autorización editorial que corresponda.

## Verificación

- Fuente y licencia cotejadas por SHA-256 con los valores fijados en la política.
- Pillow confirma `('Inter', 'Light')` usando el archivo incluido.
- Pruebas de watermark: 4/4; cubren configuración exacta, fuente, licencia, opacidad, márgenes y render sintético claro/oscuro.
- El staging web actual contiene cero obras y cero objetos multimedia.
- No se produjo ni publicó ningún derivado audiovisual en este cambio.

## Límites

La prueba sintética valida parámetros y render técnico, no criterio artístico ni calidad de una obra. No se afirma que contenido retirado se haya regenerado, recuperado o publicado. El despliegue de la política web y del catálogo vacío queda sujeto a CI y verificación pública posterior.

Coste adicional: **0 €**.
