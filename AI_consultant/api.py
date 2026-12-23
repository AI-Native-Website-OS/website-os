from fallback_log import warn_fallback
import json
import os
import queue as q
import re
import threading
import time as _time
from datetime import datetime, timezone
import logging
from concurrent.futures import ThreadPoolExecutor, as_completed
from typing import Optional, List, Dict

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
logger = logging.getLogger("api")

from sqlalchemy import select, delete as sa_delete

import uvicorn
import httpx as _httpx
from guest_quota import client_ip
from fastapi import Request, Response, FastAPI, APIRouter, HTTPException, Path, File, UploadFile, Form, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse, JSONResponse

from main import Config, ChatGPT, AIClient, DB_RAG_KEY_MAP, save_rag_config_to_db, ChatError, ERROR_MESSAGES
from pydantic import BaseModel, Field
from schemas import (
    ChatRequest,
    ConfigOut,
    ConfigUpdateRequest,
    ForbiddenDetectRequest,
    ForbiddenDetectResult,
    KnowledgeBaseCreateRequest,
    KnowledgeBaseListOut,
    KnowledgeBaseOut,
    KnowledgeBaseUpdateRequest,
    KnowledgeChunkOut,
    KnowledgeDocumentListOut,
    KnowledgeDocumentOut,
    KnowledgeProcessOut,
    KnowledgeReembedOut,
    KnowledgeSearchOut,
    KnowledgeSearchRequest,
    MemoryFileContentOut,
    MemoryFileListOut,
    MemoryFileSaveRequest,
    MemoryInitRequest,
    MemorySearchOut,
    MessageOut,
    ModelConfigItem,
    ModelConfigOut,
    ModelConfigSaveRequest,
    PromptConfigOut,
    PromptConfigSaveRequest,
    SuggestionsGenerateOut,
    SuggestionsGenerateRequest,
    TextStyle,
    SeoGenerateRequest,
    SeoGenerateResponse,
    SeoGenerateResult,
    SessionCreateRequest,
    SessionHistoryOut,
    SessionOut,
    StatsOut,
    StatusOut,
    SyncDocumentRequest,
    TestConnectivityRequest,
    TestConnectivityResult,
    TokenLogEntryOut,
)
from db import get_db
from models import AiPromptConfig
from knowledge import KnowledgeEngine, EmbeddingClient, RerankerClient, extract_text_from_file, read_local_temp_media, count_tokens, trim_to_tokens
from forbidden_detector import get_detector, ForbiddenDetector
from rate_limit import get_rate_limiter
from auth import chat_account, authenticate, requires_auth, require_permission
from models import ordered_prompts
from starlette.concurrency import run_in_threadpool
from translation.live import translate_one as _tr_live, translate_cached as _tr_live_many
from translation.live import restore_one as _tr_restore, restore_cached as _tr_restore_many
from translation.live import is_target as _is_target

app = FastAPI(title="AI Consultant API", version="1.0.0", docs_url=None, redoc_url=None, openapi_url=None)
router = APIRouter(prefix="/ai")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def ai_auth_middleware(request, call_next):
    """对管理/破坏性 AI 接口强制鉴权（JWT 或内部令牌），公开聊天接口不受影响。"""
    locales = request.query_params.getlist("locale")
    if locales and (len(locales) != 1 or locales[0] not in ("zh", "en")):
        return JSONResponse(status_code=400, content={"detail": "Unsupported locale"},
                            headers={"Cache-Control": "private, no-store"})
    if requires_auth(request.method, request.url.path):
        try:
            request.state.identity = authenticate(
                request.headers.get("authorization"),
                request.headers.get("x-internal-token"),
            )
            path = request.url.path.rstrip("/")
            if path.startswith(("/ai/knowledge-bases", "/ai/knowledge/", "/ai/documents/", "/ai/rag-config")):
                read = request.method == "GET" or path == "/ai/knowledge/search"
                await run_in_threadpool(require_permission, request.state.identity,
                                        "ai:knowledge:view" if read else "ai:knowledge:edit")
            if path.startswith("/ai/editorial"):
                await run_in_threadpool(require_permission, request.state.identity, "content:generate")
            if path.startswith("/ai/seo/generate"):
                await run_in_threadpool(require_permission, request.state.identity, "seo:edit")
            if path == "/ai/sessions" or path.startswith("/ai/sessions/review"):
                await run_in_threadpool(require_permission, request.state.identity, "ai:chat:view")
            if (path.startswith("/ai/prompt-config") or path.startswith("/ai/forbidden/")):
                await run_in_threadpool(require_permission, request.state.identity, "ai:config:edit")
        except HTTPException as e:
            return JSONResponse(status_code=e.status_code, content={"detail": e.detail},
                                headers={"Cache-Control": "private, no-store"})
    response = await call_next(request)
    response.headers["Cache-Control"] = "private, no-store"
    return response

_lock = threading.Lock()

_engine: Optional[ChatGPT] = None

_JSON_MEDIA_TYPE = "application/json"
MEMORY_MD = "MEMORY.md"
KB_ID_DESCRIPTION = "知识库 ID"
KB_NOT_FOUND = "Knowledge base not found"

@app.on_event("startup")
def check_database_schema():
    from db import _engine as db_engine
    from models import validate_schema

    validate_schema(db_engine())


def get_engine() -> ChatGPT:
    global _engine
    if _engine is None:
        _engine = ChatGPT()
        _engine.build_system_prompt()
        # init forbidden detector with same embedder + reranker
        from knowledge import EmbeddingClient, RerankerClient
        get_detector(EmbeddingClient(_engine.config), RerankerClient(_engine.config))
    return _engine


# ── Chat ──────────────────────────────────────────────────────────

def _extract_file_attachment(att: dict, req: ChatRequest, upload_path: str = "") -> dict:
    name = att.get("name") or "file.bin"
    try:
        import base64 as _b64
        raw = None
        if att.get("base64"):
            raw = _b64.b64decode(att["base64"])
        else:
            # 无内联 base64 时，显式从上传目录的 temp 子目录读取本地附件
            ref = att.get("url") or att.get("file_path") or att.get("path") or ""
            if ref:
                raw = read_local_temp_media(ref, upload_path)
        if raw is not None:
            text = extract_text_from_file(raw, name)
            if text:
                req.user_input = (req.user_input or "") + f"\n\n以下是我上传的文件 {name} 的内容：\n```\n{text}\n```"
    except Exception as e:
        logger.warning("Attachment parse failed %s: %s", name, e)
    stripped = dict(att)
    stripped.pop("base64", None)
    return stripped

def _merge_attachments(req: ChatRequest, upload_path: str = "") -> List[Dict]:
    """解析附件中的文件内容并注入用户输入；返回移除 base64 后的附件列表（用于存储）"""
    if not req.attachments:
        return []
    cleaned: List[Dict] = []
    for att in req.attachments:
        if not isinstance(att, dict):
            cleaned.append(att)
        elif att.get("type") == "file" and (
            att.get("base64") or att.get("url") or att.get("file_path") or att.get("path")
        ):
            cleaned.append(_extract_file_attachment(att, req, upload_path))
        else:
            cleaned.append(att)
    return cleaned

def _resolve_chat_images(images: List[str], upload_path: str) -> List[str]:
    """把 /uploads/temp/... 等本地引用解析为 base64 data URL；其余（data:/http(s): 等）保持原样。"""
    if not images:
        return images
    import base64 as _b64
    import mimetypes
    resolved: List[str] = []
    for img in images:
        ref = str(img)
        if ref.startswith("data:"):
            resolved.append(img)
            continue
        data = read_local_temp_media(ref, upload_path)
        if data is None:
            resolved.append(img)
            continue
        ext = os.path.splitext(ref.split("?")[0])[1].lower() or ".jpg"
        mime = mimetypes.guess_type("x" + ext)[0] or "image/jpeg"
        resolved.append("data:" + mime + ";base64," + _b64.b64encode(data).decode("ascii"))
    return resolved

def _limit_stream(reason, message):
    yield f"data: {json.dumps({'type': 'limit', 'reason': reason, 'message': message, 'remaining': 0}, ensure_ascii=False)}\n\n"

def _done_payload(data) -> dict:
    payload = {"type": "done"}
    if isinstance(data, dict):
        payload["content"] = data.get("content", "")
        payload["reasoning"] = data.get("reasoning")
        payload["prompt_tokens"] = data.get("prompt_tokens", 0)
        payload["completion_tokens"] = data.get("completion_tokens", 0)
        payload["total_tokens"] = data.get("total_tokens", 0)
        payload["model"] = data.get("model", "")
        if data.get("finish_reason") == "stopped":
            payload["stopped"] = True
        rec = data.get("recommendations")
        if rec and any(v for v in rec.values()):
            payload["recommendations"] = rec
    return payload

