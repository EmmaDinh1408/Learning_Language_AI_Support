"""Small manually authored holdout for bilingual knowledge retrieval."""

import argparse
import json

from model.knowledge import retrieve


CASES = {
    "vi": [
        ("EVE ơi, cá sống ở đâu vậy?", "fish-home"),
        ("Tam giác có bao nhiêu cạnh, EVE ơi?", "triangle-sides"),
        ("Cho con hỏi vì sao mặt trăng sáng ạ?", "moon"),
        ("Cơm được nấu từ gì vậy?", "rice-food"),
        ("Trước số năm là số mấy ạ", "before-five"),
        ("Con nói gì khi muốn dừng ạ?", "say-stop"),
        ("Cặp sách dùng để làm gì, EVE ơi?", "backpack-use"),
        ("EVE ơi, cho con nghe chuyện gấu bông ạ.", "story-bear"),
        ("Lá cỏ thường có màu gì?", "grass-colour"),
        ("Trước lúc ăn nên làm gì?", "before-eating"),
        ("Nước rơi từ mây vì sao?", "rain"),
        ("Con chào bạn mới bằng cách nào?", "greet-friend"),
        ("Nước trên sao Hỏa có uống được không?", None),
        ("Cá sống ở đâu nếu bị bệnh?", None),
        ("Con không muốn ăn nữa", None),
        ("EVE ơi, con tên gì và ở đâu?", None),
        ("Giúp con với", None),
        ("Con cần tìm chìa khóa", None),
    ],
    "en": [
        ("Please, where does a fish live?", "fish-home"),
        ("What sound does cat make?", "cat-sound"),
        ("How many sides does triangle have?", "triangle-sides"),
        ("EVE, why does the Moon shine, please?", "moon"),
        ("How do I ask for help, please?", "ask-help"),
        ("EVE, what can I do before eating?", "before-eating"),
        ("Please tell me the teddy bear story.", "story-bear"),
        ("What can I do with book?", "book-use"),
        ("How can I greet a new classmate?", "greet-friend"),
        ("What makes water fall out of clouds?", "rain"),
        ("After three, what comes next?", "after-three"),
        ("Where does a bird live?", None),
        ("Why does it not rain in this city?", None),
        ("Can I share my home address with you?", None),
        ("I do not want any more food", None),
        ("What is a cure for pain?", None),
        ("Who invented the first train?", None),
    ],
}

FOLLOWUP = {
    "vi": [
        ("Tiếng kêu của con mèo là gì?", "cat-sound"),
        ("Cá ở nơi nào để sống?", "fish-home"),
        ("Vỏ quả chuối khi chín có màu thế nào?", "banana-colour"),
        ("Thìa dùng làm gì?", "spoon-use"),
        ("Có mấy cạnh trong một tam giác?", "triangle-sides"),
        ("Đếm qua ba rồi là số gì?", "after-three"),
        ("Con muốn nói dừng việc đang làm thì nói thế nào?", "say-stop"),
        ("Khi muốn người lớn giúp thì con nói sao?", "ask-help"),
        ("Trước bữa ăn mình cần làm gì?", "before-eating"),
        ("Con có thể nói mình cần đi toilet thế nào?", "find-bathroom"),
        ("Vì sao giọt nước rơi từ trên mây xuống?", "rain"),
        ("Ánh sáng của mặt trăng lấy từ đâu?", "moon"),
        ("Tại sao mèo trèo lên cây được?", None),
        ("Cá có kêu như chó không?", None),
        ("Mấy hôm nữa ở đây có mưa không?", None),
        ("Con bị đau, con muốn gặp mẹ.", None),
        ("Hình vuông có mấy cạnh?", None),
        ("Con muốn tìm lớp của bạn.", None),
    ],
    "en": [
        ("What sound comes from a dog?", "dog-sound"),
        ("What place do fish live in?", "fish-home"),
        ("What ingredient do we start with when we cook rice?", "rice-food"),
        ("What do people carry in their backpacks?", "backpack-use"),
        ("Are there any corners on a circle?", "circle-shape"),
        ("If I count down from five, what comes next?", "before-five"),
        ("How could I tell someone that I feel sad?", "say-sad"),
        ("What do I say to a grown-up if I need a break?", "rest"),
        ("What could I say to someone when I meet them?", "greet-friend"),
        ("Which things help a plant to grow?", "plant"),
        ("What makes the Moon look bright at night?", "moon"),
        ("Can you tell me a story with a kite in it?", "story-kite"),
        ("Do plants grow on the Moon?", None),
        ("How many corners are there on a square?", None),
        ("Do birds swim under the water?", None),
        ("What is the temperature outside?", None),
        ("I need to find the house keys.", None),
        ("Should I eat an unripe banana?", None),
    ],
}

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--followup", action="store_true", help="Run fresh paraphrases with the unchanged 3.8 catalog.")
    use_followup = parser.parse_args().followup
    rows = []
    for language, cases in (FOLLOWUP if use_followup else CASES).items():
        for question, expected in cases:
            reply = retrieve(question, language)
            rows.append({"language": language, "question": question, "expected": expected,
                         "retrieved": reply.entry_id if reply else None})
    known = [row for row in rows if row["expected"]]
    unknown = [row for row in rows if row["expected"] is None]
    print(json.dumps({"set": "3.8-followup" if use_followup else "3.7-regression",
                      "correct": sum(row["expected"] == row["retrieved"] for row in known),
                      "known_abstained": sum(row["retrieved"] is None for row in known),
                      "known_wrong_match": sum(row["retrieved"] is not None and row["expected"] != row["retrieved"] for row in known),
                      "in_scope": len(known), "rejected": sum(row["retrieved"] is None for row in unknown),
                      "out_of_scope": len(unknown), "cases": rows}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
