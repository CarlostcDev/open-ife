# Preparación de AWS Academy

El despliegue del laboratorio está documentado en el [registro técnico](despliegue-academy.md).

## Artefactos locales

Ejecuta estos comandos desde la raíz con Node.js 22.22 o una versión admitida por `package.json`.

```sh
npm ci
npm run package:aws
npm run test:infra
sam validate --lint --template-file dist/infrastructure/template.yaml
```

`dist/infrastructure` incluye la plantilla SAM de entrega, OpenAPI, un manifiesto SHA-256 y cuatro ZIP ejecutables. El empaquetador incorpora dependencias y genera las rutas de API Gateway desde OpenAPI.

| ZIP | Handler de Lambda | Función |
|---|---|---|
| `api.zip` | `api.handler` | API REST regional y autorización |
| `websocket.zip` | `websocket.handler` | Conexión con ticket, desconexión y señalización WebRTC |
| `telemetry-provider.zip` | `telemetry-provider.handler` | Consulta periódica al proveedor de telemetría |
| `operations-events.zip` | `operations-events.handler` | Emisión de cambios de pedidos y asistencia a EventBridge |

Para cargar los ZIP manualmente en Lambda, selecciona Node.js 22.x, arquitectura arm64, el handler correspondiente y el rol existente `LabRole`. La plantilla automatiza el cableado de API Gateway, tablas, permisos de invocación, retención de registros y funciones opcionales.

## Parámetros de la plantilla

| Parámetro | Valor |
|---|---|
| `UseLabRole` | `true` por defecto. Lambda usa `arn:<partition>:iam::<account>:role/LabRole`. |
| `LabRoleArn` | ARN alternativo si el rol del laboratorio tiene otro nombre o ruta. |
| `AllowedOrigin` | Origen HTTPS de las tres aplicaciones. Con CloudFront habilitado puede omitirse para usar su dominio. |
| `AuthIssuer`, `AuthAudience` | Emisor OIDC y audiencia de los tokens de acceso. |
| `AuthJwksUrl` | URL HTTPS opcional de claves del emisor. El valor predeterminado se obtiene por descubrimiento OIDC. |
| `GeminiSecretArn`, `GeminiModel` | ARN del secreto con la clave y modelo Gemini. El secreto admite texto o JSON con `GEMINI_API_KEY`. Modelo predeterminado `gemini-3.5-flash-lite`. |
| `EnableWebSocket` | Activa API Gateway WebSocket. Requiere permiso de `LabRole` para `execute-api:ManageConnections`. |
| `StunUrls` | Servidores STUN separados por comas. Usa los proporcionados por el operador. |
| `TurnUrls`, `TurnSecretArn` | Servidores TURN separados por comas y secreto compartido para credenciales de corta duración. El secreto admite texto o JSON con `TURN_SECRET`. |
| `EnableEventBridge` | Activa el bus de operaciones y su consumidor DynamoDB Streams. Admite reintentos y entrega al menos una vez. |
| `TelemetryProviderUrl` | Endpoint HTTPS para consulta periódica. La API REST de ingesta queda disponible de forma independiente. |
| `TelemetryProviderSecretArn` | ARN de las credenciales del proveedor. Para un proveedor genérico admite texto o JSON con `TELEMETRY_PROVIDER_TOKEN`. |
| `TelemetryPollMinutes` | Frecuencia de consulta, dos minutos por defecto. |
| `EnableCloudFront` | Crea distribución CloudFront y acceso privado a los buckets mediante OAC. |
| `EnableApiAccessLogs` | Añade registros de gateway cuando la cuenta tiene habilitado un rol regional de API Gateway para CloudWatch. Los grupos de Lambda tienen 30 días de retención. |