def _chat_run(eng, req, attachments, sid, sync_q, stop_evt, guest_id=None, asked_at=None):
    try:
        result = eng.chat(
            user_input=req.user_input,
            images=req.images,
            attachments=attachments,
            original_input=req.original_input,
            stream=True,
            on_chunk=lambda text: sync_q.put(("content", text)),
            on_reasoning=lambda text: sync_q.put(("reasoning", text)),
            username=req.username,
            session_id=sid,
            use_knowledge=req.use_knowledge,
            use_thinking=req.use_thinking,
            language=req.language,
            stop_event=stop_evt,
            public_site=True,
            asked_at=asked_at,
        )
        if guest_id and (not result.get("content") or result.get("finish_reason") == "stopped"):
            get_rate_limiter().refund_guest(guest_id)
        sync_q.put(("done", result))
    except ChatError as e:
        logger.warning("AI chat error code=%s", e.code)
        # 本轮未成功产生回复，回退游客计数（每「一问一答」只计一次）
        if guest_id:
            get_rate_limiter().refund_guest(guest_id)
        sync_q.put(("error", {"code": e.code, "message": ERROR_MESSAGES.get(e.code, ERROR_MESSAGES["unknown"])}))
    except Exception as e:
        logger.error("AI chat error type=%s", type(e).__name__)
        # 本轮未成功产生回复，回退游客计数（每「一问一答」只计一次）
        if guest_id:
            get_rate_limiter().refund_guest(guest_id)
        sync_q.put(("error", {"code": "unknown", "message": ERROR_MESSAGES["unknown"]}))

def _stream_events(sync_q, stop_evt):
    try:
        while True:
            typ, data = sync_q.get()
            if typ == "done":
                yield f"data: {json.dumps(_done_payload(data), ensure_ascii=False)}\n\n"
                break
            if typ == "error":
                payload = {"type": "error"}
                if isinstance(data, dict):
                    payload.update(data)
                else:
                    payload.update({"code": "unknown", "message": ERROR_MESSAGES.get("unknown", ""),
                                    "detail": str(data)})
                yield f"data: {json.dumps(payload, ensure_ascii=False)}\n\n"
                break
            if typ == "content" or typ == "reasoning":
                yield f"data: {json.dumps({'type': typ, 'content': data}, ensure_ascii=False)}\n\n"
    finally:
        # 客户端断开/取消时通知后台线程停止生成，避免空转与继续计费
        stop_evt.set()

def _prepare_session(eng, req) -> Optional[str]:
    with _lock:
        if req.session_id:
            ok = eng.switch_session(req.session_id)
            if not ok:
                eng.sessions.create(session_id=req.session_id, username=req.username or "")
        if req.username:
            s = eng.current_session()
            if s:
                s.username = req.username
                if req.role:
                    s.role = req.role
        return eng.current_session().session_id if eng.current_session() else None

def _stream_chat_response(eng, req, guest_id=None):
    asked_at = _time.time()
    upload_path = getattr(eng.config, "upload_path", "")
    attachments = _merge_attachments(req, upload_path)
    if req.images:
        req.images = _resolve_chat_images(req.images, upload_path)
    sid = _prepare_session(eng, req)
    sync_q: "q.Queue" = q.Queue()
    stop_evt = threading.Event()
    threading.Thread(target=_chat_run, args=(eng, req, attachments, sid, sync_q, stop_evt, guest_id, asked_at), daemon=True).start()
    return StreamingResponse(_stream_events(sync_q, stop_evt), media_type="text/event-stream")

@router.get("/quota")
def current_quota(request: Request):
    account = chat_account(request)
    limiter = get_rate_limiter()
    try:
        if account:
            _, remaining, wait = limiter.account_window(account.id)
            return {"scope":"account", "limit":limiter.get_limits()["user_limit"],
                    "remaining":remaining, "resetSeconds":wait}
        quota = limiter.guest_quota()
        device = quota.device(request)
        if not device:
            raise HTTPException(428, "Initialize browser quota")
        limit = limiter.get_limits()["guest_limit"]
        key, seconds = quota.key(device, client_ip(request))
        used = int(quota.cache.get(key) or 0)
        return {"scope":"device", "limit":limit, "remaining":max(0,limit-used), "resetSeconds":seconds}
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(503, "Quota temporarily unavailable") from None


@router.post("/chat")
def chat(req: ChatRequest, request: Request):
    if req.language is not None and req.language not in ("zh", "en"):
        raise HTTPException(400, "Unsupported locale")
    # ── 限流检查 ──────────────────────────────────────────────
    limiter = get_rate_limiter()
    account = chat_account(request)
    req.username = account.username if account else None
    req.role = account.role if account else None
    if account:
        try:
            allowed, remaining = limiter.check_user(account.id)
        except Exception:
            raise HTTPException(503, "Quota temporarily unavailable") from None
        reason = "user_rate_limit"
        limit_val = limiter.get_limits()["user_limit"]
        message = f"请求过于频繁，请稍后再试（每分钟最多 {limit_val} 次）。"
    else:
        try:
            device = limiter.guest_quota().device(request)
            if not device:
                raise HTTPException(428, "Initialize browser quota")
            ticket = limiter.reserve_guest(device, client_ip(request))
        except HTTPException:
            raise
        except Exception:
            logger.warning("Guest quota store or proxy configuration unavailable")
            raise HTTPException(503, "Quota temporarily unavailable") from None
        allowed = ticket is not None
        reason = "guest_limit"
        message = "您今日的免费咨询次数已用完，请登录后继续使用AI顾问。"

    if not allowed:
        return StreamingResponse(_limit_stream(reason, message), media_type="text/event-stream")

    reservation = None if req.username else ticket
    try:
        return _stream_chat_response(get_engine(), req, guest_id=reservation)
    except Exception:
        if reservation:
            limiter.refund_guest(reservation)
        raise


# ── Sessions ──────────────────────────────────────────────────────

@router.post("/sessions", response_model=SessionOut)
def create_session(req: SessionCreateRequest):
    with _lock:
        eng = get_engine()
        s = eng.new_session(req.title)
        if req.system_prompt:
            s.system_prompt = req.system_prompt
        if req.model:
            s.model = req.model
        out = _session_to_out(s)
    return out


@router.get("/sessions", response_model=list[SessionOut])
def list_sessions():
    return get_engine().list_sessions()


class SessionReference(BaseModel):
    session_id: str = Field(min_length=1, max_length=128)


class StatsQuery(BaseModel):
    session_id: Optional[str] = Field(default=None, max_length=128)


class DecisionPreview(BaseModel):
    question: str = Field(min_length=1, max_length=500)


@router.post("/sessions/review/simulate")
def simulate_decision(req: DecisionPreview):
    from advisor import public_answer
    from forbidden_detector import get_detector
    engine = get_engine()
    engine.build_system_prompt()
    return public_answer(req.question,engine.client,engine.config.system_prompt,"zh",get_detector(),preview=True)["decision"]


@router.post("/sessions/review")
def review_session(req: SessionReference):
    from question_log import review
    return review(req.session_id)


@router.post("/sessions/history", response_model=SessionHistoryOut)
def read_history_body(req: SessionReference):
    return get_history(req.session_id)


@router.post("/sessions/remove", response_model=StatusOut)
def remove_session_body(req: SessionReference):
    return delete_session(req.session_id)


@router.post("/stats", response_model=StatsOut)
def read_stats_body(req: StatsQuery):
    return stats(req.session_id)


@router.get("/sessions/{session_id}/history", response_model=SessionHistoryOut, responses={404: {"description": "Session not found"}})
def get_history(session_id: str = Path(...)):
    msgs = get_engine().show_history(session_id, None)
    if msgs is None:
        raise HTTPException(404, "Session not found")
    return SessionHistoryOut(session_id=session_id, messages=[MessageOut(**m) for m in msgs])


@router.post("/sessions/{session_id}/switch", response_model=StatusOut, responses={404: {"description": "Session not found"}})
def switch_session(session_id: str = Path(...)):
    ok = get_engine().switch_session(session_id)
    if not ok:
        raise HTTPException(404, "Session not found")
    return StatusOut(status="ok", message=f"Switched to {session_id}")


