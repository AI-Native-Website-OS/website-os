import ast
import os
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace
from unittest import TestCase
from unittest.mock import patch

with patch.dict(os.environ, {"PG_PORT":"5432","PG_HOST":"127.0.0.1"}), patch("dotenv.load_dotenv"):
    import db
    import main
    import knowledge


def tracker():
    return main.TokenTracker(SimpleNamespace(token_log_enabled=True,
        token_model_pricing={"qa":{"input":0.1,"output":0.2}}))


class FallbackTest(TestCase):
    def test_usage_written_once_with_utc_and_cost(self):
        with patch("main.get_db") as store:
            now = datetime.now(timezone.utc).replace(tzinfo=None)
            job = tracker().record("local",3,5,"qa")
            if job is not None:
                job.result(timeout=5)
            store.return_value.__enter__.return_value.add.assert_called_once()
            row = store.return_value.__enter__.return_value.add.call_args.args[0]
            self.assertEqual((row.total_tokens,row.cost_usd),(8,1.3))
            self.assertGreaterEqual(row.timestamp,now)
            self.assertIsNone(row.timestamp.tzinfo)

    def test_bounded_failure_diagnostics(self):
        with patch("main.get_db",side_effect=RuntimeError("private detail")), self.assertLogs("sino.fallback",level="WARNING") as logs:
            subject=tracker()
            for _ in range(4):
                subject.record("private id",1,1,"qa").result(timeout=5)
        self.assertEqual(len(logs.output),1)
        self.assertIn("usage.write",logs.output[0])
        self.assertNotIn("private",logs.output[0])

    def test_usage_queue_full_does_not_start_another_worker(self):
        with patch("main._usage_slots") as slots, patch("main._usage_workers") as workers:
            slots.acquire.return_value=False
            self.assertIsNone(tracker().record("local",3,5,"qa"))
            slots.acquire.assert_called_once_with(blocking=False)
            workers.submit.assert_not_called()

    def test_malformed_caches(self):
        with patch("db.get_redis") as client:
            client.return_value.lrange.return_value=["private data"]
            self.assertEqual(db.get_cached_short_term("local"),[])
        with patch("knowledge.get_redis") as client:
            client.return_value.get.return_value='{"invalid":"shape"}'
            embed=object.__new__(knowledge.EmbeddingClient)
            embed.config=SimpleNamespace(embedding_model="qa",embedding_dimension=3)
            self.assertIsNone(embed._get_cached("local"))

    def test_no_silent_pass(self):
        for path in Path(__file__).resolve().parents[1].rglob("*.py"):
            if "tests" in path.parts:
                continue
            for node in ast.walk(ast.parse(path.read_text(encoding="utf-8-sig"))):
                if isinstance(node,ast.ExceptHandler):
                    self.assertIsNotNone(node.type,path.name)
                    self.assertFalse(any(isinstance(x,ast.Pass) for x in node.body),(path.name,node.lineno))
