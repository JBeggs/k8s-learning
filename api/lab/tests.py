import json
import os

from django.test import SimpleTestCase

from lab import state


class ProbeAndInfoTests(SimpleTestCase):
    def setUp(self):
        state.set_ready(True)
        # Reset counter by re-importing pattern — mutate module for isolation
        import lab.state as st

        st._request_count = 0  # noqa: SLF001 — test isolation

    def test_healthz_returns_200(self):
        response = self.client.get("/healthz")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.content.decode(), "ok\n")

    def test_readyz_returns_200_when_ready(self):
        state.set_ready(True)
        response = self.client.get("/readyz")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.content.decode(), "ready\n")

    def test_readyz_returns_503_when_not_ready(self):
        state.set_ready(False)
        response = self.client.get("/readyz")
        self.assertEqual(response.status_code, 503)

    def test_api_info_json_fields(self):
        keys = ("POD_NAME", "NODE_NAME", "APP_VERSION", "API_MESSAGE")
        old = {k: os.environ.get(k) for k in keys}
        try:
            os.environ["POD_NAME"] = "django-test-pod"
            os.environ["NODE_NAME"] = "node-a"
            os.environ["APP_VERSION"] = "api-1.2"
            os.environ["API_MESSAGE"] = "ConfigMap says hi"
            response = self.client.get("/api/info")
        finally:
            for k, v in old.items():
                if v is None:
                    os.environ.pop(k, None)
                else:
                    os.environ[k] = v
        self.assertEqual(response.status_code, 200)
        data = json.loads(response.content)
        self.assertEqual(data["pod_name"], "django-test-pod")
        self.assertEqual(data["node_name"], "node-a")
        self.assertEqual(data["app_version"], "api-1.2")
        self.assertEqual(data["message"], "ConfigMap says hi")
        self.assertEqual(data["request_count"], 1)
        self.assertIn("server_time", data)

        response2 = self.client.get("/api/info")
        data2 = json.loads(response2.content)
        self.assertEqual(data2["request_count"], 2)