@router.delete("/sessions/{session_id}", response_model=StatusOut)
def delete_session(session_id: str = Path(...)):
    get_engine().delete_session(session_id)
    return StatusOut(status="ok", message=f"Deleted {session_id}")


# ── Stats & Logs ─────────────────────────────────────────────────

@router.get("/stats", response_model=StatsOut)
def stats(session_id: Optional[str] = None):
    return StatsOut(**get_engine().token_stats(session_id))


@router.get("/token/logs", response_model=list[TokenLogEntryOut])
def token_logs():
    return get_engine().token_logs()


# ── Models ────────────────────────────────────────────────────────

@router.get("/models", response_model=list[str])
def list_models():
    return get_engine().get_models()


# ── Config ────────────────────────────────────────────────────────

@router.get("/config", response_model=ConfigOut)
def get_config(request: Request, response: Response):
    if not request.headers.get("authorization"):
        try:
            get_rate_limiter().guest_quota().device(request, response)
        except Exception:
            logger.warning("Could not initialize guest quota")
    c = get_engine().config
    limits = get_rate_limiter().get_limits()
    return ConfigOut(
        llm_provider=c.llm_provider,
        llm_base_url=c.llm_base_url,
        llm_model=c.llm_model,
        llm_temperature=c.llm_temperature,
        llm_max_tokens=c.llm_max_tokens,
        llm_top_p=c.llm_top_p,
        system_prompt="",
        llm_frequency_penalty=c.llm_frequency_penalty,
        llm_presence_penalty=c.llm_presence_penalty,
        llm_stop=c.llm_stop,
        llm_seed=c.llm_seed,
        llm_thinking_auto_collapse=c.llm_thinking_auto_collapse,
        llm_enable_thinking=c.llm_enable_thinking,
        llm_thinking_enabled=c.llm_enable_thinking and c.llm_thinking_enabled,
        embedding_provider=c.embedding_provider,
        embedding_base_url=c.embedding_base_url,
        embedding_model=c.embedding_model,
        embedding_dimension=c.embedding_dimension,
        vl_provider=c.vl_provider,
        vl_base_url=c.vl_base_url,
        vl_model=c.vl_model,
        vl_temperature=c.vl_temperature,
        vl_max_tokens=c.vl_max_tokens,
        vl_image_size=c.vl_image_size,
        vl_image_quality=c.vl_image_quality,
        reranker_provider=c.reranker_provider,
        reranker_base_url=c.reranker_base_url,
        reranker_model=c.reranker_model,
        reranker_enabled=c.reranker_enabled,
        reranker_top_k=c.reranker_top_k,
        ai_user_rate_limit=limits["user_limit"],
        ai_guest_daily_limit=limits["guest_limit"],
    )


# reverse mapping: config attribute → env var name

@router.post("/config", response_model=StatusOut)
def update_config(req: ConfigUpdateRequest):
    data = req.model_dump(exclude_none=True)
    with _lock:
        get_engine().update_config(**data)
    # persist relevant fields to os.environ
    for attr, val in data.items():
        env_key = _CONFIG_ATTR_TO_ENV.get(attr)
        if not env_key:
            continue
        if isinstance(val, bool):
            raw = "true" if val else "false"
        elif isinstance(val, list):
            raw = ",".join(str(v) for v in val)
        elif val is None:
            raw = ""
        else:
            raw = str(val)
        os.environ[env_key] = raw
    return StatusOut(status="ok", message="Config updated")


# ── Prompt Config ─────────────────────────────────────────────────

PROMPT_CONFIG_TYPES = [
    "system_prompt", "suggestion", "banned_word", "banned_threshold",
    "welcome_message", "input_placeholder",
    "welcome_message_style", "input_placeholder_style",
]


def _parse_text_style(raw: Optional[str]) -> TextStyle:
    if not raw:
        return TextStyle()
    try:
        data = json.loads(raw)
        if isinstance(data, dict):
            return TextStyle(**data)
    except (ValueError, TypeError) as fallback_error:
        warn_fallback("style.parse", fallback_error)
    return TextStyle()


@router.get("/prompt-config", response_model=PromptConfigOut)
def get_prompt_config(locale: Optional[str] = None):
    return _read_prompt_config(locale, public=True)


@router.get("/prompt-config/admin", response_model=PromptConfigOut)
def admin_prompt_config():
    return _read_prompt_config(None, public=False)


def _read_prompt_config(locale: Optional[str], public: bool):
    sys_prompt = ""
    suggestions = []
    banned = []
    threshold = 0.82
    welcome_message = ""
    input_placeholder = ""
    welcome_style = TextStyle()
    input_placeholder_style = TextStyle()
    with get_db() as db:
        types = [kind for kind in PROMPT_CONFIG_TYPES if not public or
                 kind not in {"system_prompt", "banned_word", "banned_threshold"}]
        rows = db.execute(ordered_prompts(types)).scalars().all()
        for r in rows:
            if r.type == "system_prompt":
                sys_prompt = r.content or ""
            elif r.type == "suggestion":
                suggestions.append(r.content)
            elif r.type == "banned_word":
                banned.append(r.content)
            elif r.type == "banned_threshold":
                try:
                    threshold = float(r.content)
                except (ValueError, TypeError) as fallback_error:
                    warn_fallback("threshold.parse", fallback_error)
            elif r.type == "welcome_message":
                welcome_message = r.content
            elif r.type == "input_placeholder":
                input_placeholder = r.content
            elif r.type == "welcome_message_style":
                welcome_style = _parse_text_style(r.content)
            elif r.type == "input_placeholder_style":
                input_placeholder_style = _parse_text_style(r.content)
    if _is_target(locale):
        sys_prompt = _tr_live(sys_prompt, locale)
        welcome_message = _tr_live(welcome_message, locale)
        input_placeholder = _tr_live(input_placeholder, locale)
        suggestions = _tr_live_many(suggestions, locale)
        banned = _tr_live_many(banned, locale)
    return PromptConfigOut(
        system_prompt=sys_prompt,
        suggestions=suggestions,
        banned_words=banned,
        banned_threshold=threshold,
        welcome_message=welcome_message,
        input_placeholder=input_placeholder,
        welcome_message_style=welcome_style,
        input_placeholder_style=input_placeholder_style,
    )


@router.post("/prompt-config", response_model=StatusOut)
def save_prompt_config(req: PromptConfigSaveRequest, locale: Optional[str] = None):
    # PATCH semantics for the existing POST. Absent settings must survive partial editors.
    aliases = {"suggestions": "suggestion", "banned_words": "banned_word"}
    changed = req.model_dump(exclude_unset=True)
    to_write = {}
    for field, value in changed.items():
        kind = aliases.get(field, field)
        if kind not in PROMPT_CONFIG_TYPES:
            raise HTTPException(400, "Unknown prompt field")
        if value is None:
            values = []
        elif isinstance(value, list):
            values = value
        elif isinstance(value, dict):
            values = [json.dumps(value, ensure_ascii=False)]
        else:
            values = [str(value)]
        to_write[kind] = [v.strip() for v in values if v.strip()]
    with get_db() as db:
        from sqlalchemy import text
        db.execute(text("SELECT pg_advisory_xact_lock(2100014)"))
        for kind, values in to_write.items():
            db.execute(sa_delete(AiPromptConfig).where(AiPromptConfig.type == kind))
            for i, content in enumerate(values):
                db.add(AiPromptConfig(type=kind, content=content, sort_order=i))
    # Also sync to in-memory config so current sessions pick it up
    eng = get_engine()
    eng.build_system_prompt()
    return StatusOut(status="ok", message="Prompt config saved")


# ── 推荐话术 AI 提取 ───────────────────────────────────────────

_SUGGEST_LANG_NAME = {"zh": "简体中文", "en": "English"}


def _cosine(a: List[float], b: List[float]) -> float:
    dot = 0.0
    na = 0.0
    nb = 0.0
    for x, y in zip(a, b):
        dot += x * y
        na += x * x
        nb += y * y
    if na <= 0 or nb <= 0:
        return 0.0
    return dot / ((na ** 0.5) * (nb ** 0.5))


def _select_representative(embeddings: List[List[float]], k: int) -> List[int]:
    """贪心最大最小余弦距离：选出彼此最不相似的代表片段下标，用于去重。"""
    n = len(embeddings)
    if n <= k or k <= 0:
        return list(range(n))
    chosen = [0]
    min_sim = [_cosine(embeddings[i], embeddings[0]) for i in range(n)]
    while len(chosen) < k:
        best = None
        best_sim = None
        for i in range(n):
            if i in chosen:
                continue
            if best is None or min_sim[i] > best_sim:
                best, best_sim = i, min_sim[i]
        chosen.append(best)
        for i in range(n):
            s = _cosine(embeddings[i], embeddings[best])
            if s < min_sim[i]:
                min_sim[i] = s
    return chosen


