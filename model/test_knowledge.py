import unittest

from backend.workspace import CONTENT
from model.companion import reply
from model.knowledge import CATALOG, _index, retrieve


class KnowledgeTests(unittest.TestCase):
    def test_catalog_answers_have_valid_scope_and_traceability(self):
        card_ids = {card["id"] for card in CONTENT["cards"]}
        entries = CATALOG["entries"]
        self.assertEqual(len({item["id"] for item in entries}), len(entries))
        for entry in entries:
            self.assertTrue(set(entry["related_cards"]) <= card_ids)
            for locale in ("vi", "en"):
                for question in entry["questions"][locale]:
                    with self.subTest(entry=entry["id"], locale=locale, question=question):
                        answer = retrieve(question, locale)
                        self.assertEqual((answer.entry_id, answer.intent, answer.text, answer.source),
                                         (entry["id"], entry["intent"], entry["answers"][locale], entry["source"]))

    def test_intent_normalization_and_companion_integration(self):
        self.assertEqual(retrieve("EVE ơi, cho con hỏi: cá sống ở đâu ạ?", "vi").entry_id, "fish-home")
        self.assertEqual(retrieve("Please, WHY DOES IT RAIN?", "en").entry_id, "rain")
        answer = retrieve("Mặt trăng lấy ánh sáng từ đâu?", "vi")
        self.assertEqual(reply("Mặt trăng lấy ánh sáng từ đâu?", "vi", [], []).text, answer.text)
        self.assertEqual(retrieve("Âm thanh nào? What sound does cat make?", "en"), None)
        self.assertEqual(retrieve("What sound does cat make?", "en").entry_id, "cat-sound")

    def test_abstains_on_new_claims_and_does_not_override_safeguard(self):
        for question, language in [
            ("Con không muốn ăn nữa", "vi"), ("Cá sống ở đâu để mua thuốc?", "vi"),
            ("Does milk cure an illness?", "en"), ("Where do fish live?", "vi"),
            ("Why does it not rain?", "en"),
        ]:
            self.assertIsNone(retrieve(question, language))
        draft = {**CATALOG["entries"][0], "review_status": "draft"}
        self.assertEqual(_index([draft]), {"vi": {}, "en": {}})
        self.assertEqual(reply("Con bị đánh. Tại sao trời có mưa?", "vi", [], []).provider, "safeguard")

    def test_new_fish_phrasings_keep_negation_out(self):
        for question in ("Con cá ở chỗ nào?", "Cá sống dưới nước phải không?", "Cá sống ở đâu vậy ạ?"):
            self.assertEqual(retrieve(question, "vi").entry_id, "fish-home")
        self.assertEqual(retrieve("Do fish live in water?", "en").entry_id, "fish-home")
        self.assertIsNone(retrieve("Cá không sống dưới nước phải không?", "vi"))
