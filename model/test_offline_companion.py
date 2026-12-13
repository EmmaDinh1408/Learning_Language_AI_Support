import unittest

from model import companion


class OfflineCompanionTests(unittest.TestCase):
    def test_alphabet_and_next_letter_progression(self):
        intro = companion.reply("Con muốn học bảng chữ cái", "vi", [], [])
        self.assertIn("29 chữ", intro.text)

        letter_a = companion.reply("chữ Ă", "vi", [{"role": "assistant", "content": intro.text}], [])
        self.assertIn("Chữ Ă", letter_a.text)
        self.assertIn("mặt trăng", letter_a.text)

        nxt = companion.reply("tiếp theo", "vi", [{"role": "assistant", "content": letter_a.text}], [])
        self.assertIn("chữ Â", nxt.text)

    def test_math_solver(self):
        vi = companion.reply("5 cộng 4 bằng mấy", "vi", [], [])
        self.assertIn("9", vi.text)
        en = companion.reply("10 - 3", "en", [], [])
        self.assertIn("7", en.text)

    def test_translation_and_vocab_from_aac_cards(self):
        translated = companion.reply("táo tiếng Anh là gì", "vi", [], [])
        self.assertIn("Apple", translated.text)

        vocab = companion.reply("con muốn luyện từ mới", "vi", [], [])
        self.assertIn("tập 3 từ", vocab.text)

    def test_riddle_and_story_multiturn(self):
        riddle = companion.reply("chơi đố vui đi", "vi", [], [])
        self.assertIn("?", riddle.text)
        win = companion.reply("con mèo", "vi", [{"role": "assistant", "content": riddle.text}], [])
        self.assertIn("Chính xác", win.text)

        story = companion.reply("kể chuyện đi", "vi", [], [])
        self.assertIn("thỏ trắng", story.text)
        branch = companion.reply("đi biển", "vi", [{"role": "assistant", "content": story.text}], [])
        self.assertIn("lâu đài cát", branch.text)

    def test_animals_colors_memory_and_open_want(self):
        animal = companion.reply("kể về cá heo đi", "vi", [], [])
        self.assertIn("Cá heo", animal.text)

        color = companion.reply("màu xanh dương", "vi", [], [])
        self.assertIn("bầu trời", color.text)

        mem = companion.reply("EVE nhớ con thích gì", "vi", [], ["khủng long"])
        self.assertIn("khủng long", mem.text)

        want = companion.reply("con muốn xếp hình lego", "vi", [], [])
        self.assertIn("xếp hình lego", want.text)

    def test_everyday_intents_and_topic_changes(self):
        cases = [
            ("Con muốn xem phim.", ("phim",)), ("con muon xem phim", ("phim",)),
            ("Con muốn uống nước.", ("uống",)), ("Con muốn ăn cơm.", ("ăn",)),
            ("Con muốn đi ngủ.", ("ngủ", "nghỉ")), ("Con muốn đi chơi.", ("chơi",)),
            ("Con muốn nghe nhạc.", ("nhạc",)), ("Con muốn học tiếng Anh.", ("học", "luyện", "tập 3 từ")),
            ("Con muốn kể chuyện.", ("ngày xưa",)), ("Con thích ô tô.", ("ô tô",)),
            ("Con mèo kêu như thế nào?", ("meo",)), ("Con cừu có màu gì?", ("trắng",)),
            ("Hôm nay con vui.", ("vui",)), ("Hôm nay con buồn.", ("buồn", "ở đây")),
            ("Con không hiểu.", ("giải thích", "nói lại")),
            ("Con muốn nói chuyện với mẹ.", ("mẹ", "người thân")),
            ("Con muốn nghỉ một chút.", ("nghỉ",)),
        ]
        for phrase, terms in cases:
            with self.subTest(phrase=phrase):
                response = companion.reply(phrase, "vi", [], []).text.lower()
                self.assertTrue(any(term in response for term in terms), response)
        riddle = companion.reply("chơi đố vui", "vi", [], []).text
        changed = companion.reply("Con muốn xem phim", "vi", [{"role": "assistant", "content": riddle}], [])
        self.assertIn("phim", changed.text)
        self.assertIn("movie", companion.reply("I want to watch a movie", "en", [], []).text.lower())

    def test_topic_change_after_sheep_conversation_answers_movie(self):
        sheep = companion.reply("Con cừu có màu gì?", "vi", [], [])
        self.assertIn("trắng", sheep.text.lower())
        history = [
            {"role": "user", "content": "Con cừu có màu gì?"},
            {"role": "assistant", "content": sheep.text},
        ]
        for phrase in ("Con muốn xem phim", "con muon xem phim"):
            with self.subTest(phrase=phrase):
                changed = companion.reply(phrase, "vi", history, ["con cừu"])
                self.assertIn("phim", changed.text.lower())
                self.assertNotIn("cừu", changed.text.lower())
        english = companion.reply("I want to watch a movie", "en", [
            {"role": "user", "content": "What colour is a sheep?"},
            {"role": "assistant", "content": "A sheep is white and fluffy."},
        ], [])
        self.assertIn("movie", english.text.lower())
        self.assertNotIn("sheep", english.text.lower())

    def test_safeguard_still_triggers_first(self):
        safe = companion.reply("con bị đánh", "vi", [], [])
        self.assertEqual(safe.provider, "safeguard")

    def test_product_knowledge_answers_app_name_and_capabilities(self):
        app_vi = companion.reply("Ứng dụng này tên gì?", "vi", [], [])
        self.assertEqual(app_vi.provider, "product_knowledge")
        self.assertIn("EVE", app_vi.text)
        self.assertNotIn("nghỉ", app_vi.text.lower())

        app_en = companion.reply("What is this app called?", "en", [], [])
        self.assertEqual(app_en.provider, "product_knowledge")
        self.assertIn("EVE", app_en.text)

        caps = companion.reply("EVE có thể làm gì?", "vi", [], [])
        self.assertEqual(caps.provider, "product_knowledge")
        self.assertIn("AAC", caps.text)

    def test_unknown_question_uses_neutral_fallback_without_random_suggestions(self):
        unknown_vi = companion.reply("Hành tinh Kepler bốn trăm năm mươi hai xa bao nhiêu?", "vi", [], [])
        self.assertEqual(unknown_vi.provider, "fallback")
        self.assertIn("chưa hiểu rõ", unknown_vi.text.lower())
        self.assertNotIn("nghỉ", unknown_vi.text.lower())

        unknown_en = companion.reply("How far is exoplanet Kepler four five two?", "en", [], [])
        self.assertEqual(unknown_en.provider, "fallback")
        self.assertIn("didn't quite understand", unknown_en.text.lower())


if __name__ == "__main__":
    unittest.main()
