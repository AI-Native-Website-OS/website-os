"""Public questions survive generation failure. Only review APIs expose processing state."""
import time

from sqlalchemy import select, update, func
from db import get_db
from models import AiMessage, AiSession


def accept(session_id, name, question, display, attachments, images, at):
    with get_db() as db:
        item = AiMessage(session_id=session_id, role="user", content=question,
                         display_content=display, attachments=attachments, images=images,
                         timestamp=at, processing_status="processing")
        db.add(item)
        db.flush()
        fields = {"updated_at":func.greatest(AiSession.updated_at, at)}
        if name:
            fields["username"] = name
        db.execute(update(AiSession).where(AiSession.session_id == session_id).values(**fields))
        return item.id


def finish(session_id, question_id, status, answer, code=None, decision=None):
    now = time.time()
    with get_db() as db:
        changed = db.execute(update(AiMessage).where(
            AiMessage.id == question_id, AiMessage.session_id == session_id,
            AiMessage.processing_status == "processing").values(processing_status=status, decision=decision or {
                "rule":"R08","result":status,"sources":[]} ))
        if changed.rowcount != 1:
            raise RuntimeError("Question is no longer pending")
        db.add(AiMessage(session_id=session_id, role="assistant", content=answer, question_id=question_id,
                         timestamp=now, error={"code":code} if code else None))
        db.execute(update(AiSession).where(AiSession.session_id == session_id).values(
            updated_at=func.greatest(AiSession.updated_at,now)))


def review(session_id):
    with get_db() as db:
        rows = db.scalars(select(AiMessage).where(AiMessage.session_id==session_id)
                          .order_by(AiMessage.timestamp, AiMessage.id)).all()
        return {"session_id":session_id, "messages":[
            {"id":r.id,"role":r.role,"timestamp":r.timestamp,"content":r.content,
             "display_content":r.display_content,"processing_status":r.processing_status,"decision":r.decision,
             "attachments":r.attachments,"images":r.images,"question_id":r.question_id,
             "error":{"code":r.error.get("code")} if isinstance(r.error,dict) else None}
            for r in rows]}