def _parse_suggestions(text: str, count: int) -> List[str]:
    text = (text or "").strip()
    text = re.sub(r"^```(?:json)?", "", text).strip()
    text = re.sub(r"```$", "", text).strip()
    try:
        start = text.find("[")
        end = text.rfind("]")
        if start != -1 and end > start:
            data = json.loads(text[start:end + 1])
            if isinstance(data, list):
                items = []
                for it in data:
                    if isinstance(it, str) and it.strip():
                        items.append(it.strip())
                    elif isinstance(it, dict):
                        q = (it.get("question") or it.get("text") or "").strip()
                        if q:
                            items.append(q)
                if items:
                    return items[:count]
    except Exception as fallback_error:
        warn_fallback("suggestions.parse", fallback_error)
    items = []
    for line in text.splitlines():
        line = re.sub(r"^\s*(?:[-*\u2022]|\d+[.)、])\s*", "", line).strip()
        if line:
            items.append(line)
    return items[:count]


@router.post("/prompt-config/suggestions/generate", response_model=SuggestionsGenerateOut)
def generate_suggestions(req: SuggestionsGenerateRequest):
    """基于知识库内容，用 Embedding 去重 + Rerank 排序 + LLM 生成推荐话术。"""
    eng = get_engine()
    ke = eng.ke
    count = max(1, min(req.count or 6, 10))
    lang = (req.language or "zh").lower()
    lang_key = "en" if lang.startswith("en") else "zh"

    from advisor import site_libraries
    allowed = site_libraries()
    kb_ids = [kid for kid in (req.kb_ids or allowed) if kid in allowed]

    chunks = ke.sample_chunks(kb_ids, limit=200)
    if not chunks:
        raise HTTPException(400, "知识库暂无可用于提取的文本内容")

    # 2) Embedding 去重，选代表片段
    try:
        embeddings = ke.embedder.embed_batch([c["content"] for c in chunks])
    except Exception as e:
        raise HTTPException(400, f"Embedding 调用失败：{e}")
    reps = [chunks[i] for i in _select_representative(embeddings, min(20, len(chunks)))]

    # 3) Rerank：以「访客常见提问」为主题排序
    intent_query = "访客最可能咨询的产品、服务、价格、使用方法、售后等常见问题" if lang_key == "zh" \
        else "The questions visitors are most likely to ask about products, services, pricing, usage and support"
    if ke.reranker.enabled and len(reps) > 1:
        try:
            reranked = ke.reranker.rerank(intent_query, [c["content"] for c in reps],
                                          top_n=min(15, len(reps)))
            ordered = []
            seen = set()
            for rr in reranked:
                idx = rr.get("index")
                if idx is not None and 0 <= idx < len(reps) and idx not in seen:
                    ordered.append(reps[idx])
                    seen.add(idx)
            ordered.extend(c for i, c in enumerate(reps) if i not in seen)
            if ordered:
                reps = ordered
        except Exception as e:
            logger.warning("Rerank 失败，改用 Embedding 顺序：%s", e)

    # 4) 组装知识摘录（token 预算）
    budget = 3000
    used = 0
    excerpt_parts = []
    for c in reps:
        text = c["content"]
        t = count_tokens(text)
        if used + t > budget:
            text = trim_to_tokens(text, max(0, budget - used))
            t = count_tokens(text)
        if not text:
            break
        excerpt_parts.append(f"【{c['kb_name']}｜{c['doc_title']}】{text}")
        used += t
        if used >= budget:
            break
    excerpt = "\n\n".join(excerpt_parts)

    # 5) LLM 生成（关闭思考模式，避免推理占用输出预算导致正文/JSON 为空）
    lang_name = _SUGGEST_LANG_NAME[lang_key]
    sys_prompt = (
        "你是网站智能顾问的运营助手。根据提供的知识库内容，总结访客最可能点击的快捷提问话术。"
        f"严格输出一个 JSON 字符串数组，包含 {count} 条，每条为一句自然、口语化的提问，"
        f"使用{lang_name}，不要编号、不要解释、不要 Markdown。"
    )
    user_input = f"知识库内容：\n\n{excerpt}\n\n请输出 {count} 条{lang_name}提问的 JSON 数组。"

    def _call(disable_thinking: bool) -> Dict:
        kwargs: Dict[str, Any] = {"max_tokens": 2048, "temperature": 0.5}
        if disable_thinking:
            kwargs["chat_template_kwargs"] = {"enable_thinking": False}
        return eng.client.chat(sys_prompt, [], user_input, **kwargs)

    try:
        try:
            resp = _call(True)
        except Exception as e:
            logger.warning("关闭思考模式调用失败，回退普通调用：%s", e)
            resp = _call(False)
    except Exception as e:
        logger.exception("推荐话术生成 LLM 调用失败")
        raise HTTPException(500, f"LLM 调用失败：{e}")

    raw = resp.get("content", "") or ""
    suggestions = _parse_suggestions(raw, count)
    if not suggestions:
        logger.warning("推荐话术生成解析为空，模型原始返回：%s", raw[:500])
        raise HTTPException(500, "模型未返回有效的推荐话术")
    return SuggestionsGenerateOut(suggestions=suggestions)


# ── Model Config ───────────────────────────────────────────────

ENV_MAP = {
    # ── LLM ──
    "LLM_PROVIDER": "llm_provider",
    "LLM_BASE_URL": "llm_base_url",
    "LLM_API_KEY": "llm_api_key",
    "LLM_MODEL": "llm_model",
    "LLM_TEMPERATURE": "llm_temperature",
    "LLM_MAX_TOKENS": "llm_max_tokens",
    "LLM_TOP_P": "llm_top_p",
    "LLM_FREQUENCY_PENALTY": "llm_frequency_penalty",
    "LLM_PRESENCE_PENALTY": "llm_presence_penalty",
    "LLM_STOP": "llm_stop",
    "LLM_SEED": "llm_seed",
    "LLM_THINKING_KEYWORD": "llm_thinking_keyword",
    "LLM_THINKING_AUTO_COLLAPSE": "llm_thinking_auto_collapse",
    "LLM_ENABLE_THINKING": "llm_enable_thinking",
    "LLM_THINKING_ENABLED": "llm_thinking_enabled",
    # ── Embedding ──
    "EMBEDDING_PROVIDER": "embedding_provider",
    "EMBEDDING_BASE_URL": "embedding_base_url",
    "EMBEDDING_API_KEY": "embedding_api_key",
    "EMBEDDING_MODEL": "embedding_model",
    "EMBEDDING_DIMENSION": "embedding_dimension",
    # ── VL ──
    "VL_PROVIDER": "vl_provider",
    "VL_BASE_URL": "vl_base_url",
    "VL_API_KEY": "vl_api_key",
    "VL_MODEL": "vl_model",
    "VL_TEMPERATURE": "vl_temperature",
    "VL_MAX_TOKENS": "vl_max_tokens",
    "VL_IMAGE_SIZE": "vl_image_size",
    "VL_IMAGE_QUALITY": "vl_image_quality",
    # ── Rerank ──
    "RERANK_PROVIDER": "reranker_provider",
    "RERANK_BASE_URL": "reranker_base_url",
    "RERANK_API_KEY": "reranker_api_key",
    "RERANK_MODEL": "reranker_model",
    "RERANK_ENABLED": "reranker_enabled",
    "RERANK_TOP_K": "reranker_top_k",
}

# reverse mapping: config attribute → env var name
_CONFIG_ATTR_TO_ENV = {v: k for k, v in ENV_MAP.items()}


def _is_sensitive_env_key(key: str) -> bool:
    upper = key.upper()
    return upper == "JWT_SECRET" or upper.endswith("_API_KEY") \
        or upper.endswith("_SECRET") or upper.endswith("_PASSWORD")


def _display_env_value(key: str, val: str) -> str:
    """模型配置回显：敏感项（API Key 等）不返回明文，未配置为空串。"""
    if not val:
        return val
    if _is_sensitive_env_key(key):
        return "******"
    return val

