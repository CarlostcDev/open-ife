import importlib.util
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path


SCRIPT = Path(__file__).with_name("kiosk-policy.py")
SPEC = importlib.util.spec_from_file_location("kiosk_policy", SCRIPT)
MODULE = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(MODULE)


class KioskPolicyTest(unittest.TestCase):
    def test_exact_origin_and_optional_websocket(self):
        policy = MODULE.create_policy("https://ife.test/passenger", websocket="wss://realtime.test/stage")
        self.assertEqual(["https://.ife.test:443", "wss://.realtime.test:443"], policy["URLAllowlist"])
        self.assertEqual(["*", "chrome://*", "chrome-extension://*"], policy["URLBlocklist"])

    def test_camera_and_microphone_follow_managed_policy(self):
        policy = MODULE.create_policy("http://localhost:4200/", allow_media=True)
        self.assertEqual(["http://localhost:4200"], policy["AudioCaptureAllowedUrls"])
        self.assertEqual(["http://localhost:4200"], policy["VideoCaptureAllowedUrls"])
        self.assertFalse(policy["AudioCaptureAllowed"])

    def test_identity_matches_exact_https_navigation_without_media(self):
        policy = MODULE.create_policy("https://ife.test/v1/app/", allow_media=True, identity_origin="https://auth.test/")
        self.assertEqual(["https://.ife.test:443", "https://.auth.test:443"], policy["URLAllowlist"])
        self.assertEqual(["https://ife.test:443"], policy["AudioCaptureAllowedUrls"])
        self.assertEqual(["https://ife.test:443"], policy["VideoCaptureAllowedUrls"])

    def test_identity_rejects_same_origin_cleartext_wildcards_and_urls(self):
        for bad in (
            "https://ife.test:443/",
            "http://localhost:4200",
            "https://*.test",
            "https://auth.test/login",
            "https://auth.test/?redirect=elsewhere",
            "https://auth.test/#fragment",
        ):
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                MODULE.create_policy("https://ife.test/", identity_origin=bad)

    def test_rejects_non_local_cleartext_and_credentials(self):
        for bad in ("http://example.test/", "https://user@example.test/", "file:///etc/passwd", "https://example.test:0"):
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                MODULE.create_policy(bad)

    def test_launch_check_rejects_a_mismatched_policy(self):
        with tempfile.TemporaryDirectory() as directory:
            trusted = "https://ife.test/"
            policy_path = Path(directory) / "policy.json"
            policy_path.write_text(json.dumps(MODULE.create_policy(trusted)), encoding="utf-8")
            verify = [sys.executable, str(SCRIPT), "--verify", str(policy_path)]
            self.assertEqual(0, subprocess.run([*verify, trusted], capture_output=True).returncode)
            self.assertNotEqual(0, subprocess.run([*verify, "https://other.test/"], capture_output=True).returncode)
            self.assertNotEqual(0, subprocess.run([*verify, trusted, "--identity-origin", "https://auth.test/"], capture_output=True).returncode)


if __name__ == "__main__":
    unittest.main()