`LabRole` debe permitir el acceso a la tabla DynamoDB, S3 y CloudWatch, además de los servicios opcionales que actives. El laboratorio determina los permisos efectivos del rol y las regiones disponibles. En una cuenta con permisos para crear roles, `UseLabRole=false` crea roles separados por función. [Restricciones IAM de AWS Academy](https://d2wc53952r2oxa.cloudfront.net/kiroworkshopv1/en/00-Workshop%20Structure.html).

La plantilla conserva la tabla y los dos buckets al retirar la pila. Los secretos se crean en Secrets Manager y se transmiten al stack mediante ARN.

## Carga de la plantilla y de los clientes

Con un bucket de artefactos existente en la región, el siguiente comando sube los ZIP y produce una plantilla con referencias S3. Usa esa plantilla para crear la pila con los parámetros anteriores.

```sh
aws cloudformation package --template-file dist/infrastructure/template.yaml --s3-bucket YOUR_ARTIFACT_BUCKET --output-template-file dist/infrastructure/packaged.yaml
```

Compila los clientes para las rutas de destino.

```sh
npx ng build passenger --base-href /
npx ng build crew --base-href /crew/
npx ng build administration --base-href /admin/
```

Crea un `openife.config.json` en la raíz de cada compilación (`dist/<app>/browser`). Utiliza `RestApiUrl` y `WebSocketUrl` de la pila y los datos del cliente OIDC.

```json
{
  "mode": "production",
  "apiUrl": "https://example.execute-api.us-east-1.amazonaws.com/v1",
  "websocketUrl": "wss://example.execute-api.us-east-1.amazonaws.com/v1",
  "oidc": {
    "authority": "https://identity.example.org/",
    "clientId": "openife-browser",
    "scope": "openid profile",
    "resource": "https://openife.example.org/api"
  }
}
```

`resource` es opcional, según el proveedor. En el proveedor OIDC registra clientes públicos con flujo Authorization Code y PKCE, y las URL de retorno `/`, `/crew/` y `/admin/` del dominio definitivo. Configura los tokens de acceso con `iss`, `aud`, `sub`, caducidad y los claims de negocio `openife_role`, `openife_flight` y `openife_seat` para pasajeros. Los roles emitidos son `passenger`, `crew`, `admin` y `telemetry`.

Con CloudFront, usa `FrontendBucketName` para publicar las carpetas `browser` en la raíz, `crew/` y `admin/`. Usa `Cache-Control: no-cache` para `index.html`, `ngsw.json` y `openife.config.json`. La descarga pública se realiza por `FrontendUrl`; la distribución sirve las rutas Angular y lee los vídeos en `/media/`. [Acceso de CloudFront a buckets privados](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/private-content-restricting-access-to-s3.html).

Si el laboratorio carece de CloudFront, publica los mismos clientes en un alojamiento estático HTTPS compatible con rutas SPA. Usa ese origen para `AllowedOrigin` y URL HTTPS de medios que admitan CORS. El bucket de catálogo permanece privado.

## Operación

1. Inicia sesión en administración. Crea un vuelo con el mismo identificador que emite el proveedor OIDC para la cabina y publica su carta y catálogo.
2. Sube cada vídeo autorizado y sus segmentos HLS al prefijo `media/` de `CatalogBucketName`, o registra una URL HTTPS autorizada. En S3 asigna el MIME de manifiesto `application/vnd.apple.mpegurl`, de segmentos TS `video/mp2t` y de subtítulos `text/vtt`. Registra autor, fuente, licencia y subtítulos de cada obra.
3. Envía telemetría a `POST /telemetry` con un token OIDC de rol `telemetry` para ese vuelo. Si usas consulta periódica, el proveedor devuelve el objeto `FlightTelemetry` de OpenAPI por HTTPS con los parámetros `flightId` y `flightNumber`.
4. Comprueba con pasajeros de prueba que un pedido y una asistencia aparecen en el panel de tripulación. Para validar WebRTC, conecta dos asientos del mismo vuelo. El cliente obtiene un ticket por REST y abre el WebSocket con `?ticket=...`; el ticket es de un solo uso.

El WebSocket acepta mensajes `{"action":"ping"}` y `{"action":"signal","to":"14B","signal":{"type":"invite","kind":"chat"}}`. Para negociar un canal acepta `offer` y `answer` con `sdp` e `ice` con `candidate`. La respuesta al ping es `{"type":"pong"}` y el destinatario obtiene un evento `signal` con `from`, `to` y `signal`. Si el cliente aporta un `sessionId` UUID se conserva en el evento. Los errores se envían como `{"type":"error","code":"PEER_OFFLINE"}`. Audio, vídeo y texto circulan por WebRTC; el gateway transmite las señales de negociación.

EventBridge emite eventos de `openife.operations` con los tipos `OrderCreated`, `OrderStatusChanged`, `AssistanceCreated` y `AssistanceStatusChanged`. Los consumidores pueden usar `eventId` como clave de idempotencia.

Para consultar OpenSky directamente, configura `TelemetryProviderUrl=https://opensky-network.org/api/states/all`, guarda `OPEN_SKY_CLIENT_ID` y `OPEN_SKY_CLIENT_SECRET` en el JSON del secreto y asigna `icao24` a cada avión. Si está disponible, incluye también `callsign` para comprobar que la aeronave emite el identificador de vuelo esperado. Ajusta la frecuencia a la cuota autorizada del proveedor. [API de OpenSky](https://openskynetwork.github.io/opensky-api/rest.html).

Las alarmas y los grupos de logs se consultan en CloudWatch. Los registros de acceso excluyen cuerpos de solicitudes y parámetros de URL para evitar incluir tickets y datos de pasajeros.
