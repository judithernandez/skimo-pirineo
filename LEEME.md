# Skimo Pirineo

Planificador de esquí de montaña para el Pirineo. App web instalable (PWA): en Android se instala como una app más.

## Qué hace
- **Zonas**: mapa con las zonas oficiales de aludes coloreadas por riesgo (hoy y mañana). Cada zona: nivel por altura, problemas de aludes con orientaciones y alturas, el porqué (estructura del manto, actividad, tendencia, con botón para traducir) y previsión de 11 días a 2.200 m.
- **Ruta**: sube un GPX. La parte en tramos, mide con el relieve la pendiente bajo los esquís y la máxima en 40 m alrededor, y cruza cada tramo con el boletín (método de reducción) y la previsión. Mapa 3D con la ruta coloreada, perfil por tramos y franja de pendientes. Guarda las últimas 8 rutas en el móvil.
- **Punto**: toca el mapa en cualquier sitio: altitud, pendiente, orientación, riesgo a esa altura y previsión allí.
- **Capas**: topográfico o satélite, relieve sombreado, pendientes del terreno (30-35°, 35-40°, 40-45°, más de 45°) y vista 3D.
- **Sin conexión**: guarda los últimos boletines, la previsión y los mapas que hayas visto.

## Datos (en directo)
- Boletines de aludes: feed europeo EAWS (static.avalanche.report), con Météo-France, Aragón, ICGC, Lauegi y Andorra.
- Previsión, nieve caída, cota del 0 °C y espesor modelado: Open-Meteo.
- Relieve y pendientes: Terrarium (AWS Open Data). Mapa: OpenTopoMap y Esri.

## Publicarla (una vez, desde el ordenador)
La app tiene que estar en una dirección https para poder instalarse.

**GitHub Pages (gratis, permanente)**
1. En github.com, crea un repositorio nuevo, por ejemplo `skimo-pirineo`, público.
2. «Add file» → «Upload files» y arrastra **todo el contenido** de esta carpeta (todos los archivos sueltos: no hay subcarpetas). Commit.
3. Settings → Pages → Source: «Deploy from a branch», rama `main`, carpeta `/ (root)`. Guardar.
4. En 1-2 minutos estará en `https://TU-USUARIO.github.io/skimo-pirineo/`.

Nota: ejemplo.gpx es tu track de los Pérics; si el repositorio es público, cualquiera podrá verlo. Bórralo si no quieres compartirlo (el botón de ejemplo dejará de funcionar).

## Instalarla en el móvil
- **Android (Chrome)**: abre la dirección → menú ⋮ → «Instalar aplicación». Queda en el cajón de apps con su icono y se abre a pantalla completa.
- **iPhone (Safari)**: compartir → «Añadir a pantalla de inicio».

## Si quieres el archivo .apk
Con la app ya publicada: entra en https://www.pwabuilder.com, pega la dirección, «Package for stores» → Android → descarga el .apk (o .aab para Google Play).

## Límites
- La pendiente sale de un modelo de relieve de unos 7 m: no ve resaltes, cornisas ni canales estrechos.
- El espesor de nieve es del modelo meteorológico (celda de varios km): orientativo.
- El tipo de nieve es una deducción a partir de la meteo y del boletín, marcada como «deducido».
- Es una ayuda para planificar. No sustituye al boletín oficial ni al criterio en el terreno.
