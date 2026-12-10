# OpenIFE

Plataforma Open In-Flight Entertainment sin servidor de aplicaciones a bordo. La demo local no requiere AWS ni Gemini: telemetría, catálogo, pedidos y respuestas de reserva funcionan localmente.

```bash
npm install
npm start
```

Validación disponible: `npm run build`, `npm run typecheck`, `npm test` y `npm run test:e2e`.

La infraestructura SAM y OpenAPI se encuentra en `infrastructure/`; no se despliega automáticamente.
