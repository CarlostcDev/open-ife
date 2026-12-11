# Registro técnico de OpenIFE en AWS Academy

Despliegue en `us-east-1` realizado el 11 de diciembre de 2026 con AWS CLI 1.46.3. Las tres aplicaciones usan el dominio HTTPS de API Gateway. La Lambda REST sirve los archivos de un bucket S3 privado y mantiene las rutas de la API fuera de `/app/`.

| Aplicación | URL |
|---|---|
| Pasajeros | https://okc52v9b4a.execute-api.us-east-1.amazonaws.com/v1/app/ |
| Tripulación | https://okc52v9b4a.execute-api.us-east-1.amazonaws.com/v1/app/crew/ |
| Administración | https://okc52v9b4a.execute-api.us-east-1.amazonaws.com/v1/app/admin/ |

Las cuentas de prueba se entregan por separado. Sus contraseñas y las credenciales temporales de AWS quedan fuera del repositorio.

## DynamoDB

- Tabla existente `openife-data`, facturación bajo demanda, claves de texto `pk` y `sk`.
- TTL activo en `expiresAt`. Stream `NEW_AND_OLD_IMAGES` con el consumidor existente habilitado.
- Datos iniciales con inserción condicional `attribute_not_exists(pk)`: vuelo ficticio `OI318` Madrid–Reikiavik, cinco productos y cuatro identidades Cognito vinculadas a roles. Se publicó un sexto producto desde administración para verificar la propagación a pasajeros.
- Los asientos de prueba `14A` y `14B` se asignan por el identificador `sub` de Cognito. Los registros `IDENTITY#<sub> / ASSIGNMENT` tienen el rol, el vuelo, el nombre y el asiento cuando corresponde. El backend obtiene estos datos de DynamoDB tras verificar el token.

```sh
aws dynamodb describe-table --table-name openife-data
aws dynamodb describe-time-to-live --table-name openife-data
npm run seed:academy
aws dynamodb put-item --table-name openife-data --item file://dist/academy/seed/dynamo-0.json --condition-expression 'attribute_not_exists(pk)'
```

La inserción inicial usó los seis archivos `dynamo-0.json` a `dynamo-5.json`. Para las cuatro asignaciones se utilizó el mismo comando con el registro del usuario correspondiente.

Capturas para el manual: información general de la tabla, claves, TTL, stream, vuelo `OI318` y un pedido finalizado de prueba.

## S3

- `openife-frontend-ctc`: pasajeros en la raíz, tripulación bajo `crew/` y administración bajo `admin/`. Cada compilación incluye un `openife.config.json` público con URLs e identificadores OIDC. Se sirven por Lambda los recursos estáticos permitidos y las rutas SPA.
- `openife-catalog-ctc`: metadatos de Big Buck Bunny y Tears of Steel bajo `catalog/`. Cada registro incluye la fuente, la licencia, la atribución y su manifiesto HLS. Los manifiestos de prueba los sirven Mux y Unified Streaming.
- Ambos buckets conservan ACL desactivadas, versionado, SSE-S3 y los cuatro controles de bloqueo de acceso público.

```sh
npm run build:academy -- https://okc52v9b4a.execute-api.us-east-1.amazonaws.com/v1 wss://5ryw3y0464.execute-api.us-east-1.amazonaws.com/v1 https://cognito-idp.us-east-1.amazonaws.com/us-east-1_bLZzkHGie 7ivt1u987d75sced0rbgtjo8pg https://openife-ctc-851725415276.auth.us-east-1.amazoncognito.com
aws s3 sync dist/academy/passenger/browser s3://openife-frontend-ctc/ --only-show-errors --no-progress
aws s3 sync dist/academy/crew/browser s3://openife-frontend-ctc/crew/ --only-show-errors --no-progress
aws s3 sync dist/academy/administration/browser s3://openife-frontend-ctc/admin/ --only-show-errors --no-progress
aws s3 sync dist/academy/seed/catalog s3://openife-catalog-ctc/catalog/ --only-show-errors --content-type application/json
```

Capturas para el manual: objetos en ambos buckets, carpetas de los paneles, bloqueo público, versionado y cifrado.

## Lambda e IAM

Se reutilizó `LabRole` en las cuatro funciones. Configuración común: Node.js 22.x, arm64, memoria y almacenamiento efímero de 512 MB, `OPENIFE_MODE=production` y `DATA_TABLE=openife-data`.

