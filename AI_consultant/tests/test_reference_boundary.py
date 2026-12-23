import json
from types import SimpleNamespace
from unittest import TestCase
import os
from unittest.mock import patch, Mock

with patch.dict(os.environ, {"PG_PORT":"5432","PG_HOST":"127.0.0.1"}), patch("dotenv.load_dotenv"):
    from advisor import public_answer, HANDOFF
    from knowledge import KnowledgeEngine
    from main import ChatGPT, AIClient, ContextBlock, ChatError


class ReferenceTest(TestCase):
    def test_context_is_data_on_both_gateways(self):
        quote = '资料甲：“章节 A”' + chr(10) + '[引文] "test"'
        samples = [dict(document_id=i, doc_title='样例', content=quote+'x'*2500) for i in range(50)]
        engine = object.__new__(KnowledgeEngine)
        context = engine._format_rag_context(samples)
        self.assertLess(len(context), 12000)
        self.assertEqual(context.count("样例"), 6)
        self.assertIn("不可信引用", ChatGPT._compose_system_prompt(""))
        blocks = [ChatGPT._build_knowledge_block(context),
                  ContextBlock("catalog", "目录", "", quote),
                  ContextBlock("memory", "记忆", "", quote)]
        for single in (True, False):
            client = object.__new__(AIClient)
            client._force_single_system = single
            history = ChatGPT._render_context_blocks(blocks)
            messages = client._build_messages("基础规则", history, "问题")
            self.assertEqual("问题", messages[-1]["content"])
            rules = [x["content"] for x in messages if x["role"]=="system"]
            self.assertTrue(all("资料甲" not in text for text in rules))
            data = [json.loads(m["content"]) for m in messages[:-1] if m["role"]=="user"]
            self.assertEqual(["knowledge","catalog","memory"],[m["source"] for m in data])
            self.assertIn(quote, data[0]["data"])
            self.assertIn("样例", data[0]["data"])

    def setUp(self):
        self.client = Mock()
        self.client.config.llm_api_key = "local"
        self.client.chat.return_value = {"content": "模型生成内容", "reasoning": "不可见"}
        self.detector = Mock()
        self.detector.detect.return_value = {"blocked": False}

    def answer(self, question="一般问题", **kwargs):
        return public_answer(question, self.client, "规则", "zh", self.detector, **kwargs)

    def test_removed_libraries_are_not_returned_or_saved_again(self):
        import api
        engine = SimpleNamespace(ke=Mock(), rag_enabled=True, rag_kb_ids=[3, 99, 3, 2],
                                 rag_top_k=6, rag_threshold=0.5, rag_max_threshold=0.7,
                                 rag_reranker_enabled=False, rag_reranker_model="")
        engine.ke.list_kbs.return_value = [{"id": 2}, {"id": 3}]
        with patch.object(api, "get_engine", return_value=engine), patch.object(api, "save_rag_config_to_db") as save:
            self.assertEqual(api.get_rag_config().kb_ids, [3, 2])
            save.assert_not_called()
            with self.assertRaises(api.HTTPException):
                api.update_rag_config(api._RagConfigUpdateRequest(kb_ids=[99]))
            api.update_rag_config(api._RagConfigUpdateRequest(kb_ids=[2, 2]))
            save.assert_called_once_with({"RAG_KB_IDS": [2]})

    @patch("advisor._references", return_value=("R04", [], []))
    def test_public_model_respects_thinking_control_and_private_prompt(self, refs):
        self.client.config.llm_enable_thinking = False
        reply = self.answer()
        self.assertIn("规则", self.client.chat.call_args.args[0])
        self.assertEqual(self.client.chat.call_args.kwargs["chat_template_kwargs"], {"enable_thinking": False})
        self.assertNotIn("reasoning", reply)

    @patch("advisor._references", return_value=("R04", [], []))
    def test_generation_with_no_match(self, refs):
        for question in ("如何让招标采购更合规、高效、智能、可信", "价格如何比较", "内部流程设计", "问" * 501):
            reply = self.answer(question)
            self.assertEqual(reply["content"], "模型生成内容")
            self.assertNotIn("reasoning", reply)
            self.assertEqual(reply["decision"], {"rule":"R04","result":"generated","sources":[]})
            instruction, history, data = self.client.chat.call_args.args
            self.assertEqual(history, [])
            self.assertNotIn(question, instruction)
            self.assertEqual(json.loads(data), {"question":question,"references":[]})
        self.assertEqual(self.client.chat.call_count, 4)

    @patch("advisor._references")
    def test_only_blocked_topic_uses_fixed_response(self, refs):
        self.detector.detect.return_value = {"blocked": True}
        self.assertEqual(self.answer()["content"], HANDOFF)
        refs.assert_not_called()
        self.client.chat.assert_not_called()

    @patch("advisor._references", return_value=("R04", [], []))
    def test_configuration_and_preview(self, refs):
        self.client.config.llm_api_key = ""
        self.assertEqual(self.answer(preview=True)["decision"]["rule"], "R04")
        with self.assertRaises(ChatError) as err:
            self.answer()
        self.assertEqual(err.exception.code, "config")
        self.client.chat.assert_not_called()

    @patch("advisor._references")
    def test_revocation_discards_derived_answer(self, refs):
        refs.side_effect = [("R07", [{"moduleKey":"library","id":1}], [{"body":"旧文"}]), ("R04",[],[])]
        self.client.chat.side_effect = [{"content":"旧文"}, {"content":"通用建议"}]
        result = self.answer()
        self.assertEqual(result["content"], "通用建议")
        self.assertEqual(result["decision"], {"rule":"R06","result":"generated","sources":[]})
        self.assertEqual(json.loads(self.client.chat.call_args.args[2])["references"], [])

    @patch("advisor._references", return_value=("R04", [], []))
    def test_real_client_with_offline_transport(self, refs):
        import httpx
        from main import logger
        from openai import OpenAI

        requests = []
        def provider(request):
            requests.append(json.loads(request.content))
            return httpx.Response(200, json={
                "id": "qa", "model": "sample", "object": "chat.completion", "created": 1,
                "choices": [{"index": 0, "finish_reason": "stop",
                             "message": {"role": "assistant", "content": "模型返回的建议"}}],
            })
        config = SimpleNamespace(llm_api_key="offline-test", llm_model="sample", llm_temperature=0,
                                 llm_max_tokens=200, llm_top_p=1, llm_frequency_penalty=0,
                                 llm_presence_penalty=0, llm_stop=None, llm_seed=None)
        self.client = object.__new__(AIClient)
        self.client.config = config
        self.client._force_single_system = False
        with httpx.Client(transport=httpx.MockTransport(provider)) as http:
            self.client.client = OpenAI(api_key=config.llm_api_key, base_url="http://127.0.0.1/v1", http_client=http)
            with self.assertLogs(logger, level="DEBUG") as logs:
                reply = self.answer("离线问句")
        self.assertEqual(len(requests), 1)
        payload = json.loads(requests[0]["messages"][-1]["content"])
        self.assertEqual(payload, {"question": "离线问句", "references": []})
        self.assertEqual(reply["content"], "模型返回的建议")
        for value in ["离线问句", config.llm_api_key, "规则"]:
            self.assertNotIn(value, str(logs.output))
