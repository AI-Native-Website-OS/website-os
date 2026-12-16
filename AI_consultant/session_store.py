"""Session persistence and the active session cache."""
from __future__ import annotations
import logging
import os
import time
from datetime import datetime, timezone
from typing import TYPE_CHECKING, Dict, List, Optional

from sqlalchemy import select, func, delete as sa_delete, update as sa_update
from db import get_db, cache_active_session
from models import AiSession, AiMessage

if TYPE_CHECKING:
    from main import Config

logger = logging.getLogger(__name__)


class Session:
    def __init__(self, session_id: str, system_prompt: str = "", model: str = ""):
        self.session_id = session_id
        self.system_prompt = system_prompt
        self.model = model
        self.messages: List[Dict] = []
        self.created_at = time.time()
        self.updated_at = time.time()
        self.title = ""
        self.username = ""
        self.role = ""
        self._saved_msg_count = 0

    def to_dict(self) -> Dict:
        return {k: v for k, v in vars(self).items()}

    @classmethod
    def from_dict(cls, d: Dict) -> "Session":
        s = cls(d["session_id"], d.get("system_prompt", ""), d.get("model", ""))
        s.messages = d.get("messages", [])
        s.created_at = d.get("created_at", time.time())
        s.updated_at = d.get("updated_at", time.time())
        s.title = d.get("title", "")
        s.username = d.get("username", "")
        s.role = d.get("role", "")
        s._saved_msg_count = len(s.messages)
        return s


class SessionManager:
    """会话 CRUD — 持久化到 PostgreSQL + Redis 缓存"""

    def __init__(self, config: Config):
        self.config = config
        self.sessions: Dict[str, Session] = {}
        self.current_id: Optional[str] = None
        # Restore active session from Redis
        from db import get_cached_active_session
        cached = get_cached_active_session()
        if cached:
            session = self._load(cached)
            if session:
                self.sessions[cached] = session
                self.current_id = cached

    def create(self, session_id: str = "", system_prompt: str = "", model: str = "", username: str = "", role: str = "") -> Session:
        sid = session_id or f"session_{datetime.now().strftime('%Y%m%d_%H%M%S')}_{os.urandom(4).hex()}"
        session = Session(sid, system_prompt or self.config.system_prompt, model or self.config.llm_model)
        session.username = username
        session.role = role
        self.sessions[sid] = session
        self.current_id = sid
        with get_db() as db:
            db.add(AiSession(
                session_id=sid,
                title=session.title,
                username=username,
                system_prompt=session.system_prompt,
                model=session.model,
                created_at=session.created_at,
                updated_at=session.updated_at,
            ))
        cache_active_session(sid)
        return session

    def switch(self, session_id: str) -> Optional[Session]:
        if session_id in self.sessions:
            self.current_id = session_id
            cache_active_session(session_id)
            return self.sessions[session_id]
        session = self._load(session_id)
        if session:
            self.sessions[session_id] = session
            self.current_id = session_id
            cache_active_session(session_id)
            return session
        logger.warning("会话不存在")
        return None

    def current(self) -> Optional[Session]:
        return self.sessions.get(self.current_id) if self.current_id else None

    def delete(self, session_id: str) -> bool:
        self.sessions.pop(session_id, None)
        with get_db() as db:
            db.execute(sa_delete(AiSession).where(AiSession.session_id == session_id))
        if self.current_id == session_id:
            self.current_id = None
        return True

    def list_all(self) -> List[Dict]:
        with get_db() as db:
            rows = db.execute(
                select(AiSession).order_by(AiSession.updated_at.desc())
            ).scalars().all()
            msg_counts = dict(
                db.execute(
                    select(AiMessage.session_id, func.count(AiMessage.id))
                    .group_by(AiMessage.session_id)
                ).all()
            )
            result = [{
                "session_id": r.session_id,
                "title": r.title or r.session_id,
                "username": r.username or "",
                "message_count": msg_counts.get(r.session_id, 0),
                "last_active": datetime.fromtimestamp(r.updated_at, timezone.utc).isoformat(),
                "created_at": datetime.fromtimestamp(r.created_at, timezone.utc).isoformat(),
            } for r in rows]
        return result

    def save(self, session: Session):
        if not self.config.session_auto_save:
            return
        if len(session.messages) > self.config.session_max_history:
            trimmed = len(session.messages) - self.config.session_max_history
            session.messages = session.messages[trimmed:]
            session._saved_msg_count = max(0, session._saved_msg_count - trimmed)
        new_msgs = session.messages[session._saved_msg_count:]
        if not new_msgs:
            return
        with get_db() as db:
            db.execute(
                sa_update(AiSession).where(AiSession.session_id == session.session_id).values(
                    title=session.title,
                    username=session.username,
                    system_prompt=session.system_prompt,
                    model=session.model,
                    updated_at=session.updated_at,
                )
            )
            for msg in new_msgs:
                db.add(AiMessage(
                    session_id=session.session_id,
                    role=msg["role"],
                    content=msg["content"],
                    reasoning=msg.get("reasoning"),
                    attachments=msg.get("attachments"),
                    images=msg.get("images"),
                    display_content=msg.get("display_content"),
                    error=msg.get("error"),
                    timestamp=msg.get("timestamp", time.time()),
                ))
        session._saved_msg_count = len(session.messages)

    def save_current(self):
        s = self.current()
        if s:
            self.save(s)

    def _load(self, session_id: str) -> Optional[Session]:
        with get_db() as db:
            row = db.get(AiSession, session_id)
            if not row:
                return None
            msg_rows = db.execute(
                select(AiMessage).where(AiMessage.session_id == session_id)
                .order_by(AiMessage.timestamp)
            ).scalars().all()
            session = Session(session_id, row.system_prompt, row.model)
            session.messages = [{"role": m.role, "content": m.content, "reasoning": m.reasoning, "attachments": m.attachments, "images": m.images, "display_content": m.display_content, "error": m.error, "timestamp": m.timestamp} for m in msg_rows]
            session._saved_msg_count = len(session.messages)
            session.created_at = row.created_at
            session.updated_at = row.updated_at
            session.title = row.title
            session.username = row.username or ""
        return session

    def get_history(self, session_id: str, limit: Optional[int] = None) -> List[Dict]:
        with get_db() as db:
            query = select(AiMessage).where(AiMessage.session_id == session_id).order_by(AiMessage.id.desc())
            if limit is not None:
                query = query.limit(limit)
            rows = db.execute(query).scalars().all()
            result = [{"role": r.role, "content": r.content, "reasoning": r.reasoning, "attachments": r.attachments, "images": r.images, "display_content": r.display_content, "error": r.error, "timestamp": r.timestamp} for r in rows]
        return result[::-1]
