"""Guest quota uses a server-issued browser identifier and the verified network peer."""
from fallback_log import warn_fallback
from datetime import datetime, timedelta, timezone
from hashlib import sha256
from ipaddress import ip_address, ip_network
import os
import re
import secrets
from uuid import uuid4

SHANGHAI = timezone(timedelta(hours=8))
COOKIE = "__Host-sino-device"

RESERVE = """
local used = tonumber(redis.call('GET', KEYS[1]) or '0')
if used >= tonumber(ARGV[1]) then return 0 end
if not redis.call('SET', KEYS[2], 1, 'EX', ARGV[2], 'NX') then return 0 end
redis.call('INCR', KEYS[1])
redis.call('EXPIRE', KEYS[1], ARGV[2])
return 1
"""

REFUND = """
if redis.call('DEL', KEYS[2]) == 1 and tonumber(redis.call('GET', KEYS[1]) or '0') > 0 then
    redis.call('DECR', KEYS[1])
end
return 1
"""


def client_ip(request):
    """Only an explicitly configured gateway may overwrite X-Real-IP."""
    peer = ip_address(request.client.host)
    for cidr in os.getenv("AI_TRUSTED_PROXY_CIDRS", "").split(","):
        if cidr.strip() and peer in ip_network(cidr.strip()):
            try:
                peer = ip_address(request.headers.get("x-real-ip", ""))
            except ValueError as fallback_error:
                warn_fallback("guest.gateway_address", fallback_error)
            break
    return str(getattr(peer, "ipv4_mapped", None) or peer)


class GuestQuota:
    def __init__(self, cache, now=lambda: datetime.now(SHANGHAI)):
        self.cache = cache
        self.now = now

    def day(self):
        now = self.now().astimezone(SHANGHAI)
        midnight = (now + timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0)
        return now.strftime("%Y%m%d"), int((midnight - now).total_seconds()) + 1

    def device(self, request, response=None):
        token = request.cookies.get(COOKIE, "")
        if re.fullmatch(r"[A-Za-z0-9_-]{43}", token):
            digest = sha256(token.encode()).hexdigest()
            if self.cache.exists("ai:device:" + digest):
                return digest
        if response is None:
            return None
        token = secrets.token_urlsafe(32)
        digest = sha256(token.encode()).hexdigest()
        ttl = self.day()[1] + 86400
        self.cache.setex("ai:device:" + digest, ttl, "1")
        response.set_cookie(COOKIE, token, max_age=ttl, secure=True, httponly=True,
                            samesite="lax", path="/")
        return digest

    def key(self, device, ip):
        day, ttl = self.day()
        pair = sha256((device + "|" + ip).encode()).hexdigest()
        return "ai:quota:{" + day + ":" + pair + "}", ttl

    def reserve(self, device, ip, limit):
        key, ttl = self.key(device, ip)
        ticket = key, key + ":" + uuid4().hex
        if self.cache.eval(RESERVE, 2, *ticket, limit, ttl + 60):
            return ticket
        return None

    def refund(self, ticket):
        self.cache.eval(REFUND, 2, *ticket)