@router.get("/model-config", response_model=ModelConfigOut)
def get_model_config():
    c = get_engine().config
    items = []
    for env_key, attr in ENV_MAP.items():
        val = getattr(c, attr, None)
        if val is None:
            continue
        if isinstance(val, list):
            items.append(ModelConfigItem(key=env_key, value=_display_env_value(env_key, ",".join(val))))
        elif isinstance(val, bool):
            items.append(ModelConfigItem(key=env_key, value=_display_env_value(env_key, "true" if val else "false")))
        else:
            items.append(ModelConfigItem(key=env_key, value=_display_env_value(env_key, str(val))))
    return ModelConfigOut(items=items)


@router.post("/model-config", response_model=StatusOut)
def save_model_config(req: ModelConfigSaveRequest):
    """配置已由后端 Java 写入 system_configs 表，此处从数据库重载并热生效。

    req 保持兼容（页面仍会携带 items），实际以数据库为准。
    """
    try:
        get_engine().reload_model_config_from_db()
        # Recreate knowledge engine (embedder + reranker) with new config
        get_engine()._ke = None
        # Recreate forbidden detector with new embedding/rerank config
        import forbidden_detector as _fd
        _fd._detector = ForbiddenDetector(EmbeddingClient(get_engine().config), RerankerClient(get_engine().config))
        _fd._detector.refresh_all_embeddings()
        return StatusOut(status="ok", message="Model config reloaded from database")
    except Exception as e:
        return StatusOut(status="error", message=str(e))


# ── Model Connectivity Test ──────────────────────────────────────

def _test_llm_connectivity(c, start):
    base_url = (c.llm_base_url or "").rstrip("/")
    api_key = c.llm_api_key or ""
    model = c.llm_model or ""
    if not base_url or not model:
        return TestConnectivityResult(success=False, model_type="llm", message=f"缺少配置: BASE_URL={base_url} MODEL={model}")
    url = f"{base_url}/chat/completions"
    headers = {"Content-Type": _JSON_MEDIA_TYPE}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"
    body = {"model": model, "messages": [{"role": "user", "content": "hi"}], "max_tokens": 5, "stream": False}
    with _httpx.Client(timeout=30) as client:
        resp = client.post(url, headers=headers, json=body)
    latency = round((_time.time() - start) * 1000, 1)
    if resp.status_code == 200:
        return TestConnectivityResult(success=True, model_type="llm", message=f"连接成功 ({resp.status_code})", latency_ms=latency)
    detail = resp.text[:200]
    return TestConnectivityResult(success=False, model_type="llm", message=f"HTTP {resp.status_code}: {detail}", latency_ms=latency)

def _test_embedding_connectivity(c, start):
    base_url = (c.embedding_base_url or c.llm_base_url or "").rstrip("/")
    api_key = c.embedding_api_key or c.llm_api_key or ""
    model = c.embedding_model or ""
    if not base_url or not model:
        return TestConnectivityResult(success=False, model_type="embedding", message=f"缺少配置: BASE_URL={base_url} MODEL={model}")
    url = f"{base_url}/embeddings"
    headers = {"Content-Type": _JSON_MEDIA_TYPE}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"
    body = {"model": model, "input": "Hello"}
    with _httpx.Client(timeout=30) as client:
        resp = client.post(url, headers=headers, json=body)
    latency = round((_time.time() - start) * 1000, 1)
    if resp.status_code == 200:
        data = resp.json()
        dim = len(data.get("data", [{}])[0].get("embedding", []))
        return TestConnectivityResult(success=True, model_type="embedding", message=f"连接成功 维度={dim}", latency_ms=latency)
    detail = resp.text[:200]
    return TestConnectivityResult(success=False, model_type="embedding", message=f"HTTP {resp.status_code}: {detail}", latency_ms=latency)

def _test_vl_connectivity(c, start):
    base_url = (c.vl_base_url or c.llm_base_url or "").rstrip("/")
    api_key = c.vl_api_key or c.llm_api_key or ""
    model = c.vl_model or c.llm_model or ""
    if not base_url or not model:
        return TestConnectivityResult(success=False, model_type="vl", message=f"缺少配置: BASE_URL={base_url} MODEL={model}")
    url = f"{base_url}/chat/completions"
    headers = {"Content-Type": _JSON_MEDIA_TYPE}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"
    body = {"model": model, "messages": [{"role": "user", "content": [{"type": "text", "text": "describe this"}]}], "max_tokens": 10, "stream": False}
    with _httpx.Client(timeout=30) as client:
        resp = client.post(url, headers=headers, json=body)
    latency = round((_time.time() - start) * 1000, 1)
    if resp.status_code == 200:
        return TestConnectivityResult(success=True, model_type="vl", message=f"连接成功 ({resp.status_code})", latency_ms=latency)
    detail = resp.text[:200]
    return TestConnectivityResult(success=False, model_type="vl", message=f"HTTP {resp.status_code}: {detail}", latency_ms=latency)

def _test_rerank_connectivity(c, start):
    base_url = (c.reranker_base_url or "").rstrip("/")
    api_key = c.reranker_api_key or c.llm_api_key or ""
    model = c.reranker_model or ""
    if not base_url or not model:
        return TestConnectivityResult(success=False, model_type="rerank", message=f"缺少配置: BASE_URL={base_url} MODEL={model}")
    url = f"{base_url}/rerank"
    headers = {"Content-Type": _JSON_MEDIA_TYPE}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"
    body = {"model": model, "query": "test", "documents": ["hello world"]}
    with _httpx.Client(timeout=30) as client:
        resp = client.post(url, headers=headers, json=body)
    latency = round((_time.time() - start) * 1000, 1)
    if resp.status_code == 200:
        data = resp.json()
        results = data.get("results") or []
        return TestConnectivityResult(success=True, model_type="rerank", message=f"连接成功 结果数={len(results)}", latency_ms=latency)
    detail = resp.text[:200]
    return TestConnectivityResult(success=False, model_type="rerank", message=f"HTTP {resp.status_code}: {detail}", latency_ms=latency)

_CONNECTIVITY_TESTERS = {
    "llm": _test_llm_connectivity,
    "embedding": _test_embedding_connectivity,
    "vl": _test_vl_connectivity,
    "rerank": _test_rerank_connectivity,
}

@router.post("/model-config/test", response_model=TestConnectivityResult)
def test_model_connectivity(req: TestConnectivityRequest):
    c = Config()
    model_type = req.model_type
    start = _time.time()
    tester = _CONNECTIVITY_TESTERS.get(model_type)
    if tester is None:
        return TestConnectivityResult(success=False, model_type=model_type, message=f"未知模型类型: {model_type}")
    try:
        return tester(c, start)
    except Exception as e:
        latency = round((_time.time() - start) * 1000, 1)
        return TestConnectivityResult(success=False, model_type=model_type, message=str(e), latency_ms=latency)


# ── Memory ────────────────────────────────────────────────────────

class MemoryLookup(BaseModel):
    username: str = Field(max_length=128)
    role: str = Field(default="", max_length=64)
    filename: str = Field(default="profile.md", max_length=255)


class MemorySearch(MemoryLookup):
    keyword: str = Field(max_length=512)


class MemoryUpdate(MemoryLookup):
    content: str


@router.post("/memory/search", response_model=MemorySearchOut)
def search_memory_body(req: MemorySearch):
    return search_memory(req.keyword, req.username, req.role)


@router.post("/memory/file/read", response_model=MemoryFileContentOut)
def read_memory_body(req: MemoryLookup):
    return get_memory_file(req.username, req.filename, req.role, "")


@router.post("/memory/file/save", response_model=StatusOut)
def save_memory_body(req: MemoryUpdate):
    return save_memory_file(req.username, req.filename, req.role, "", MemoryFileSaveRequest(content=req.content))


@router.get("/memory/search", response_model=MemorySearchOut)
def search_memory(keyword: str = Query(...), username: str = Query(...), role: str = Query("")):
    # 记忆严格按用户隔离：必须指定 username，仅检索该用户的记忆
    return MemorySearchOut(results=get_engine().search_memory(username, keyword, role))


@router.delete("/memory", response_model=StatusOut)
def clear_memory():
    get_engine().clear_memory()
    return StatusOut(status="ok", message="Memory cleared")


@router.get("/memory/files", response_model=MemoryFileListOut)
def list_memory_files():
    return MemoryFileListOut(files=get_engine().list_memory_files())


@router.get("/memory/file", response_model=MemoryFileContentOut)
def get_memory_file(username: str = Query(...), filename: str = Query("profile.md"), role: str = Query(""), file_type: str = Query("")):
    try:
        content = get_engine().read_memory_file(username, role, filename)
    except ValueError as e:
        raise HTTPException(400, str(e))
    return MemoryFileContentOut(username=username, filename=filename, content=content)


