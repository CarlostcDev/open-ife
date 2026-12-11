import argparse
import json
import re
from pathlib import Path
from urllib.parse import urlsplit


HOSTNAME = re.compile(r"[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*")


def parse_origin(url, schemes, loopback_http=False):
    if any(ord(char) < 33 or ord(char) > 126 or char == "\\" for char in url):
        raise ValueError("La URL contiene caracteres inválidos")
    parsed = urlsplit(url)
    if parsed.scheme not in schemes or parsed.username is not None or parsed.password is not None:
        raise ValueError("La URL requiere un origen autorizado y ninguna credencial")
    if parsed.hostname is None or not HOSTNAME.fullmatch(parsed.hostname) or parsed.port == 0:
        raise ValueError("La URL requiere un dominio o una dirección IPv4 y un puerto válido")
    if parsed.scheme in {"http", "ws"} and (not loopback_http or parsed.hostname not in {"localhost", "127.0.0.1"}):
        raise ValueError("La comunicación sin TLS solo se permite para la demo local")
    default_port = 443 if parsed.scheme in {"https", "wss"} else 80
    return parsed.scheme, parsed.hostname, parsed.port or default_port


def create_policy(url, allow_media=False, websocket=None, identity_origin=None):
    scheme, host, port = parse_origin(url, {"http", "https"}, loopback_http=True)
    trusted_url = f"{scheme}://{host}:{port}"
    allowlist = [f"{scheme}://.{host}:{port}"]
    if identity_origin:
        identity = parse_origin(identity_origin, {"https"})
        parsed_identity = urlsplit(identity_origin)
        if parsed_identity.path not in {"", "/"} or "?" in identity_origin or "#" in identity_origin:
            raise ValueError("Configura el origen de identidad sin ruta ni parámetros")
        if identity == (scheme, host, port):
            raise ValueError("El origen de identidad debe ser distinto del origen de OpenIFE")
        identity_scheme, identity_host, identity_port = identity
        allowlist.append(f"{identity_scheme}://.{identity_host}:{identity_port}")
    if websocket:
        ws_scheme, ws_host, ws_port = parse_origin(websocket, {"ws", "wss"}, loopback_http=True)
        allowlist.append(f"{ws_scheme}://.{ws_host}:{ws_port}")
    return {
        "URLBlocklist": ["*", "chrome://*", "chrome-extension://*"],
        "URLAllowlist": allowlist,
        "AudioCaptureAllowed": False,
        "AudioCaptureAllowedUrls": [trusted_url] if allow_media else [],
        "VideoCaptureAllowed": False,
        "VideoCaptureAllowedUrls": [trusted_url] if allow_media else [],
        "BrowserSignin": 0,
        "DefaultGeolocationSetting": 2,
        "DefaultPopupsSetting": 2,
        "DeveloperToolsAvailability": 2,
        "DownloadRestrictions": 3,
        "ExtensionInstallBlocklist": ["*"],
        "IncognitoModeAvailability": 1,
        "PasswordManagerEnabled": False,
        "PrintingEnabled": False,
        "RemoteDebuggingAllowed": False,
        "SyncDisabled": True,
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("url")
    parser.add_argument("--allow-media", action="store_true")
    parser.add_argument("--websocket")
    parser.add_argument("--identity-origin")
    parser.add_argument("--verify", type=Path)
    arguments = parser.parse_args()
    try:
        policy = create_policy(arguments.url, arguments.allow_media, arguments.websocket, arguments.identity_origin)
        if arguments.verify:
            with arguments.verify.open(encoding="utf-8") as policy_file:
                configured_policy = json.load(policy_file)
            if configured_policy != policy:
                raise ValueError("Las políticas de Chromium no coinciden con la configuración del quiosco")
        else:
            print(json.dumps(policy, indent=2))
    except (OSError, ValueError) as error:
        parser.error(str(error))


if __name__ == "__main__":
    main()