| Función | Handler | Timeout | Variables específicas |
|---|---|---:|---|
| `openife-api` | `api.handler` | 15 s | `FRONTEND_BUCKET=openife-frontend-ctc`, `CATALOG_BUCKET=openife-catalog-ctc`, `AUTH_ISSUER=https://cognito-idp.us-east-1.amazonaws.com/us-east-1_bLZzkHGie`, `AUTH_COGNITO_CLIENT_ID=7ivt1u987d75sced0rbgtjo8pg`, `ALLOWED_ORIGIN=https://okc52v9b4a.execute-api.us-east-1.amazonaws.com`, `WS_AVAILABLE=true`, `STUN_URLS=stun:stun.l.google.com:19302`, `TELEMETRY_MAX_AGE_SECONDS=420`, `GEMINI_MODEL=gemini-3.5-flash-lite`, `GEMINI_SECRET_ARN`. |
| `openife-websocket` | `websocket.handler` | 15 s | `ALLOWED_ORIGIN=https://okc52v9b4a.execute-api.us-east-1.amazonaws.com`. El intercambio requiere un ticket de un solo uso emitido por la API REST. |
| `openife-telemetry-provider` | `telemetry-provider.handler` | 60 s | `TELEMETRY_PROVIDER_URL=https://opensky-network.org/api/states/all`, `TELEMETRY_PROVIDER_SECRET_ARN`. |
| `openife-operations-events` | `operations-events.handler` | 15 s | `EVENT_BUS_NAME=openife-operations`. |

Se reconstruyeron cuatro ZIP. Se actualizaron `openife-api` y `openife-telemetry-provider` al cambiar su SHA-256. Los ZIP de WebSocket y operaciones coincidían con los ya desplegados.

```sh
npm run package:aws
npm run test:infra
aws lambda get-function-configuration --function-name openife-api
aws lambda update-function-configuration --cli-input-json file://<configuracion-temporal-protegida.json>
aws lambda update-function-configuration --function-name openife-websocket --environment 'Variables={OPENIFE_MODE=production,DATA_TABLE=openife-data,ALLOWED_ORIGIN=https://okc52v9b4a.execute-api.us-east-1.amazonaws.com}'
aws lambda update-function-code --function-name openife-api --zip-file fileb://dist/infrastructure/api.zip
aws lambda update-function-code --function-name openife-telemetry-provider --zip-file fileb://dist/infrastructure/telemetry-provider.zip
aws lambda wait function-updated --function-name openife-api
aws lambda wait function-updated --function-name openife-telemetry-provider
```

Capturas para el manual: configuración general, ARN del rol, handlers, nombres de las variables de entorno y triggers. Mantén fuera de la captura los valores confidenciales.

## API Gateway

- REST regional `openife-api` (`okc52v9b4a`). Método `ANY /{proxy+}` con Lambda proxy, etapa `v1` y despliegue activo `w9hrvu`.
- Compresión a partir de 1.024 bytes. Medios binarios `*/*`. Se repuso la misma integración Lambda sin `CONVERT_TO_TEXT`, que interfería con las respuestas binarias. Se comprobó un PNG con su firma binaria y el manifiesto del service worker en sus URLs públicas.
- WebSocket `openife-realtime` (`5ryw3y0464`), etapa `v1`, URL `wss://5ryw3y0464.execute-api.us-east-1.amazonaws.com/v1`. Selección `$request.body.action` y rutas `$connect`, `$disconnect`, `$default` integradas con `openife-websocket`.

```sh
aws apigateway get-rest-apis
aws apigateway get-resources --rest-api-id okc52v9b4a
aws apigateway update-rest-api --rest-api-id okc52v9b4a --patch-operations 'op=add,path=/binaryMediaTypes/*~1*' 'op=replace,path=/minimumCompressionSize,value=1024'
aws apigateway get-integration --rest-api-id okc52v9b4a --resource-id 9pav2m --http-method ANY
aws apigateway put-integration --cli-input-json file://<integracion-lambda-proxy.json>
aws apigateway create-deployment --rest-api-id okc52v9b4a --stage-name v1
aws apigatewayv2 get-routes --api-id 5ryw3y0464
```

El JSON de `put-integration` conserva la URI de Lambda, el recurso, el método y el timeout de la integración anterior, y omite `contentHandling`.

Capturas para el manual: recurso proxy, integración Lambda, ajustes de binarios, etapa `v1` y rutas WebSocket.

## Cognito

Pool `openife-academy` con plan Lite y registro de usuarios por administrador. El cliente público `openife-browser` usa Authorization Code con PKCE, alcance `openid` y tokens de acceso de 30 minutos. Las tres URLs de la tabla se registraron como retornos de inicio y cierre de sesión. El backend comprueba la firma RS256, el emisor, la caducidad, `token_use=access` y el `client_id` antes de recuperar el rol del usuario.