@router.put("/memory/file", response_model=StatusOut)
def save_memory_file(username: str = Query(...), filename: str = Query("profile.md"), role: str = Query(""), file_type: str = Query(""), req: MemoryFileSaveRequest = None):
    try:
        get_engine().write_memory_file(username, req.content, role, filename)
    except ValueError as e:
        raise HTTPException(400, str(e))
    return StatusOut(status="ok", message=f"Saved {role}/{username}/{filename}")


@router.post("/memory/init", response_model=StatusOut)
def init_memory(username: str = Query(...), role: str = Query("")):
    get_engine().init_user_memory(username, role)
    return StatusOut(status="ok", message=f"Initialized memory for {role}/{username}")


@router.post("/users/{username}/memory/init", response_model=StatusOut)
def init_user_memory(username: str, req: MemoryInitRequest = None):
    """Java端创建用户后调用，初始化六个分层记忆文件"""
    role = req.role if req else ""
    get_engine().init_user_memory(username, role)
    return StatusOut(status="ok", message=f"Initialized memory files for {role}/{username}")


@router.get("/memory/user-files", response_model=MemoryFileListOut)
def list_user_memory_files(username: str = Query(...), role: str = Query("")):
    """List the six layered memory files for a specific user."""
    try:
        content = get_engine().read_memory_file(username, role)
    except ValueError as e:
        raise HTTPException(400, str(e))
    lines = content.strip().splitlines() if content else []
    file_list = [{
        "username": username,
        "filename": "MEMORY.md",
        "role": role,
        "size": len(content),
        "line_count": len(lines),
        "content": content,
        "updated_at": "",
    }]
    return MemoryFileListOut(files=file_list)


# backward compat: operate on the merged view / default profile.md
@router.get("/memory/files/{username}", response_model=MemoryFileContentOut)
def get_memory_file_legacy(username: str):
    content = get_engine().read_memory_file(username)
    return MemoryFileContentOut(username=username, filename="profile.md", content=content)


@router.put("/memory/files/{username}", response_model=StatusOut)
def save_memory_file_legacy(username: str, req: MemoryFileSaveRequest):
    get_engine().write_memory_file(username, req.content, "", "profile.md")
    return StatusOut(status="ok", message=f"Saved {username}/profile.md")


# ── Forbidden Detection ─────────────────────────────────────────────

@router.post("/forbidden/detect", response_model=ForbiddenDetectResult)
def forbidden_detect(req: ForbiddenDetectRequest):
    return get_detector().detect(req.user_input)


@router.post("/forbidden/examples/{example_id}/embed", response_model=StatusOut)
def forbidden_example_embed(example_id: int):
    ok = get_detector().compute_and_store_embedding(example_id)
    if ok:
        return StatusOut(status="ok", message=f"Embedding computed for example {example_id}")
    return StatusOut(status="error", message=f"Failed to compute embedding for example {example_id}")


@router.post("/forbidden/refresh-embeddings", response_model=StatusOut)
def forbidden_refresh_embeddings():
    get_detector().refresh_all_embeddings()
    return StatusOut(status="ok", message="All forbidden example embeddings refreshed")


# ── RAG 开关 ───────────────────────────────────────────────────────

class _RagConfigOut(BaseModel):
    enabled: bool
    kb_ids: List[int] = []
    top_k: int = 6
    threshold: float = 0.5
    max_threshold: float = 0.7
    reranker_enabled: bool = False
    reranker_model: str = ""

class _RagConfigUpdateRequest(BaseModel):
    enabled: Optional[bool] = None
    kb_ids: Optional[List[int]] = None
    top_k: Optional[int] = None
    threshold: Optional[float] = None
    max_threshold: Optional[float] = None
    reranker_enabled: Optional[bool] = None
    reranker_model: Optional[str] = None

@router.get("/rag-config", response_model=_RagConfigOut)
def get_rag_config():
    eng = get_engine()
    # Old settings can refer to removed libraries. Don't send invalid IDs back on the next edit.
    valid = {kb["id"] for kb in eng.ke.list_kbs()}
    selected = [kid for kid in dict.fromkeys(eng.rag_kb_ids) if kid in valid]
    return _RagConfigOut(
        enabled=eng.rag_enabled, kb_ids=selected,
        top_k=eng.rag_top_k, threshold=eng.rag_threshold,
        max_threshold=eng.rag_max_threshold,
        reranker_enabled=eng.rag_reranker_enabled,
        reranker_model=eng.rag_reranker_model or "",
    )

@router.post("/rag-config", response_model=StatusOut)
def update_rag_config(req: _RagConfigUpdateRequest):
    eng = get_engine()
    changes = {"rag_"+field:value for field,value in req.model_dump(exclude_none=True).items()}
    if "rag_kb_ids" in changes:
        valid = {kb["id"] for kb in eng.ke.list_kbs()}
        if not set(changes["rag_kb_ids"]).issubset(valid):
            raise HTTPException(400, "Unknown site library")
        changes["rag_kb_ids"] = list(dict.fromkeys(changes["rag_kb_ids"]))
    try:
        save_rag_config_to_db({DB_RAG_KEY_MAP[field]:value for field,value in changes.items()})
    except Exception:
        raise HTTPException(503, "Could not save retrieval settings") from None
    for field,value in changes.items():
        setattr(eng,field,value)
    return StatusOut(status="ok", message="RAG config updated")


# ── 知识库 ────────────────────────────────────────────────────────

def _get_ke() -> KnowledgeEngine:
    return get_engine().ke


# ── 知识库 CRUD ─────────────────────────────────────────────────

@router.get("/knowledge-bases", response_model=KnowledgeBaseListOut)
def list_knowledge_bases(locale: Optional[str] = None):
    items = _get_ke().list_kbs()
    if _is_target(locale):
        for it in items:
            if isinstance(it, dict):
                if it.get("name"):
                    it["name"] = _tr_live(it.get("name"), locale)
                if it.get("description"):
                    it["description"] = _tr_live(it.get("description"), locale)
    return KnowledgeBaseListOut(items=items)


@router.post("/knowledge-bases", response_model=KnowledgeBaseOut)
def create_knowledge_base(req: KnowledgeBaseCreateRequest, locale: Optional[str] = None):
    if _is_target(locale):
        req.name = _tr_restore(req.name, locale)
        req.description = _tr_restore(req.description, locale)
    kb = _get_ke().create_kb(
        name=req.name, description=req.description, code=req.code,
        chunk_size=req.chunk_size, chunk_overlap=req.chunk_overlap,
        chunk_separator=req.chunk_separator,
        text_preprocessing_rules=req.text_preprocessing_rules,
        embedding_model=req.embedding_model, embedding_dimension=req.embedding_dimension,
        top_k=req.top_k, threshold_min=req.threshold_min, threshold_max=req.threshold_max,
        reranker_model=req.reranker_model, reranker_enabled=req.reranker_enabled,
    )
    return KnowledgeBaseOut(**(_get_ke()._kb_to_dict(kb)))


@router.get("/knowledge-bases/{kb_id}", response_model=KnowledgeBaseOut, responses={404: {"description": KB_NOT_FOUND}})
def get_knowledge_base(kb_id: int = Path(..., description=KB_ID_DESCRIPTION), locale: Optional[str] = None):
    ke = _get_ke()
    kb = ke.get_kb(kb_id)
    if not kb:
        raise HTTPException(404, KB_NOT_FOUND)
    data = ke._kb_to_dict(kb)
    if _is_target(locale):
        if data.get("name"):
            data["name"] = _tr_live(data.get("name"), locale)
        if data.get("description"):
            data["description"] = _tr_live(data.get("description"), locale)
    return KnowledgeBaseOut(**data)


@router.put("/knowledge-bases/{kb_id}", response_model=KnowledgeBaseOut, responses={404: {"description": KB_NOT_FOUND}, 500: {"description": "Failed to update"}})
def update_knowledge_base(kb_id: int = Path(..., description=KB_ID_DESCRIPTION), req: KnowledgeBaseUpdateRequest = None, locale: Optional[str] = None):
    ke = _get_ke()
    kb = ke.get_kb(kb_id)
    if not kb:
        raise HTTPException(404, KB_NOT_FOUND)
    kwargs = req.model_dump(exclude_none=True)
    if "group_name" in kwargs:
        kwargs["group_name"] = kwargs["group_name"].strip()
    if kwargs.get("public_enabled",kb.public_enabled) and not kwargs.get("group_name",kb.group_name):
        raise HTTPException(400, "A public library requires a group")
    if _is_target(locale):
        if kwargs.get("name"):
            kwargs["name"] = _tr_restore(kwargs["name"], locale)
        if kwargs.get("description"):
            kwargs["description"] = _tr_restore(kwargs["description"], locale)
    updated = ke.update_kb_config(kb_id, **kwargs)
    if not updated:
        raise HTTPException(500, "Failed to update")
    return KnowledgeBaseOut(**ke._kb_to_dict(updated))


