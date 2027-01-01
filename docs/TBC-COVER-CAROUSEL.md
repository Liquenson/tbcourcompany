# Portadas principales de TBC Our Company

El catálogo público puede marcar fotografías aprobadas con `featured: true`. La página de inicio usa hasta cuatro de esas piezas en el carrusel de portadas. El orden visible se fija en los títulos aprobados del catálogo; el CMS privado conserva las categorías y subcategorías configurables y no publica sus nombres o rutas locales.

El carrusel cambia cada tres segundos, hace un fundido suave, ofrece controles táctiles de 44 px (48 px en móvil), pausa cuando se oculta la página y respeta `prefers-reduced-motion`. El resto de navegación, el logotipo y las redes existentes se mantienen.

Las fotografías de entrada se tratan como ediciones finales. La preparación solo corrige la orientación de presentación cuando haya etiqueta EXIF, reduce el lado largo a un máximo de 2560 px, convierte a WebP y genera la miniatura desde el derivado con la marca. No aplica ajustes de color ni recortes. La marca se renderiza con la política compartida `tbc-watermark-v2` (Inter Light 300, `© TBC Our Company`, 65 %, marfil, margen 2,5 %). Un fallo de fuente o render bloquea la salida.

Cada derivado se identifica por SHA-256; el original sigue fuera del repositorio. La selección de portada no concede derechos ni aprobación editorial. El proceso de publicación sigue exigiendo derechos por SHA, aprobación editorial, límites de tamaño y cuota vigente.
