# OpenIFE

Plataforma Open In-Flight Entertainment sin servidor de aplicaciones a bordo. La demo local no requiere AWS ni Gemini: telemetría, catálogo, pedidos y respuestas de reserva funcionan localmente.

## Demo web

[Cabina](https://carlostcdev.github.io/open-ife/) · [Tripulación](https://carlostcdev.github.io/open-ife/crew/) · [Administración](https://carlostcdev.github.io/open-ife/admin/)

La demo de GitHub Pages guarda los datos en el navegador y simula la telemetría y el asistente. Para probar chat o llamadas, abre dos pestañas de cabina, selecciona un asiento distinto en **Ajustes** y abre **Conectar** en ambas. La reproducción de películas usa fuentes HLS externas.

`npm run build:pages` compila las tres aplicaciones en `dist/pages`. El workflow de Pages publica ese directorio desde `main`.

## Demo local

```bash
npm install
npm start
```

Validación disponible: `npm run build`, `npm run typecheck`, `npm test` y `npm run test:e2e`.

La infraestructura SAM y OpenAPI se encuentra en `infrastructure/`; no se despliega automáticamente.