@router.delete("/knowledge-bases/{kb_id}", response_model=StatusOut, responses={404: {"description": KB_NOT_FOUND}})
def delete_knowledge_base(kb_id: int = Path(..., description=KB_ID_DESCRIPTION)):
    ke = _get_ke()
    kb = ke.get_kb(kb_id)
    if not kb:
        raise HTTPException(404, KB_NOT_FOUND)
    ke.delete_kb(kb_id)
    return StatusOut(status="ok", message="Knowledge base deleted")


@router.post("/knowledge-bases/{kb_id}/clear", response_model=StatusOut, responses={404: {"description": KB_NOT_FOUND}})
def clear_knowledge_base(kb_id: int = Path(..., description=KB_ID_DESCRIPTION)):
    ke = _get_ke()
    kb = ke.get_kb(kb_id)
    if not kb:
        raise HTTPException(404, KB_NOT_FOUND)
    removed = ke.clear_kb_documents(kb_id)
    return StatusOut(status="ok", message=f"Cleared {removed} document(s)")


@router.delete("/knowledge-bases/by-code/{code}", response_model=StatusOut)
def delete_knowledge_base_by_code(code: str):
    ok = _get_ke().delete_kb_by_code(code)
    if not ok:
        return StatusOut(status="ok", message="Knowledge base not found, nothing to delete")
    return StatusOut(status="ok", message=f"Deleted knowledge base {code}")


# ── 文档管理 ─────────────────────────────────────────────────

@router.get("/knowledge-bases/{kb_id}/documents", response_model=KnowledgeDocumentListOut)
def list_documents(kb_id: int = Path(...)):
    return KnowledgeDocumentListOut(items=_get_ke().list_documents(kb_id))


@router.post("/knowledge-bases/{kb_id}/documents/upload", response_model=KnowledgeDocumentOut, responses={404: {"description": KB_NOT_FOUND}})
def upload_document(
    kb_id: int = Path(...),
    file: UploadFile = File(...),
    title: Optional[str] = Form(None),
):
    ke = _get_ke()
    kb = ke.get_kb(kb_id)
    if not kb:
        raise HTTPException(404, KB_NOT_FOUND)

    content_bytes = file.file.read()
    doc_title = title or file.filename or "untitled"
    content = extract_text_from_file(content_bytes, file.filename or "untitled.txt")

    doc = ke.add_document(
        kb_id=kb_id,
        title=doc_title,
        content=content,
        file_name=file.filename or "",
        file_size=len(content_bytes),
    )

    # Auto-process (chunk + embed)
    ke.process_document(doc.id)
    doc = ke.get_document(doc.id)

    return KnowledgeDocumentOut(
        id=doc.id,
        knowledge_base_id=doc.knowledge_base_id,
        title=doc.title,
        file_name=doc.file_name or "",
        file_size=doc.file_size or 0,
        status=doc.status,
        chunk_count=doc.chunk_count or 0,
        created_at=doc.created_at.isoformat() if doc.created_at else "",
        updated_at=doc.updated_at.isoformat() if doc.updated_at else "",
    )


@router.post("/knowledge-bases/{kb_id}/documents/text", response_model=KnowledgeDocumentOut, responses={404: {"description": KB_NOT_FOUND}})
def add_text_document(
    kb_id: int = Path(...),
    title: str = Form(...),
    content: str = Form(...),
):
    ke = _get_ke()
    kb = ke.get_kb(kb_id)
    if not kb:
        raise HTTPException(404, KB_NOT_FOUND)

    doc = ke.add_document(kb_id=kb_id, title=title, content=content, file_name="")
    ke.process_document(doc.id)
    doc = ke.get_document(doc.id)

    return KnowledgeDocumentOut(
        id=doc.id,
        knowledge_base_id=doc.knowledge_base_id,
        title=doc.title,
        status=doc.status,
        chunk_count=doc.chunk_count or 0,
        created_at=doc.created_at.isoformat() if doc.created_at else "",
        updated_at=doc.updated_at.isoformat() if doc.updated_at else "",
    )


@router.post("/documents/{doc_id}/process", response_model=KnowledgeProcessOut)
def process_document(doc_id: int = Path(...)):
    result = _get_ke().process_document(doc_id)
    return KnowledgeProcessOut(**result)


@router.delete("/documents/{doc_id}", response_model=StatusOut, responses={404: {"description": "Document not found"}})
def delete_document(doc_id: int = Path(...)):
    ke = _get_ke()
    doc = ke.get_document(doc_id)
    if not doc:
        raise HTTPException(404, "Document not found")
    ke.delete_document(doc_id)
    return StatusOut(status="ok", message="Document deleted")


# ── 向量搜索 ────────────────────────────────────────────────

@router.post("/knowledge/search", response_model=KnowledgeSearchOut)
def search_knowledge(req: KnowledgeSearchRequest):
    ke = _get_ke()
    if req.kb_id:
        kb = ke.get_kb(req.kb_id)
        if not kb or (req.group_name and req.group_name != kb.group_name):
            return KnowledgeSearchOut(results=[])
        results = ke.search(req.kb_id, req.query, req.top_k, req.threshold, req.max_threshold)
    else:
        results = ke.search_all_kbs(req.query, req.top_k, req.threshold, req.max_threshold, req.group_name)
    return KnowledgeSearchOut(results=[
        KnowledgeChunkOut(**r) for r in results
    ])


@router.post("/knowledge/sync-document", response_model=KnowledgeDocumentOut)
def sync_document(req: SyncDocumentRequest):
    ke = _get_ke()
    result = ke.sync_document(
        kb_id=req.kb_id,
        source_type=req.source_type,
        source_id=req.source_id,
        title=req.title,
        content=req.content,
        file_path=req.file_path or "",
        images=req.images or [],
        kb_code=req.kb_code,
        kb_name=req.kb_name,
        kb_description=req.kb_description or "",
    )
    doc = ke.get_document(result["document_id"])
    return KnowledgeDocumentOut(
        id=doc.id,
        knowledge_base_id=doc.knowledge_base_id,
        title=doc.title,
        status=doc.status,
        chunk_count=doc.chunk_count or 0,
        created_at=doc.created_at.isoformat() if doc.created_at else "",
        updated_at=doc.updated_at.isoformat() if doc.updated_at else "",
    )


@router.delete("/knowledge/sync-document/{source_type}/{source_id}", response_model=StatusOut)
def delete_synced_document(source_type: str, source_id: int):
    ke = _get_ke()
    ok = ke.delete_document_by_source(source_type, source_id)
    if not ok:
        return StatusOut(status="ok", message="Document not found, nothing to delete")
    return StatusOut(status="ok", message=f"Deleted {source_type}/{source_id}")


@router.post("/knowledge/reembed", response_model=KnowledgeReembedOut)
def reembed_knowledge(kb_id: Optional[int] = Query(None)):
    result = _get_ke().reembed_all(kb_id)
    return KnowledgeReembedOut(**result)


# ── SEO/GEO 内容生成 ──────────────────────────────────────────────

SEO_GENERATE_SYSTEM_PROMPT = """你是一位资深的中文 SEO 与 GEO/AEO 优化专家，服务对象是{subject}。

请根据给定的单个页面信息，为该页面生成一套 SEO 与 GEO 内容。要求：

1. description：80-150 字的中文页面描述，用于 meta description 与搜索结果摘要，包含核心关键词，客观具体，避免空泛营销话术。
2. keywords：5-10 个中文关键词数组（不含品牌名重复堆砌）。
3. geo_summary：1-2 句话，直接回答“这个页面/产品是什么”，让 AI 搜索引擎可直接引用，具体、客观、可验证。
4. keyword_entries：8-12 条关键词词库条目，每条包含 keyword、category、intent_note。category 只能是以下之一：品牌、产品、场景、问题、对比。intent_note 用一句话描述用户说出该关键词时的真实意图。
5. faqs：3-6 条 FAQ，每条包含 question、answer。answer 为 1-3 句简洁直接的回答，可带具体数据。

只输出一个 JSON 对象，不要任何解释、前后缀或 markdown 代码块。JSON 结构如下：
{
  "description": "...",
  "keywords": ["..."],
  "geo_summary": "...",
  "keyword_entries": [
    {"keyword": "...", "category": "品牌|产品|场景|问题|对比", "intent_note": "..."}
  ],
  "faqs": [
    {"question": "...", "answer": "..."}
  ]
}"""


