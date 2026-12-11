# Quioscos

## Android

Requiere JDK 21, Android SDK 35 y Android Build Tools 35. El Wrapper fija Gradle 8.14.7 y verifica su SHA-256. Usa `gradlew.bat` en Windows y `sh gradlew` en Linux.

Arranca la demo con `npm start` para que ADB pueda acceder al puerto 4200. Desde `apps/android`, compila y ejecuta las pruebas:

```powershell
.\gradlew.bat testDebugUnitTest lintDebug assembleDebug
adb reverse tcp:4200 tcp:4200
adb install -r app/build/outputs/apk/debug/app-debug.apk
adb shell am start -n com.openife.kiosk.debug/com.openife.kiosk.MainActivity
```

La demo usa `http://localhost:4200/` a través de ADB. Una instalación normal ofrece pantalla completa. El bloqueo administrado requiere un dispositivo dedicado con la aplicación autorizada por su EMM como app Lock Task. Para comprobar el aprovisionamiento local, instala la APK de depuración en un emulador limpio y sin cuentas, y ejecuta:

```powershell
adb shell dpm set-device-owner com.openife.kiosk.debug/com.openife.kiosk.KioskAdminReceiver
adb shell am start -n com.openife.kiosk.debug/com.openife.kiosk.MainActivity
adb shell dumpsys activity activities | Select-String 'mLockTaskModeState'
```

El estado esperado es `LOCKED`. Como propietario del dispositivo, OpenIFE se registra como pantalla de inicio y limita las ventanas superpuestas y la creación de usuarios. El emulador de prueba se puede descartar al terminar. En una instalación gestionada por un EMM externo, configura el inicio automático, la lista Lock Task y las políticas de dispositivos desde ese EMM.

Para empaquetar el despliegue de AWS Academy, autoriza el origen HTTPS de Cognito y firma el APK con la clave custodiada por el operador.

```powershell
.\gradlew.bat lintRelease assembleRelease -PopenIfeProductionUrl=https://okc52v9b4a.execute-api.us-east-1.amazonaws.com/v1/app/ -PopenIfeIdentityOrigin=https://openife-ctc-851725415276.auth.us-east-1.amazoncognito.com
apksigner sign --ks C:\ruta\firma-openife.jks --out openife.apk app/build/outputs/apk/release/app-release-unsigned.apk
apksigner verify --verbose openife.apk
```

El quiosco permite navegar por el origen de OpenIFE y el origen HTTPS de la pantalla de identidad. WebView solicita acceso a la cámara y al micrófono únicamente cuando la página y la solicitud pertenecen al origen de OpenIFE. Deja `openIfeIdentityOrigin` vacío en instalaciones sin identidad externa.

## Linux

Instala el quiosco en un equipo Debian dedicado, con Wayland, DRM/KMS, logind y sandbox de Chromium por espacios de nombres de usuario. Para audio y micrófono, habilita PipeWire y WirePlumber en la sesión. Conserva acceso de mantenimiento desde una cuenta distinta.

Desde la raíz del repositorio:

```bash
sudo apt install cage chromium python3 libpam-systemd pipewire-audio
sudo useradd --system --user-group --home-dir /var/lib/openife-kiosk --shell /usr/sbin/nologin openife
sudo install -d -m 0755 /opt/openife /etc/openife /etc/chromium/policies/managed
sudo install -m 0755 platform/linux/launch-kiosk.sh /opt/openife/launch-kiosk.sh
sudo install -m 0644 platform/linux/kiosk-policy.py /opt/openife/kiosk-policy.py
sudo install -m 0644 platform/linux/openife-kiosk.service /etc/systemd/system/openife-kiosk.service
sudo install -m 0644 platform/linux/kiosk.env.example /etc/openife/kiosk.env
sudoedit /etc/openife/kiosk.env
```

Para AWS Academy, usa los valores siguientes en `/etc/openife/kiosk.env`. Activa `OPENIFE_ALLOW_MEDIA=1` si la cabina requiere llamadas. Cognito queda fuera de las excepciones de cámara y micrófono.

```ini
OPENIFE_URL=https://okc52v9b4a.execute-api.us-east-1.amazonaws.com/v1/app/
OPENIFE_IDENTITY_ORIGIN=https://openife-ctc-851725415276.auth.us-east-1.amazoncognito.com
OPENIFE_WEBSOCKET_URL=wss://5ryw3y0464.execute-api.us-east-1.amazonaws.com/v1
OPENIFE_ALLOW_MEDIA=0
```

Genera la política con los mismos valores del archivo de entorno. Añade `--allow-media` si habilitas las llamadas. En la demo local, usa `OPENIFE_URL=http://localhost:4200/` y deja vacío el origen de identidad.

```bash
python3 platform/linux/kiosk-policy.py 'https://okc52v9b4a.execute-api.us-east-1.amazonaws.com/v1/app/' \
  --identity-origin 'https://openife-ctc-851725415276.auth.us-east-1.amazoncognito.com' \
  --websocket 'wss://5ryw3y0464.execute-api.us-east-1.amazonaws.com/v1' |
  sudo tee /etc/chromium/policies/managed/openife-kiosk.json >/dev/null
sudo systemd-analyze verify /etc/systemd/system/openife-kiosk.service
sudo systemctl daemon-reload
sudo systemctl enable --now openife-kiosk.service
sudo journalctl -u openife-kiosk.service -b
```

La sesión exclusiva ocupa VT7. Cage evita el cambio de terminal desde la sesión y prescinde del escritorio. Chromium usa un perfil persistente privado, el sandbox y una lista de navegación restringida. Comprueba en el terminal final el reinicio automático, la pantalla táctil, la reproducción, las llamadas si están habilitadas y la recuperación de conexión. El modo quiosco requiere las medidas físicas de acceso del equipo desplegado.

```bash
bash -n platform/linux/launch-kiosk.sh
python3 -B platform/linux/test-kiosk-policy.py
```
