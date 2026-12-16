import logging
import time
from typing import List, Optional, Dict, Any

import numpy as np
from sqlalchemy import select, text as sa_text

from db import get_db
from models import ForbiddenTopicExample

logger = logging.getLogger("ForbiddenDetector")


class ForbiddenDetector:
    """禁答检测器：从 forbidden_topics + forbidden_topic_examples 读取禁答主题与示例，
       对用户输入做关键词预检 + Embedding 召回 + Rerank 打分。

       每个主题下的示例即为不同语言/不同问法的表达，命中任一示例即判定该主题禁止回答。
    """

    DEFAULT_ANSWER = "抱歉，这部分属于系统内部信息，我无法提供。如有业务相关问题，我很乐意继续帮助您。"

    EMBED_RECALL_THRESHOLD = 0.5  # Embedding 召回候选的最低余弦相似度
    EMBED_RECALL_TOP = 5          # 进入 Rerank 的候选数量

    def __init__(self, embedder, reranker=None):
        self.embedder = embedder
        self.reranker = reranker
        self._topic_cache: List[Dict[str, Any]] = []
        self._topic_cache_time = 0
        self._topic_cache_ttl = 60
        self._revision = None

    # ── 加载禁答主题与示例 ────────────────────────────────────

    @staticmethod
    def _parse_embedding(raw) -> Optional[List[float]]:
        if not raw:
            return None
        if isinstance(raw, str):
            s = raw.strip()
            if s.startswith("[") and s.endswith("]"):
                s = s[1:-1]
            s = s.strip()
            if not s:
                return None
            parts = [p.strip() for p in s.split(",") if p.strip() != ""]
            if not parts:
                return None
            try:
                return [float(p) for p in parts]
            except (ValueError, TypeError):
                return None
        if isinstance(raw, (list, tuple)):
            try:
                return [float(v) for v in raw]
            except (ValueError, TypeError):
                return None
        return None

    def _load_topics(self) -> List[Dict[str, Any]]:
        now = time.time()
        with get_db() as db:
            revision = db.execute(sa_text("""
                SELECT count(*), max(updated_at), count(*) FILTER (WHERE enabled),
                       (SELECT max(updated_at) FROM forbidden_topic_examples),
                       (SELECT count(*) FROM forbidden_topic_examples)
                FROM forbidden_topics
            """)).one()
        if (revision == self._revision and self._topic_cache
                and (now - self._topic_cache_time) < self._topic_cache_ttl):
            return self._topic_cache
        topics: List[Dict[str, Any]] = []
        try:
            with get_db() as db:
                rows = db.execute(sa_text("""
                    SELECT t.id, t.name, t.threshold,
                           e.id AS example_id, e.content, e.embedding::text AS embedding
                    FROM forbidden_topics t
                    LEFT JOIN forbidden_topic_examples e ON e.topic_id = t.id
                    WHERE t.enabled = true
                    ORDER BY t.id, e.id
                """)).fetchall()
            by_id: Dict[int, Dict[str, Any]] = {}
            for r in rows:
                tid = r[0]
                topic = by_id.get(tid)
                if topic is None:
                    topic = {"id": tid, "name": r[1], "threshold": r[2], "examples": []}
                    by_id[tid] = topic
                    topics.append(topic)
                if r[3] is not None:
                    topic["examples"].append({
                        "id": r[3],
                        "content": r[4] or "",
                        "embedding": self._parse_embedding(r[5]),
                    })
        except Exception:
            logger.warning("Could not load active topics")
            raise
        self._revision = revision
        self._topic_cache = topics
        self._topic_cache_time = now
        return self._topic_cache

    def _load_global_threshold(self) -> float:
        from models import ordered_prompts
        with get_db() as db:
            rows = db.execute(ordered_prompts(["banned_threshold"])).scalars().all()
            for row in reversed(rows):
                try:
                    return float(row.content)
                except (ValueError, TypeError):
                    logger.warning("Ignoring invalid topic threshold")
        return 0.82

    @staticmethod
    def _cosine(a: List[float], b: List[float]) -> float:
        q = np.array(a)
        v = np.array(b)
        return float(np.dot(q, v) / (np.linalg.norm(q) * np.linalg.norm(v) + 1e-10))

    # ── 示例 embedding 维护 ───────────────────────────────────

    def compute_and_store_embedding(self, example_id: int) -> bool:
        """计算单个禁答示例的 embedding 并写入数据库"""
        try:
            with get_db() as db:
                example = db.execute(
                    select(ForbiddenTopicExample).where(ForbiddenTopicExample.id == example_id)
                ).scalar_one_or_none()
        except Exception as e:
            logger.warning("Load forbidden example %s failed: %s", example_id, e)
            return False
        if not example or not example.content or not example.content.strip():
            logger.warning("Forbidden example %s not found or empty", example_id)
            return False
        try:
            emb = self.embedder.embed(example.content)
        except Exception as e:
            logger.warning("Compute embedding for example %s failed: %s", example_id, e)
            return False
        dim = self.embedder.dimension
        emb_str = "[" + ",".join(str(v) for v in emb[:dim]) + "]"
        try:
            with get_db() as db:
                db.execute(sa_text("""
                    UPDATE forbidden_topic_examples SET embedding = CAST(:emb AS vector) WHERE id = :id
                """), {"emb": emb_str, "id": example_id})
        except Exception as e:
            logger.warning("Store embedding for example %s failed: %s", example_id, e)
            return False
        self._topic_cache = []
        self._topic_cache_time = 0
        return True

    def refresh_all_embeddings(self) -> int:
        """为所有缺失 embedding 的禁答示例批量补算，返回成功数量"""
        try:
            with get_db() as db:
                rows = db.execute(sa_text("""
                    SELECT id FROM forbidden_topic_examples
                    WHERE content IS NOT NULL AND trim(content) <> ''
                      AND (embedding IS NULL)
                """)).fetchall()
        except Exception as e:
            logger.warning("Refresh forbidden embeddings: %s", e)
            return 0
        count = 0
        for r in rows:
            if self.compute_and_store_embedding(r[0]):
                count += 1
        return count

    # ── 检测入口 ────────────────────────────────────────────

    @staticmethod
    def _not_blocked() -> Dict[str, Any]:
        return {"blocked": False, "matched_topic": None, "similarity": 0.0, "answer": ""}

    @staticmethod
    def _blocked(topic_name: str, similarity: float, answer: str) -> Dict[str, Any]:
        return {
            "blocked": True,
            "matched_topic": topic_name,
            "similarity": similarity,
            "answer": answer,
        }

    def _keyword_hit(self, user_input: str, topics: List[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
        text_lower = user_input.lower()
        for t in topics:
            literals = [t["name"]] + [e["content"] for e in t["examples"]]
            for lit in literals:
                if lit and len(lit) > 1 and lit.lower() in text_lower:
                    logger.info("Forbidden topic keyword matched")
                    return self._blocked(t["name"], 1.0, self.DEFAULT_ANSWER)
        return None

    @staticmethod
    def _collect_candidates(topics: List[Dict[str, Any]]) -> List:
        candidates = []
        for t in topics:
            for e in t["examples"]:
                emb = e.get("embedding")
                if emb:
                    candidates.append((t, e, emb))
        return candidates

    def _recall(self, query_emb, candidates: List) -> List:
        scored = []
        for t, e, emb in candidates:
            sim = self._cosine(query_emb, emb)
            scored.append((t, e, sim))
        scored.sort(key=lambda x: x[2], reverse=True)
        recall = [(t, e, s) for t, e, s in scored if s >= self.EMBED_RECALL_THRESHOLD][:self.EMBED_RECALL_TOP]
        if not recall and scored:
            recall = [scored[0]]
        return recall

    def _rerank(self, user_input: str, recall: List) -> Optional[tuple]:
        if not (self.reranker and self.reranker.enabled and recall):
            return None
        try:
            docs = [e["content"] for _, e, _ in recall]
            rr = self.reranker.rerank(user_input, docs, top_n=1)
            if rr and rr[0].get("relevance_score") is not None:
                idx = rr[0].get("index")
                if idx is not None and idx < len(recall):
                    return (recall[idx][0], recall[idx][1], float(rr[0]["relevance_score"]))
        except Exception as e:
            logger.warning("Banned detection rerank failed: %s", e)
        return None

    def detect(self, user_input: str) -> Dict[str, Any]:
        if not user_input or not user_input.strip():
            return self._not_blocked()

        from models import AiPromptConfig
        with get_db() as db:
            words = db.execute(select(AiPromptConfig.content).where(
                AiPromptConfig.type == "banned_word")).scalars().all()
        if any(word.strip() and word.strip().casefold() in user_input.casefold() for word in words):
            return self._blocked("banned_word", 1.0, self.DEFAULT_ANSWER)

        topics = self._load_topics()
        if not topics:
            return self._not_blocked()

        # 1. 关键词预检（主题名 + 示例内容的子串匹配）
        hit = self._keyword_hit(user_input, topics)
        if hit is not None:
            return hit

        # 2. Embedding 召回候选（带向量的示例）
        candidates = self._collect_candidates(topics)
        if not candidates:
            return self._not_blocked()

        try:
            query_emb = self.embedder.embed(user_input)
        except Exception as e:
            logger.warning("Query embedding for banned detection failed: %s", e)
            return self._not_blocked()
        query_emb = query_emb[:self.embedder.dimension]

        recall = self._recall(query_emb, candidates)

        # 3. Rerank 打分判定（Rerank 可用时以 Rerank 分数为准）
        best = self._rerank(user_input, recall)

        # 4. 回退：取最高余弦相似度候选
        if best is None and recall:
            best = (recall[0][0], recall[0][1], recall[0][2])

        if best is None:
            return self._not_blocked()

        topic, example, best_sim = best
        threshold = topic.get("threshold")
        if not threshold or threshold <= 0:
            threshold = self._load_global_threshold()

        if best_sim >= threshold:
            logger.info("Forbidden topic similarity matched")
            return self._blocked(topic["name"], round(best_sim, 4), self.DEFAULT_ANSWER)

        return self._not_blocked()


# singleton
_detector: Optional[ForbiddenDetector] = None


def get_detector(embedder=None, reranker=None) -> ForbiddenDetector:
    global _detector
    if _detector is None:
        if embedder is None:
            from knowledge import EmbeddingClient, RerankerClient
            from main import Config
            cfg = Config()
            embedder = EmbeddingClient(cfg)
            reranker = reranker or RerankerClient(cfg)
        _detector = ForbiddenDetector(embedder, reranker)
    return _detector
