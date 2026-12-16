"""Only directly trusted peers may supply an address for device quota accounting."""
import os
from types import SimpleNamespace
from unittest import TestCase
from unittest.mock import patch

from guest_quota import client_ip


class GuestSourceTest(TestCase):
    def setUp(self):
        self.request = SimpleNamespace(client=SimpleNamespace(host="192.0.2.9"),
                                       headers={"x-real-ip":"198.51.100.7"})

    @patch.dict(os.environ, {"AI_TRUSTED_PROXY_CIDRS": ""})
    def test_direct(self):
        self.assertEqual(client_ip(self.request), "192.0.2.9")

    @patch.dict(os.environ, {"AI_TRUSTED_PROXY_CIDRS": "192.0.2.9/32"})
    def test_direct_gateway_only(self):
        self.assertEqual(client_ip(self.request), "198.51.100.7")
        self.request.headers["x-real-ip"] = "invalid"
        self.assertEqual(client_ip(self.request), "192.0.2.9")
        self.request.headers["x-real-ip"] = "::ffff:198.51.100.7"
        self.assertEqual(client_ip(self.request), "198.51.100.7")
