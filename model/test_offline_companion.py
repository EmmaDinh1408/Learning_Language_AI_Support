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

    def test_safeguard_still_triggers_first(self):
        safe = companion.reply("con bị đánh", "vi", [], [])
        self.assertEqual(safe.provider, "safeguard")


if __name__ == "__main__":
    unittest.main()