def _seo_generate_system_prompt() -> str:
    """SEO/GEO 生成系统提示词：站点身份从 system_configs.site_brand 动态读取；
    未配置品牌信息时使用中性表述，避免在代码中硬编码任何业务内容。"""
    from ai_md import _site_brand
    brand = _site_brand()
    name = str(brand.get("siteName") or "").strip()
    full = str(brand.get("siteFullName") or "").strip()
    if full and name and full != name:
        subject = f"「{name}」（{full}）"
    elif full or name:
        subject = f"「{full or name}」"
    else:
        subject = "本站点"
    return SEO_GENERATE_SYSTEM_PROMPT.replace("{subject}", subject)


def _gen_client():
    """基于引擎配置构造低温度的生成客户端（不影响共享引擎配置）。"""
    base = get_engine().config
    g = Config()
    for attr in ("llm_provider", "llm_base_url", "llm_api_key", "llm_model",
                 "llm_top_p", "llm_frequency_penalty", "llm_presence_penalty",
                 "llm_stop", "llm_seed"):
        setattr(g, attr, getattr(base, attr))
    g.llm_temperature = 0.3
    g.llm_max_tokens = 4000
    return AIClient(g)


def _parse_json_block(text: str) -> dict:
    text = (text or "").strip()
    if text.startswith("```"):
        text = re.sub(r"^```[a-zA-Z]*\s*", "", text)
        text = re.sub(r"\s*```$", "", text)
    si = text.find("{")
    ei = text.rfind("}")
    if si == -1 or ei == -1 or ei <= si:
        raise ValueError("响应中未找到 JSON 对象")
    return json.loads(text[si:ei + 1])


def _build_keyword_entries(data) -> List[Dict]:
    categories = {"品牌", "产品", "场景", "问题", "对比"}
    entries = []
    for ke in (data.get("keyword_entries") or []):
        if not isinstance(ke, dict):
            continue
        kw = str(ke.get("keyword") or "").strip()
        if not kw:
            continue
        cat = str(ke.get("category") or "").strip()
        if cat not in categories:
            cat = "产品"
        entries.append({
            "keyword": kw,
            "category": cat,
            "intent_note": str(ke.get("intent_note") or "").strip(),
        })
    return entries

def _build_faqs(data) -> List[Dict]:
    faqs = []
    for f in (data.get("faqs") or []):
        if not isinstance(f, dict):
            continue
        q = str(f.get("question") or "").strip()
        if not q:
            continue
        faqs.append({"question": q, "answer": str(f.get("answer") or "").strip()})
    return faqs

def _generate_one(client: AIClient, page, sp: str) -> dict:
    user = (
        f"页面标题：{page.title or ''}\n"
        f"页面类型：{page.page_type or 'static'}\n"
        f"所属模块：{page.module_name or '无'}\n\n"
        f"页面内容参考：\n{(page.context or '').strip() or '（无）'}"
    )
    resp = client.chat(sp, [], user, max_tokens=4000, temperature=0.3,
                       chat_template_kwargs={"enable_thinking": False})
    data = _parse_json_block(resp["content"])
    return {
        "key": page.key,
        "description": str(data.get("description") or "").strip(),
        "keywords": [str(k).strip() for k in (data.get("keywords") or []) if str(k).strip()],
        "geo_summary": str(data.get("geo_summary") or "").strip(),
        "keyword_entries": _build_keyword_entries(data),
        "faqs": _build_faqs(data),
    }


def published_source(item_id: int):
    from detail_html import load_detail
    from sqlalchemy import text
    with get_db() as db:
        row = db.execute(text("SELECT module_key,slug FROM content_items WHERE id=:id AND status=1 AND deleted=0"),
                         {"id": item_id}).first()
    if not row:
        raise HTTPException(404, "Published page required")
    item, _, _ = load_detail(row[0], row[1])
    if item["id"] != item_id:
        raise HTTPException(409, "Page changed")
    return item


@router.post("/editorial/{item_id}/{format_name}")
def suggest_content(item_id: int, format_name: str):
    from detail_html import body_text
    from ai_md import _site_brand
    from editorial import generate
    return generate(_gen_client(), _site_brand(), published_source(item_id), body_text, format_name)


@router.post("/seo/generate/{item_id}", response_model=SeoGenerateResult)
def suggest_metadata(item_id: int):
    from detail_html import body_text
    from schemas import SeoGeneratePage
    item = published_source(item_id)
    page = SeoGeneratePage(key=str(item_id), title=item["title"], page_type=item["module_key"],
                           context=((item["summary"] or "")+"\n"+body_text(item))[:6000])
    try:
        result = _generate_one(_gen_client(), page, _seo_generate_system_prompt())
    except Exception as error:
        logger.warning("Metadata generation unavailable (%s)",type(error).__name__)
        raise HTTPException(503, "Generation unavailable") from None
    if not result["description"] or not result["keywords"]:
        raise HTTPException(502, "Incomplete result")
    return SeoGenerateResult(**result)


@router.post("/seo/generate", response_model=SeoGenerateResponse)
def seo_generate(req: SeoGenerateRequest):
    """为多个页面批量生成 SEO/GEO 内容（description/keywords/geo_summary/词库/FAQ）。"""
    if not req.pages:
        return SeoGenerateResponse()
    client = _gen_client()
    workers = max(1, min(int(req.max_concurrency) or 4, len(req.pages)))
    results = []
    failed = []
    sys_prompt = _seo_generate_system_prompt()
    with ThreadPoolExecutor(max_workers=workers) as pool:
        futs = {pool.submit(_generate_one, client, p, sys_prompt): p.key for p in req.pages}
        for fut in as_completed(futs):
            key = futs[fut]
            try:
                results.append(fut.result())
            except Exception:
                logger.exception("SEO generate failed for %s", key)
                failed.append(key)
    order = {p.key: i for i, p in enumerate(req.pages)}
    results.sort(key=lambda r: order.get(r["key"], len(req.pages)))
    return SeoGenerateResponse(results=[SeoGenerateResult(**r) for r in results], failed=failed)


@router.post("/catalog/reload")
def catalog_reload():
    """强制 AI 顾问清除内容目录缓存，下次对话立即重新读取 SEO/GEO 词库
    （seo_keywords / seo_configs.geo_summary / seo_faqs）并重建 embedding。"""
    from intent_recognizer import get_intent_recognizer
    from link_resolver import get_link_resolver
    get_intent_recognizer().clear_cache()
    get_link_resolver().clear_cache()
    return {"status": "ok"}


# ── Health ────────────────────────────────────────────────────────

@router.get("/health", response_model=StatusOut)
def health():
    return StatusOut(status="ok", message="Running")


# ── Helper ────────────────────────────────────────────────────────

def _session_to_out(s) -> SessionOut:
    return SessionOut(
        session_id=s.session_id,
        title=s.title or s.session_id,
        username=s.username or "",
        message_count=len(s.messages),
        created_at=datetime.fromtimestamp(s.created_at, timezone.utc).isoformat(),
        last_active=datetime.fromtimestamp(s.updated_at, timezone.utc).isoformat(),
    )


app.include_router(router)
from detail_html import router as detail_router
app.include_router(detail_router)

# ── GEO .md 页面（/ai/md/*，动态 Markdown 版本） ────────────────────
from ai_md import router as ai_md_router
app.include_router(ai_md_router, prefix="/ai")

# ── 运行时自动翻译：内部接口 + 后台预翻译 worker ────────────────────
from translation.router import router as translate_router
from translation.worker import start_worker as start_translation_worker

app.include_router(translate_router, prefix="/ai")


@app.on_event("startup")
def _start_translation_worker():
    start_translation_worker()

if __name__ == "__main__":
    import multiprocessing
    workers = max(2, multiprocessing.cpu_count() // 2)
    host = os.getenv("PYTHON_HOST", "127.0.0.1")
    port = int(os.getenv("PYTHON_PORT", "8000"))
    uvicorn.run("api:app", host=host, port=port, workers=workers, access_log=False)