```sh
aws cognito-idp create-user-pool --pool-name openife-academy --user-pool-tier LITE --admin-create-user-config AllowAdminCreateUserOnly=true
aws cognito-idp create-user-pool-domain --user-pool-id us-east-1_bLZzkHGie --domain openife-ctc-851725415276 --managed-login-version 1
aws cognito-idp create-user-pool-client --cli-input-json file://<cliente-publico.json>
aws cognito-idp admin-create-user --cli-input-json file://<usuario-protegido.json>
aws cognito-idp admin-set-user-password --cli-input-json file://<contrasena-protegida.json>
```

Capturas para el manual: pool, dominio, cliente público y lista de usuarios, sin contraseñas ni tokens.

## EventBridge y CloudWatch

Se creó el bus `openife-operations`. El origen DynamoDB existente filtra `ORDER#` y `ASSISTANCE#`, procesa lotes de 10 y admite `ReportBatchItemFailures`. Se configuró la regla `openife-telemetry-poll` cada cinco minutos y se otorgó permiso de invocación únicamente para esa regla.

Tras las pruebas de pedidos y asistencia, el consumidor del stream informó `LastProcessingResult=OK`. CloudWatch dispone de un grupo `/aws/lambda/openife-*` por función. Su retención actual es indefinida.

```sh
aws events create-event-bus --name openife-operations
aws lambda get-event-source-mapping --uuid ad862424-cdd4-4a37-bdc8-334a5116b226
aws events put-rule --name openife-telemetry-poll --schedule-expression 'rate(5 minutes)' --state DISABLED
aws lambda add-permission --function-name openife-telemetry-provider --statement-id OpenIfeTelemetrySchedule --action lambda:InvokeFunction --principal events.amazonaws.com --source-arn arn:aws:events:us-east-1:851725415276:rule/openife-telemetry-poll
aws events put-targets --rule openife-telemetry-poll --targets Id=OpenSky,Arn=arn:aws:lambda:us-east-1:851725415276:function:openife-telemetry-provider
aws events enable-rule --name openife-telemetry-poll
```

Capturas para el manual: bus, regla y su destino, filtro del stream y grupos `/aws/lambda/openife-*`.

## Secrets Manager y dependencias

- Gemini: referencia existente `openife/gemini` en `GEMINI_SECRET_ARN`. Una pregunta desde la cabina devolvió HTTP 200 y `source=gemini`.
- OpenSky: referencia existente `openife/opensky` en `TELEMETRY_PROVIDER_SECRET_ARN`. La prueba de sus credenciales en memoria obtuvo HTTP 200 en OAuth y en el feed. El enlace con un avión requiere un `icao24` y admite un indicativo opcional. El vuelo ficticio `OI318` queda sin avión asignado.
- La señalización WebSocket y los servidores STUN están configurados. Las redes que necesitan retransmisión de medios requieren un servicio TURN. La operación física en una aeronave depende de la red, los dispositivos y el proveedor del operador.

Capturas para el manual: nombres y ARN de ambos secretos, sin entrar en el valor del secreto.

## Verificación

| Prueba | Resultado |
|---|---|
| HTTPS, archivos binarios y autenticación | Tres aplicaciones con HTTP 200. Cuatro cuentas iniciaron sesión en su panel. `/session` devolvió 401 sin token y `/flights` devolvió 403 para un pasajero autenticado. |
| Servicio de cabina | Pedido recibido y entregado. Asistencia recibida, atendida y resuelta. Ambos desde pasajeros y tripulación en AWS. |
| Administración | El producto Té verde publicado en el panel apareció en la carta de pasajeros. |
| Entretenimiento y mapa | Avance real de reproducción HLS en ambas películas y cambio entre mapa 2D y globo 3D. |
| PWA | Recarga offline con HTTP 200 servido por el service worker tras almacenar los 26 recursos iniciales. |
| Gemini y OpenSky | Gemini respondió desde producción. OpenSky devolvió datos ADS-B reales durante la comprobación del proveedor. La Lambda invocó correctamente el recorrido sin aeronaves asignadas. |
| WebRTC | Chat RTCDataChannel y recepción mutua de audio y vídeo en dos asientos de AWS, con cámara y micrófono virtuales de Chromium. |
| Pruebas locales | Tres builds Angular, tipado, 14 pruebas Vitest, una prueba Angular, seis pruebas Playwright, cuatro ZIP y 17 rutas OpenAPI verificados. Android compilado y probado. Linux validado con seis pruebas de política. |

Para documentar el resultado, captura también la bienvenida del pasajero, el pedido con estado Entregado, la asistencia con estado Resuelta, el producto publicado en administración y el globo 3D. Usa las cuentas de prueba y oculta sus contraseñas.

## Alojamiento y alcance

Se reutilizaron API Gateway, Lambda y S3. El costo variable de alojamiento sigue la cantidad de peticiones y tráfico, con caché de larga duración para recursos con hash. No fue necesaria una instancia EC2 ni una distribución CloudFront. Las instancias existentes del laboratorio se conservaron.
