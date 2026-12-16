import unittest

from translation.langdet import detect_lang, should_translate


class LanguageDetectionTest(unittest.TestCase):
    def test_translation_direction(self):
        self.assertEqual(detect_lang("产品介绍"), "zh")
        self.assertEqual(detect_lang("Product guide"), "en")
        self.assertTrue(should_translate("产品介绍", "en"))
        self.assertTrue(should_translate("Product guide", "zh"))
        self.assertFalse(should_translate("产品介绍", "zh"))

    def test_empty_text_and_numeric_identifiers_are_ignored(self):
        for value in (None, "", "  ", "2026-12-15"):
            with self.subTest(value=value):
                self.assertFalse(should_translate(value, "zh"))
