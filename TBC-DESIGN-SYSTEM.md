# TBC Our Company · sistema de diseño

Estado: **especificación oficial; aplicación global todavía pendiente de integración y verificación**. Fecha de auditoría: 2026-12-30.

## Identidad cromática aprobada

| Token | Valor | Uso |
| --- | --- | --- |
| `--tbc-black` | `#080808` | Fondo principal |
| `--tbc-gold` | `#C9AA8B` | Acento principal |
| `--tbc-copper` | `#C79B7B` | Acento secundario |
| `--tbc-ivory` | `#EEE9E1` | Texto principal |
| `--tbc-cream` | `#F1EEE8` | Botones y controles destacados |
| `--tbc-surface` | `#171411` | Superficies |
| `--tbc-black-warm` | `#0B0A09` | Fondo secundario |
| `--tbc-muted` | `#AEB8C4` | Texto secundario |

Variables CSS canónicas para la integración:

```css
:root {
  color-scheme: dark;
  --tbc-black: #080808;
  --tbc-gold: #c9aa8b;
  --tbc-copper: #c79b7b;
  --tbc-ivory: #eee9e1;
  --tbc-cream: #f1eee8;
  --tbc-surface: #171411;
  --tbc-black-warm: #0b0a09;
  --tbc-muted: #aeb8c4;
  --tbc-font-display: "Cormorant Garamond", Georgia, serif;
  --tbc-font-body: "DM Sans", Arial, sans-serif;
}
```

## Tipografía

- Titulares y acentos editoriales: Cormorant Garamond; cursiva con la variante Italic de la familia.
- Interfaz, navegación, controles y texto corrido: DM Sans.
- Servir las fuentes localmente desde dependencias empaquetadas. El repositorio ya declara paquetes locales `@fontsource-variable/cormorant-garamond` y `@fontsource-variable/dm-sans`, pero la auditoría encontró páginas que todavía especifican Arial, Helvetica o Georgia. La disponibilidad del paquete no verifica que la fuente se use ni que la cursiva esté cargada.

## Componentes y comportamiento

- Mantener contraste legible entre texto y superficie; probar los estados normal, hover, foco, desactivado y error.
- Usar contornos de foco visibles y superficies táctiles de al menos 44 CSS px para controles primarios.
- Respetar `prefers-reduced-motion`; las galerías deben conservar controles nativos accesibles y no iniciar reproducción con sonido.
- Mantener las cuatro galerías editoriales de fotografía y vídeo, cada una separada en orientación vertical y horizontal. Conservar proporciones; usar `object-fit: contain` en la vista editorial principal.
- La marca de agua/Crédito artístico visible es `© TBC Our Company · @cheosmoke`, con enlace a `https://www.instagram.com/cheosmoke/`. El crédito artístico no sustituye titularidad legal ni autorización de uso comercial.
- Mantener el logotipo oficial sin alterar su geometría. Las variantes de color son activos alternativos; la variante elegida no se cambia sin selección expresa.

## Estado comprobado de implementación

La portada y varias páginas siguen usando paletas anteriores (negro azulado, verde y acentos distintos) en reglas CSS superpuestas. La página de archivo también tiene colores escritos directamente. Las rutas públicas `/`, `/proyectos/`, las fichas `/proyectos/{slug}/` y `404` no consumen todavía un sistema de tokens compartido. Esta especificación no representa que esas páginas ya hayan migrado.

La página de producción que se comprobó el 2026-12-30 devuelve el título `TBC Our Company | Próximamente` y usa Arial/Georgia inline; por tanto, el sistema aprobado no está aplicado al sitio público desplegado.

## Criterios de aceptación para la integración

1. Centralizar tokens y carga de fuentes local en un layout/capa compartida, eliminando reglas de paleta antiguas que las contradigan.
2. Aplicar tokens a inicio, archivo, fichas, 404, Biblioteca privada y centros administrativos sin exponer controles privados a la web pública.
3. Confirmar que no se descargan fuentes de terceros en navegación y que el empaquetado incluye los estilos Cormorant Garamond normal/italic y DM Sans requeridos.
4. Verificar visualmente en Chromium de Ubuntu y Safari de iPhone en orientación vertical y horizontal, además de tamaños de escritorio; registrar modelo, dimensiones y resultados.
5. Ejecutar revisión de accesibilidad automatizada y manual, incluidos contraste, foco, zoom, lector de pantalla y movimiento reducido.
6. Volver a comprobar que las galerías solo incluyan obras con derechos y aprobación editorial verificados individualmente por SHA-256.

## Evidencia y límites

Esta entrega es una auditoría de fuentes y una especificación. No se ejecutó compilación ni prueba visual en esta fase. La inspección se basó en `src/pages/index.astro`, `src/pages/proyectos.astro`, `src/pages/proyectos/[slug].astro`, `src/pages/404.astro`, `package.json` y respuestas HTTP públicas. No se hizo una evaluación física de iPhone.
