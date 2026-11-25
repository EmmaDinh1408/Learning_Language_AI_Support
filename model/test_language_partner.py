import unittest

from model.language_partner import reply_to


class LanguagePartnerTests(unittest.TestCase):
    def test_vietnamese_request_is_understood_with_or_without_diacritics(self):
        self.assertEqual(reply_to("Con muốn uống sữa", "vi").intent, "request")
        self.assertEqual(reply_to("con muon uong nuoc", "vi").intent, "request")

    def test_english_feeling_receives_supportive_response(self):
        response = reply_to("I feel sad", "en")
        self.assertEqual(response.intent, "support")
        self.assertIn("grown-up", response.text)

    def test_unsupported_language_and_empty_text_are_rejected(self):
        with self.assertRaises(ValueError):
            reply_to("Hello", "fr")
        with self.assertRaises(ValueError):
            reply_to(" ", "vi")


if __name__ == "__main__":
    unittest.main()
