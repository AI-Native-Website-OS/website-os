"""AI 顾问限流器

限流参数（登录用户每分钟请求数 / 游客每日免费次数）从 system_configs
表读取（管理后台「系统配置」页维护），未配置时回退环境变量，再回退默认值。

游客计数依赖 Redis 原子预占，缓存故障时暂停游客请求，避免多进程重复放行。
"""

import logging
import os
import time
import uuid
from typing import Dict, Optional, Tuple

from sqlalchemy import select

from db import get_db, get_redis
from guest_quota import GuestQuota
from models import SystemConfig

logger = logging.getLogger(__name__)

# ── 默认值 ──────────────────────────────────────────────────────────
DEFAULT_USER_RATE_LIMIT = 30
DEFAULT_USER_RATE_WINDOW = 60
DEFAULT_GUEST_DAILY_LIMIT = 5

# ── system_configs 中的 key ────────────────────────────────────────
CONFIG_KEY_USER_LIMIT = "ai_user_rate_limit"
CONFIG_KEY_GUEST_LIMIT = "ai_guest_daily_limit"

# ── 环境变量回退 ────────────────────────────────────────────────────
ENV_USER_LIMIT = "AI_USER_RATE_LIMIT"
ENV_GUEST_LIMIT = "AI_GUEST_DAILY_LIMIT"


class RateLimiter:
    def __init__(self):
        self._limits_cache: Optional[Dict[str, int]] = None
        self._limits_cache_time: float = 0.0
        self._limits_cache_ttl: float = 30.0


    # ── 限流参数读取 ─────────────────────────────────────────────
    @staticmethod
    def _env_positive_int(name: str) -> Optional[int]:
        raw = os.getenv(name)
        if raw and raw.strip().isdigit() and int(raw) > 0:
            return int(raw)
        return None

    def _load_db_limits(self) -> Tuple[int, int, bool, bool]:
        user_limit = DEFAULT_USER_RATE_LIMIT
        guest_limit = DEFAULT_GUEST_DAILY_LIMIT
        db_user = False
        db_guest = False
        try:
            with get_db() as db:
                rows = db.execute(
                    select(SystemConfig).where(
                        SystemConfig.config_key.in_([CONFIG_KEY_USER_LIMIT, CONFIG_KEY_GUEST_LIMIT])
                    )
                ).scalars().all()
                for r in rows:
                    try:
                        val = int(r.config_value)
                    except (TypeError, ValueError):
                        continue
                    if r.config_key == CONFIG_KEY_USER_LIMIT and val > 0:
                        user_limit = val
                        db_user = True
                    elif r.config_key == CONFIG_KEY_GUEST_LIMIT and val > 0:
                        guest_limit = val
                        db_guest = True
        except Exception as e:
            logger.warning("读取限流配置失败，使用回退值: %s", e)
        return user_limit, guest_limit, db_user, db_guest

    def get_limits(self) -> Dict[str, int]:
        """返回 {user_limit, guest_limit}。优先级：DB > 环境变量 > 默认值。"""
        now = time.time()
        if self._limits_cache and (now - self._limits_cache_time) < self._limits_cache_ttl:
            return self._limits_cache

        user_limit, guest_limit, db_user, db_guest = self._load_db_limits()
        if not db_user:
            env_user = self._env_positive_int(ENV_USER_LIMIT)
            if env_user is not None:
                user_limit = env_user
        if not db_guest:
            env_guest = self._env_positive_int(ENV_GUEST_LIMIT)
            if env_guest is not None:
                guest_limit = env_guest

        self._limits_cache = {"user_limit": user_limit, "guest_limit": guest_limit}
        self._limits_cache_time = now
        return self._limits_cache

    def invalidate_cache(self):
        """配置变更后调用，强制下次重新读取。"""
        self._limits_cache = None

    # ── 登录用户：滑动窗口限流 ──────────────────────────────────
    def account_window(self, account_id, consume=False):
        cache = get_redis()
        if cache is None:
            raise RuntimeError("Quota store unavailable")
        limit = self.get_limits()["user_limit"]
        accepted, remaining, seconds = cache.eval("""
            local clock = redis.call('TIME')
            local now = tonumber(clock[1])*1000 + math.floor(tonumber(clock[2])/1000)
            local window = tonumber(ARGV[1])*1000
            redis.call('ZREMRANGEBYSCORE',KEYS[1],'-inf',now-window)
            local count = redis.call('ZCARD',KEYS[1])
            local allowed = count < tonumber(ARGV[2])
            if allowed and ARGV[3] ~= '' then
                redis.call('ZADD',KEYS[1],now,ARGV[3])
                redis.call('EXPIRE',KEYS[1],ARGV[1])
                count = count + 1
            end
            local oldest = redis.call('ZRANGE',KEYS[1],0,0,'WITHSCORES')
            local wait = oldest[2] and math.ceil((tonumber(oldest[2])+window-now)/1000) or 0
            return {allowed and 1 or 0, math.max(0,tonumber(ARGV[2])-count),wait}
        """, 1, "ai:quota:user:" + str(account_id), DEFAULT_USER_RATE_WINDOW, limit,
            uuid.uuid4().hex if consume else "")
        return bool(accepted), remaining, seconds

    def check_user(self, account_id) -> Tuple[bool, int]:
        allowed, remaining, _ = self.account_window(account_id, consume=True)
        return allowed, remaining

    @staticmethod
    def guest_quota():
        cache = get_redis()
        if cache is None:
            raise RuntimeError("Quota store unavailable")
        return GuestQuota(cache)

    def reserve_guest(self, visitor, address):
        return self.guest_quota().reserve(visitor, address, self.get_limits()["guest_limit"])

    def refund_guest(self, ticket):
        try:
            self.guest_quota().refund(ticket)
        except Exception:
            logger.warning("Guest reservation refund unavailable")


_limiter: Optional[RateLimiter] = None


def get_rate_limiter() -> RateLimiter:
    global _limiter
    if _limiter is None:
        _limiter = RateLimiter()
    return _limiter
