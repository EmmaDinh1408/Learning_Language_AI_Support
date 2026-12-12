"""Multi-turn & branching Scenario Graph Engine (up to 100 turns) + 22 Built-in Bilingual Scenarios (EVE 4.1)."""

from __future__ import annotations

from collections import deque
import secrets

MAX_SCENARIO_NODES = 100
MAX_CUSTOM_SCENARIOS = 40


def _node(
    node_id: str,
    vi: str,
    en: str,
    *,
    kind: str = "prompt",
    card_id: str | None = None,
    segment: str = "",
    options: list[dict] | None = None,
) -> dict:
    return {
        "id": node_id,
        "kind": kind,
        "speaker": "eve",
        "vi": vi,
        "en": en,
        "cardId": card_id,
        "segment": segment,
        "options": options or [],
    }


def _opt(
    opt_id: str,
    vi: str,
    en: str,
    reply_vi: str,
    reply_en: str,
    next_node_id: str,
    card_id: str | None = None,
) -> dict:
    return {
        "id": opt_id,
        "cardId": card_id,
        "vi": vi,
        "en": en,
        "replyVi": reply_vi,
        "replyEn": reply_en,
        "nextNodeId": next_node_id,
    }


def _build_3turn_scenario(
    sid: str,
    vi: str,
    en: str,
    topic_id: str,
    difficulty: int,
    t1: tuple[str, str, str | None, list[tuple[str, str, str, str, str, str | None]]],
    t2: tuple[str, str, str | None, list[tuple[str, str, str, str, str, str | None]]],
    t3: tuple[str, str, str | None, list[tuple[str, str, str, str, str, str | None]]],
    end_vi: str,
    end_en: str,
    end_card: str = "happy",
) -> dict:
    n1_vi, n1_en, n1_c, opts1 = t1
    n2_vi, n2_en, n2_c, opts2 = t2
    n3_vi, n3_en, n3_c, opts3 = t3
    return {
        "id": sid,
        "version": 2,
        "vi": vi,
        "en": en,
        "topicId": topic_id,
        "difficulty": difficulty,
        "entryNodeId": "n1",
        "published": True,
        "builtIn": True,
        "nodes": [
            _node(
                "n1", n1_vi, n1_en, card_id=n1_c, segment="Bắt đầu",
                options=[_opt(f"o1_{i}", o[0], o[1], o[2], o[3], "n2", o[4]) for i, o in enumerate(opts1)],
            ),
            _node(
                "n2", n2_vi, n2_en, card_id=n2_c, segment="Trao đổi",
                options=[_opt(f"o2_{i}", o[0], o[1], o[2], o[3], "n3", o[4]) for i, o in enumerate(opts2)],
            ),
            _node(
                "n3", n3_vi, n3_en, card_id=n3_c, segment="Hoàn thành",
                options=[_opt(f"o3_{i}", o[0], o[1], o[2], o[3], "n_end", o[4]) for i, o in enumerate(opts3)],
            ),
            _node("n_end", end_vi, end_en, kind="ending", card_id=end_card, segment="Kết thúc", options=[]),
        ],
    }


# 22 Built-in Bilingual Multi-turn Scenarios covering every daily life theme from Phase 8.5
BUILTIN_SCENARIOS_V41: list[dict] = [
    _build_3turn_scenario(
        "v41_eat_meal", "Bữa ăn cùng gia đình", "Eating a family meal", "food", 1,
        ("Đến giờ ăn rồi! Con muốn ăn cơm hay bánh mì?", "It is mealtime! Would you like rice or bread?", "eat", [
            ("Cơm", "Rice", "Mẹ lấy một chén cơm ấm cho con nhé.", "Mom will get you a warm bowl of rice.", "rice"),
            ("Bánh mì", "Bread", "Mẹ lấy bánh mì mềm cho con nhé.", "Mom will get you soft bread.", "bread"),
        ]),
        ("Con có muốn thêm canh ấm không?", "Would you like some warm soup too?", "soup", [
            ("Có", "Yes", "Thêm một chén canh ấm thật ngon.", "Here is a warm bowl of soup.", "yes"),
            ("Không", "No", "Được thôi, con ăn món con thích nhé.", "Okay, enjoy the food you chose.", "no"),
        ]),
        ("Ăn xong rồi, con nói gì với mẹ nào?", "All done! What can you say to Mom?", "thanks", [
            ("Cảm ơn", "Thank you", "Con lễ phép quá! Mẹ yêu con.", "So polite! Mom loves you.", "thanks"),
            ("Thêm nữa", "More", "Để mẹ lấy thêm một chút nữa cho con.", "Let Mom get you a little more.", "more"),
        ]),
        "Bữa ăn thật vui và ấm áp!", "What a happy, warm mealtime!",
    ),
    _build_3turn_scenario(
        "v41_drink_water", "Xin uống nước hoặc sữa", "Asking for water or milk", "food", 1,
        ("Con khát rồi phải không? Con muốn uống gì?", "Are you thirsty? What would you like to drink?", "drink", [
            ("Nước", "Water", "Một ly nước mát cho con nhé.", "Here is a cool glass of water.", "water"),
            ("Sữa", "Milk", "Một ly sữa thơm cho con nhé.", "Here is a glass of milk.", "milk"),
        ]),
        ("Con muốn uống ly nhỏ hay thêm nữa?", "Would you like a small cup or more?", "more", [
            ("Làm ơn", "Please", "Con nói làm ơn rất ngoan!", "You said please so nicely!", "please"),
            ("Thêm nữa", "More", "Mẹ rót thêm một chút cho con nhé.", "Let me pour a little more.", "more"),
        ]),
        ("Uống xong rồi, con thấy dễ chịu hơn chưa?", "All done drinking! How do you feel?", "calm", [
            ("Cảm ơn", "Thank you", "Giỏi lắm, con nhớ uống nước đều đặn nhé.", "Great job remembering to drink water.", "thanks"),
            ("Vui", "Happy", "Tuyệt vời quá!", "Wonderful!", "happy"),
        ]),
        "Con đã biết tự xin đồ uống rồi!", "You asked for your drink all by yourself!",
    ),
    _build_3turn_scenario(
        "v41_bathroom", "Xin đi nhà vệ sinh", "Asking to use the bathroom", "need", 1,
        ("Con có cần đi nhà vệ sinh không?", "Do you need to use the bathroom?", "bathroom", [
            ("Nhà vệ sinh", "Bathroom", "Đi cùng mẹ tới nhà vệ sinh ngay nhé.", "Let's go to the bathroom right away.", "bathroom"),
            ("Không", "No", "Khi nào con cần, con cứ bấm thẻ Nhà vệ sinh nhé.", "Whenever you need to go, just tap Bathroom.", "no"),
        ]),
        ("Con cần người lớn giúp mở cửa không?", "Do you need help opening the door?", "open", [
            ("Giúp con", "Help me", "Mẹ mở cửa giúp con ngay đây.", "I will open the door for you right now.", "help"),
            ("Có", "Yes", "Mẹ đứng ngay bên ngoài chờ con nhé.", "I will wait right outside for you.", "yes"),
        ]),
        ("Đi vệ sinh xong mình cần làm gì nào?", "What do we do after using the bathroom?", "wash", [
            ("Rửa tay", "Wash hands", "Đúng rồi! Rửa tay sạch với xà phòng nhé.", "Yes! Wash hands clean with soap.", "wash"),
            ("Cảm ơn", "Thank you", "Mình cùng rửa tay sạch sẽ nha.", "Let's wash our hands clean too.", "thanks"),
        ]),
        "Con rất chủ động và sạch sẽ!", "So independent and clean!",
    ),
    _build_3turn_scenario(
        "v41_ask_help", "Xin giúp đỡ khi gặp khó", "Asking for help", "need", 1,
        ("Hộp đồ chơi hơi chặt. Con làm thế nào?", "The toy box is tight. What can you do?", "open", [
            ("Giúp con", "Help me", "Con gọi giúp đỡ đúng lúc lắm!", "Great job asking for help!", "help"),
            ("Mở", "Open", "Để ba mẹ mở cùng con nhé.", "Let's open it together.", "open"),
        ]),
        ("Con muốn nhờ ai giúp nào?", "Who would you like to ask?", "mom", [
            ("Mẹ", "Mom", "Mẹ đến giúp con ngay đây.", "Mom is right here to help.", "mom"),
            ("Ba", "Dad", "Ba đến giúp con ngay đây.", "Dad is right here to help.", "dad"),
        ]),
        ("Hộp mở ra rồi! Con nói gì nhé?", "The box is open! What can you say?", "thanks", [
            ("Cảm ơn", "Thank you", "Không có chi, con giỏi lắm!", "You're welcome, great job!", "thanks"),
            ("Vui", "Happy", "Con vui lắm phải không nào!", "You look so happy!", "happy"),
        ]),
        "Khi khó, con luôn có thể nói 'Giúp con'!", "Whenever something is hard, you can say 'Help me'!",
    ),
    _build_3turn_scenario(
        "v41_arrive_school", "Đến trường buổi sáng", "Arriving at school", "people", 2,
        ("Mình đến cổng trường rồi! Con thấy cô giáo đang vẫy tay kìa.", "We are at school! Teacher is waving.", "school", [
            ("Cô giáo", "Teacher", "Con chào cô giáo buổi sáng thật ngoan.", "Good morning, Teacher!", "teacher"),
            ("Mẹ", "Mom", "Mẹ ôm con một cái rồi chiều mẹ đón nhé.", "A big hug from Mom, see you this afternoon.", "mom"),
        ]),
        ("Vào lớp, con muốn ngồi vào bàn hay cất balo trước?", "Inside the classroom, what do we do?", "sit", [
            ("Ngồi", "Sit", "Con ngồi ngay ngắn vào chỗ của mình nhé.", "Have a nice seat at your desk.", "sit"),
            ("Đọc sách", "Read", "Cô giáo có quyển sách hay cho con đấy.", "Teacher has a nice book for you.", "read"),
        ]),
        ("Buổi sáng ở lớp con cảm thấy thế nào?", "How do you feel at school this morning?", "happy", [
            ("Vui", "Happy", "Chúc con một ngày học thật vui!", "Have a wonderful day at school!", "happy"),
            ("Bình tĩnh", "Calm", "Con hít thở nhẹ nhàng, cô luôn ở bên con.", "Take a calm breath, Teacher is right here.", "calm"),
        ]),
        "Con đến trường thật tự tin!", "You arrived at school so calmly!",
    ),
    _build_3turn_scenario(
        "v41_talk_teacher", "Nói chuyện với cô giáo", "Talking with Teacher", "people", 2,
        ("Trong giờ học, con muốn nói điều gì với cô giáo?", "During class, what would you like to tell Teacher?", "teacher", [
            ("Giúp con", "Help me", "Cô giáo tới hướng dẫn con ngay nhé.", "Teacher is coming to help you right away.", "help"),
            ("Nhà vệ sinh", "Bathroom", "Con cứ đi nhà vệ sinh rồi quay lại lớp nhé.", "Go ahead to the bathroom and come right back.", "bathroom"),
        ]),
        ("Cô hướng dẫn xong rồi, con đã hiểu chưa?", "Teacher showed you how. Are you ready?", "yes", [
            ("Có", "Yes", "Giỏi lắm, con làm tiếp từng bước nhé.", "Awesome, keep going step by step.", "yes"),
            ("Thêm nữa", "More", "Cô làm chậm lại thêm một lần nữa cho con xem.", "Let Teacher show you slowly one more time.", "more"),
        ]),
        ("Cuối giờ, con nói gì với cô giáo nào?", "At the end of class, what do you say to Teacher?", "thanks", [
            ("Cảm ơn", "Thank you", "Cô cảm ơn con, hẹn gặp lại con nhé!", "Thank you! See you next time!", "thanks"),
            ("Yêu", "Love", "Cô quý con lắm!", "Teacher is proud of you!", "love"),
        ]),
        "Con giao tiếp với cô giáo thật rõ ràng!", "You communicated so clearly with Teacher!",
    ),
    _build_3turn_scenario(
        "v41_greetings", "Chào hỏi ông bà và người thân", "Greeting grandparents and family", "people", 1,
        ("Ông bà đến chơi nhà mình kìa! Con muốn chào ai trước?", "Grandma and Grandpa are visiting! Who do you greet first?", "home", [
            ("Bà", "Grandma", "Con chào bà ạ! Bà vui lắm.", "Hello Grandma! Grandma is so happy.", "grandma"),
            ("Ông", "Grandpa", "Con chào ông ạ! Ông cười tươi kìa.", "Hello Grandpa! Grandpa is smiling.", "grandpa"),
        ]),
        ("Ông bà mang táo và bánh cho con. Con thích gì?", "They brought apples and cookies. What would you like?", "apple", [
            ("Táo", "Apple", "Mời con ăn táo ngọt nhé.", "Here is a sweet apple for you.", "apple"),
            ("Bánh", "Cookie", "Mời con một chiếc bánh thơm nhé.", "Here is a tasty cookie for you.", "cookie"),
        ]),
        ("Khi nhận quà từ ông bà, con nói gì?", "When receiving a treat, what do you say?", "thanks", [
            ("Cảm ơn", "Thank you", "Ông bà khen con ngoan quá!", "Grandma and Grandpa say you are so polite!", "thanks"),
            ("Yêu", "Love", "Ông bà cũng yêu con rất nhiều!", "They love you so much too!", "love"),
        ]),
        "Con chào hỏi thật ấm áp và lễ phép!", "Such warm and polite greetings!",
    ),
    _build_3turn_scenario(
        "v41_play_time", "Chọn trò chơi yêu thích", "Choosing a favorite activity", "activity", 1,
        ("Đến giờ chơi rồi! Con muốn làm gì nào?", "It is playtime! What would you like to do?", "play", [
            ("Vẽ", "Draw", "Mình lấy giấy và bút màu vẽ nhé!", "Let's get paper and crayons to draw!", "draw"),
            ("Đọc sách", "Read", "Mình chọn một quyển sách tranh nhé!", "Let's pick a picture book!", "read"),
        ]),
        ("Con muốn chơi một mình hay chơi cùng ba mẹ?", "Play alone or together?", "mom", [
            ("Mẹ", "Mom", "Mẹ ngồi xuống chơi cùng con ngay đây.", "Mom will sit and play with you.", "mom"),
            ("Bạn", "Friend", "Chơi cùng bạn thật vui!", "Playing with a friend is so fun!", "friend"),
        ]),
        ("Chơi xong rồi, con muốn chơi tiếp hay nghỉ?", "Time to check in: keep playing or rest?", "rest", [
            ("Nghỉ", "Rest", "Mình cất đồ chơi rồi nghỉ ngơi nhé.", "Let's put toys away and rest.", "rest"),
            ("Thêm nữa", "More", "Thêm 5 phút nữa rồi mình cất gọn nhé.", "5 more minutes, then we tidy up.", "more"),
        ]),
        "Giờ chơi thật vui vẻ!", "What a fun playtime!",
    ),
    _build_3turn_scenario(
        "v41_share_toys", "Chia sẻ đồ chơi cùng bạn", "Sharing toys with a friend", "people", 2,
        ("Bạn nhỏ đang nhìn hộp bút màu của con. Bạn muốn mượn một cây.", "A friend looks at your crayons and wants to borrow one.", "friend", [
            ("Có", "Yes", "Con cho bạn mượn một cây màu! Bạn vui lắm.", "You shared a crayon! Your friend is happy.", "yes"),
            ("Dừng lại", "Stop", "Con có thể nói nhẹ: 'Chờ một chút nhé' rồi đổi lượt.", "You can gently say 'Wait a moment' and take turns.", "stop"),
        ]),
        ("Bạn vẽ xong và trả lại bút cho con. Bạn nói cảm ơn!", "Your friend gives the crayon back and says thank you!", "draw", [
            ("Vui", "Happy", "Cùng vẽ với bạn thật vui!", "Drawing with a friend feels great!", "happy"),
            ("Chơi", "Play", "Hai bạn cùng chơi tiếp nhé!", "Let's keep playing together!", "play"),
        ]),
        ("Trước khi về nhà, con vẫy tay chào bạn nhé!", "Before going home, wave goodbye to your friend!", "home", [
            ("Cảm ơn", "Thank you", "Hẹn gặp lại bạn ngày mai!", "See you tomorrow, friend!", "thanks"),
            ("Bạn", "Friend", "Tạm biệt bạn nhé!", "Goodbye, friend!", "friend"),
        ]),
        "Con đã biết luân phiên và chia sẻ rất tốt!", "You practiced turn-taking and sharing so well!",
    ),
    _build_3turn_scenario(
        "v41_supermarket", "Đi siêu thị cùng gia đình", "Going to the supermarket", "food", 2,
        ("Mình tới siêu thị rồi! Con giúp mẹ chọn trái cây nhé?", "We are at the supermarket! Help pick fruit?", "apple", [
            ("Táo", "Apple", "Bỏ mấy quả táo đỏ vào giỏ nhé!", "Let's put red apples in the basket!", "apple"),
            ("Chuối", "Banana", "Bỏ một nải chuối vàng vào giỏ nhé!", "Let's put yellow bananas in the basket!", "banana"),
        ]),
        ("Đi qua quầy đồ uống, con muốn mua thêm gì?", "At the drinks aisle, what shall we buy?", "milk", [
            ("Sữa", "Milk", "Mình lấy hộp sữa con thích nhé.", "Let's get the milk you like.", "milk"),
            ("Nước", "Water", "Mình lấy thêm nước uống nhé.", "Let's grab some water.", "water"),
        ]),
        ("Ra quầy tính tiền, siêu thị hơi ồn. Con thấy sao?", "At checkout, it is a bit noisy. How do you feel?", "calm", [
            ("Bình tĩnh", "Calm", "Con đứng cạnh mẹ chờ một chút là xong ngay.", "Stay right next to Mom, almost done.", "calm"),
            ("Khó chịu", "Uncomfortable", "Mẹ hiểu rồi, mình thanh toán nhanh rồi ra chỗ yên tĩnh nhé.", "I understand, let's finish quickly and go somewhere quiet.", "uncomfortable"),
        ]),
        "Con đi siêu thị phụ giúp gia đình rất giỏi!", "You were a wonderful supermarket helper!",
    ),
    _build_3turn_scenario(
        "v41_park_walk", "Đi dạo công viên", "Visiting the park", "activity", 2,
        ("Hôm nay trời mát, mình ra công viên! Con muốn làm gì trước?", "It is a nice day at the park! What first?", "walk", [
            ("Đi bộ", "Walk", "Mình cùng đi bộ ngắm cây xanh nhé.", "Let's walk and look at the trees.", "walk"),
            ("Chơi", "Play", "Mình ra khu trò chơi nhé.", "Let's go to the playground.", "play"),
        ]),
        ("Chơi một lúc hơi nắng rồi, con cần gì nào?", "After playing a bit, what do you need?", "water", [
            ("Nước", "Water", "Ngồi xuống ghế đá uống nước mát nhé.", "Let's sit on the bench and drink water.", "water"),
            ("Nghỉ", "Rest", "Mình ngồi nghỉ dưới bóng cây mát nhé.", "Let's rest under the cool shade.", "rest"),
        ]),
        ("Trời chiều rồi, mình về nhà thôi!", "It is getting late, time to head home!", "home", [
            ("Nhà", "Home", "Về nhà tắm rửa sạch sẽ nào!", "Let's go home and freshen up!", "home"),
            ("Vui", "Happy", "Hôm nay đi công viên vui quá!", "The park was so much fun today!", "happy"),
        ]),
        "Chuyến đi công viên thật thoải mái!", "What a lovely park trip!",
    ),
    _build_3turn_scenario(
        "v41_bookstore", "Đi nhà sách chọn truyện", "Visiting the bookstore", "activity", 2,
        ("Mình bước vào nhà sách yên tĩnh. Con muốn xem góc nào?", "We are in the quiet bookstore. Which corner?", "read", [
            ("Đọc sách", "Read", "Góc sách tranh có rất nhiều hình đẹp!", "The picture book corner has lovely illustrations!", "read"),
            ("Vẽ", "Draw", "Góc bút màu và tập vẽ ở ngay đây!", "The drawing and coloring section is right here!", "draw"),
        ]),
        ("Con tìm thấy một quyển rất thích. Con muốn ngồi xem thử không?", "You found one you like! Sit and look inside?", "sit", [
            ("Ngồi", "Sit", "Con ngồi xuống ghế nhỏ xem nhẹ nhàng nhé.", "Have a seat on the little chair and look gently.", "sit"),
            ("Mở", "Open", "Mình lật từng trang thật nhẹ tay nhé.", "Let's turn each page gently.", "open"),
        ]),
        ("Mình mua quyển này mang về nhà nhé!", "Shall we take this one home?", "yes", [
            ("Có", "Yes", "Mình ra quầy cảm ơn cô thu ngân rồi về nhé.", "Let's pay and say thank you!", "yes"),
            ("Cảm ơn", "Thank you", "Con lịch sự quá!", "So polite!", "thanks"),
        ]),
        "Con đi nhà sách thật nhẹ nhàng và tập trung!", "So calm and focused at the bookstore!",
    ),
    _build_3turn_scenario(
        "v41_order_food", "Gọi món khi đi ăn ngoài", "Ordering food at a café", "food", 3,
        ("Mình ngồi vào bàn ở quán ăn. Con muốn gọi món gì?", "We are seated at the café. What would you like to order?", "eat", [
            ("Bánh mì", "Bread", "Cho bé một phần bánh mì nhé.", "One bread plate for you.", "bread"),
            ("Cơm", "Rice", "Cho bé một phần cơm ấm nhé.", "One warm rice dish for you.", "rice"),
        ]),
        ("Cô phục vụ hỏi con muốn uống gì kèm theo?", "The server asks what drink you would like.", "drink", [
            ("Nước", "Water", "Cho con một ly nước lọc, làm ơn.", "A glass of water, please.", "water"),
            ("Sữa", "Milk", "Cho con một ly sữa, làm ơn.", "A glass of milk, please.", "milk"),
        ]),
        ("Món ăn mang ra rồi! Con nói gì với cô phục vụ?", "The food arrived! What do you say?", "thanks", [
            ("Cảm ơn", "Thank you", "Cô phục vụ cười tươi khen con ngoan!", "The server smiles and says you are so polite!", "thanks"),
            ("Vui", "Happy", "Chúc con ăn ngon miệng nhé!", "Enjoy your meal!", "happy"),
        ]),
        "Con đã biết tự gọi món lịch sự rồi!", "You ordered your meal so politely!",
    ),
    _build_3turn_scenario(
        "v41_get_dressed", "Mặc quần áo buổi sáng", "Getting dressed in the morning", "need", 1,
        ("Sáng rồi, mình thay quần áo đi chơi nhé! Con sẵn sàng chưa?", "Morning! Time to get dressed. Ready?", "stand", [
            ("Có", "Yes", "Tuyệt vời, con đứng lên để mặc áo nhé.", "Great, stand up to put on your shirt.", "yes"),
            ("Giúp con", "Help me", "Mẹ cài nút áo giúp con nhé.", "Mom will help with the buttons.", "help"),
        ]),
        ("Chiếc áo này có làm con thấy thoải mái không?", "Does this shirt feel comfortable?", "calm", [
            ("Vui", "Happy", "Áo mềm và vừa vặn lắm!", "Soft and comfy!", "happy"),
            ("Khó chịu", "Uncomfortable", "Mẹ đổi sang chiếc áo mềm hơn cho con ngay nhé.", "Let's switch to a softer shirt right away.", "uncomfortable"),
        ]),
        ("Mặc xong rồi, mình đi rửa mặt hay ăn sáng nào?", "All dressed! What is next?", "eat", [
            ("Rửa tay", "Wash hands", "Rửa tay mặt mát mẻ rồi ăn sáng nhé.", "Freshen up and then breakfast.", "wash"),
            ("Ăn", "Eat", "Đi ăn sáng ngon lành thôi!", "Time for a yummy breakfast!", "eat"),
        ]),
        "Con tự chuẩn bị buổi sáng rất giỏi!", "Great job getting dressed!",
    ),
    _build_3turn_scenario(
        "v41_bath_time", "Giờ tắm buổi chiều", "Evening bath time", "activity", 1,
        ("Chiều rồi, mình đi tắm cho mát nhé!", "It is evening, time for a refreshing bath!", "wash", [
            ("Có", "Yes", "Mình vào phòng tắm mở nước ấm nhé.", "Let's get the warm water ready.", "yes"),
            ("Chơi", "Play", "Con mang vịt đồ chơi vào tắm cùng nhé!", "Bring a bath toy along!", "play"),
        ]),
        ("Nước ấm vừa chưa con?", "Is the water temperature comfortable?", "water", [
            ("Bình tĩnh", "Calm", "Nước ấm dễ chịu quá!", "Nice and comfortable warm water!", "calm"),
            ("Khó chịu", "Uncomfortable", "Để ba mẹ chỉnh lại nước cho vừa ý con ngay.", "Let's adjust the water right away.", "uncomfortable"),
        ]),
        ("Tắm xong lau khô người, con thấy thế nào?", "All clean and dry! How do you feel?", "happy", [
            ("Vui", "Happy", "Thơm tho và sạch sẽ quá!", "Fresh and clean!", "happy"),
            ("Nghỉ", "Rest", "Mình mặc đồ ngủ mềm mại rồi nghỉ nhé.", "Let's put on cozy pajamas and relax.", "rest"),
        ]),
        "Giờ tắm thật thoải mái!", "A clean and cozy bath time!",
    ),
    _build_3turn_scenario(
        "v41_brush_teeth", "Đánh răng sạch sẽ", "Brushing teeth", "activity", 1,
        ("Ăn tối xong rồi, mình cùng đánh răng nhé!", "After dinner, let's brush our teeth!", "wash", [
            ("Có", "Yes", "Con cầm bàn chải nhỏ của con nhé.", "Grab your toothbrush!", "yes"),
            ("Giúp con", "Help me", "Mẹ lấy kem đánh răng giúp con nhé.", "Mom will put toothpaste on for you.", "help"),
        ]),
        ("Mình chải răng nhẹ nhàng theo vòng tròn, rồi súc miệng với gì?", "Brush gently, then rinse with what?", "water", [
            ("Nước", "Water", "Súc miệng bằng nước sạch thật giỏi!", "Rinse with clean water, great job!", "water"),
            ("Thêm nữa", "More", "Chải thêm một chút mặt trong cho thật sạch nhé.", "Brush a tiny bit more so it sparkles!", "more"),
        ]),
        ("Răng trắng sáng rồi! Con cười một cái nào!", "Sparkling clean teeth! Show a big smile!", "happy", [
            ("Vui", "Happy", "Nụ cười sáng trưng luôn!", "What a bright smile!", "happy"),
            ("Ngủ", "Sleep", "Mình chuẩn bị lên giường ngủ thôi!", "Ready for cozy bedtime!", "sleep"),
        ]),
        "Hàm răng sạch bong!", "Clean and healthy teeth!",
    ),
    _build_3turn_scenario(
        "v41_bedtime", "Chuẩn bị đi ngủ", "Bedtime routine", "activity", 1,
        ("Tối rồi, đến giờ chuẩn bị đi ngủ. Con muốn làm gì trước khi ngủ?", "It is bedtime. What helps you wind down?", "moon", [
            ("Đọc sách", "Read", "Mẹ đọc một câu chuyện ngắn thật êm nhé.", "Mom will read a short, calm story.", "read"),
            ("Nghe", "Listen", "Mình nghe nhạc ru nhẹ nhàng nhé.", "Let's listen to soft lullaby music.", "listen"),
        ]),
        ("Con muốn tắt đèn lớn hay để đèn ngủ dịu nhẹ?", "Ready to dim the lights?", "room", [
            ("Ngủ", "Sleep", "Đèn ngủ dịu nhẹ giúp con dễ ngủ ngon.", "A soft nightlight helps you sleep well.", "sleep"),
            ("Bình tĩnh", "Calm", "Đắp chăn ấm và hít thở nhẹ nhàng nhé.", "Cozy blanket and slow gentle breaths.", "calm"),
        ]),
        ("Chúc con ngủ ngon nhé!", "Good night, sweet dreams!", "love", [
            ("Yêu", "Love", "Ba mẹ yêu con nhiều lắm. Ngủ ngon nhé!", "Mom and Dad love you so much. Good night!", "love"),
            ("Nghỉ", "Rest", "Chúc con một giấc ngủ thật ngon.", "Have a peaceful sleep.", "rest"),
        ]),
        "Chúc bé ngủ thật ngon!", "Sweet dreams!",
    ),
    _build_3turn_scenario(
        "v41_express_feelings", "Chia sẻ cảm xúc của con", "Sharing my feelings", "feeling", 2,
        ("Hôm nay con đang cảm thấy thế nào?", "How are you feeling right now?", "happy", [
            ("Vui", "Happy", "Thật vui khi nghe con nói vậy!", "So glad to hear you feel happy!", "happy"),
            ("Buồn", "Sad", "Cảm ơn con đã nói cho ba mẹ biết. Ba mẹ ở ngay đây với con.", "Thank you for telling me. I am right here with you.", "sad"),
            ("Giận", "Angry", "Con đang giận à? Không sao đâu, mình cùng hít thở chậm nhé.", "Feeling angry? That's okay, let's breathe slowly together.", "angry"),
        ]),
        ("Lúc này điều gì giúp con thấy dễ chịu hơn?", "What would help you feel better right now?", "calm", [
            ("Bình tĩnh", "Calm", "Hít vào thật sâu... thở ra thật chậm...", "Breathe in slowly... breathe out gently...", "calm"),
            ("Nghỉ", "Rest", "Mình ngồi ở góc yên tĩnh một lát nhé.", "Let's sit in a quiet corner for a moment.", "rest"),
        ]),
        ("Con muốn ôm một cái hay uống chút nước không?", "Would you like a hug or a sip of water?", "love", [
            ("Yêu", "Love", "Một cái ôm thật ấm cho con!", "A warm hug for you!", "love"),
            ("Nước", "Water", "Uống một ngụm nước mát nhé.", "Have a cool sip of water.", "water"),
        ]),
        "Nói ra cảm xúc giúp mọi người hiểu con hơn!", "Sharing your feelings helps everyone understand you!",
    ),
    _build_3turn_scenario(
        "v41_ask_break", "Xin nghỉ giải lao khi mệt", "Asking for a break", "feeling", 2,
        ("Đang học hoặc chơi mà con thấy mệt hoặc quá ồn. Con bấm thẻ nào?", "If it gets tiring or noisy, which card can you use?", "tired", [
            ("Nghỉ", "Rest", "Đúng rồi! Con luôn có quyền xin nghỉ một chút.", "Yes! You can always ask for a break.", "rest"),
            ("Dừng lại", "Stop", "Ba mẹ và cô giáo sẽ dừng lại cho con nghỉ ngay.", "Parents and teachers will pause right away.", "stop"),
        ]),
        ("Con muốn nghỉ ở đâu nào?", "Where would you like to take your break?", "room", [
            ("Phòng", "Room", "Về góc yên tĩnh trong phòng 5 phút nhé.", "Take 5 quiet minutes in your room.", "room"),
            ("Ngồi", "Sit", "Ngồi xuống ghế mềm hít thở nhẹ nhàng nhé.", "Sit on a soft chair and breathe slowly.", "sit"),
        ]),
        ("Nghỉ xong thấy khỏe hơn chưa con?", "Feeling better after your break?", "calm", [
            ("Bình tĩnh", "Calm", "Tuyệt vời! Khi nào sẵn sàng mình tiếp tục nhé.", "Wonderful! We continue whenever you are ready.", "calm"),
            ("Có", "Yes", "Con tự điều chỉnh cảm xúc rất giỏi!", "Great self-regulation!", "yes"),
        ]),
        "Xin nghỉ đúng lúc là kỹ năng rất tuyệt vời!", "Asking for a break is a wonderful skill!",
    ),
    _build_3turn_scenario(
        "v41_discomfort", "Báo khi con bị đau hoặc khó chịu", "Telling an adult when uncomfortable or hurt", "feeling", 2,
        ("Nếu con thấy đau hoặc khó chịu trong người, con cần làm gì ngay?", "If something hurts or feels wrong, what should you do?", "hurt", [
            ("Đau", "It hurts", "Con báo ngay cho ba mẹ hoặc cô giáo như vậy rất đúng!", "Telling Mom, Dad, or Teacher right away is great!", "hurt"),
            ("Khó chịu", "Uncomfortable", "Cảm ơn con đã báo sớm để người lớn kiểm tra giúp con.", "Thank you for letting an adult know right away.", "uncomfortable"),
        ]),
        ("Con gọi ai ở gần con nhất nào?", "Who is closest to help you?", "mom", [
            ("Mẹ", "Mom", "Mẹ tới xem cho con ngay đây.", "Mom is checking right away.", "mom"),
            ("Cô giáo", "Teacher", "Cô giáo tới giúp con ngay đây.", "Teacher is coming to help right away.", "teacher"),
        ]),
        ("Con cần giúp đỡ hay uống nước nghỉ ngơi?", "What would help right now?", "help", [
            ("Giúp con", "Help me", "Người lớn luôn ở bên chăm sóc con.", "An adult is right here to take care of you.", "help"),
            ("Nghỉ", "Rest", "Con nằm nghỉ một chút nhé.", "Let's rest quietly for a bit.", "rest"),
        ]),
        "Luôn nói với người lớn khi con đau hoặc khó chịu nhé!", "Always tell a trusted adult when you feel hurt or uncomfortable!",
    ),
    _build_3turn_scenario(
        "v41_wash_hands", "Rửa tay trước khi ăn", "Washing hands before eating", "activity", 1,
        ("Bữa ăn sắp xong rồi! Trước khi ngồi vào bàn mình làm gì?", "Food is almost ready! What do we do before eating?", "wash", [
            ("Rửa tay", "Wash hands", "Đúng rồi! Mình rửa tay sạch với nước và xà phòng nhé.", "Yes! Wash hands with water and soap.", "wash"),
            ("Nước", "Water", "Mở vòi nước nhẹ rồi xoa xà phòng nhé.", "Turn on the water gently and rub with soap.", "water"),
        ]),
        ("Rửa xong rồi, con lau tay khô rồi làm gì tiếp?", "Hands are dry! What next?", "sit", [
            ("Ngồi", "Sit", "Ngồi vào bàn ăn ngay ngắn nào!", "Sit nicely at the table!", "sit"),
            ("Ăn", "Eat", "Sẵn sàng thưởng thức bữa ăn thôi!", "Ready to enjoy the meal!", "eat"),
        ]),
        ("Tay sạch thơm quá! Con thấy sao?", "Clean and fresh hands! How do you feel?", "happy", [
            ("Vui", "Happy", "Con rất có thói quen tốt!", "What a great habit!", "happy"),
            ("Có", "Yes", "Tuyệt lắm!", "Awesome!", "yes"),
        ]),
        "Thói quen rửa tay sạch sẽ thật đáng khen!", "Great clean-hands habit!",
    ),
    _build_3turn_scenario(
        "v41_waiting_turn", "Chờ đến lượt một cách bình tĩnh", "Waiting my turn calmly", "feeling", 3,
        ("Ở khu vui chơi đang có một bạn chơi cầu trượt trước. Con làm gì nhé?", "Another child is on the slide first. What can you do?", "stand", [
            ("Đứng", "Stand", "Con đứng chờ ngay ngắn đến lượt mình!", "Stand and wait nicely for your turn!", "stand"),
            ("Bình tĩnh", "Calm", "Mình đếm nhẹ 1, 2, 3 là tới lượt con ngay!", "Count 1, 2, 3 and it will be your turn!", "calm"),
        ]),
        ("Đến lượt con rồi! Con muốn trượt hay chơi thêm?", "Now it is your turn! What would you like?", "play", [
            ("Chơi", "Play", "Vùuu! Vui quá đi!", "Wheee! So much fun!", "play"),
            ("Thêm nữa", "More", "Mình xếp hàng chơi thêm một lượt nữa nhé.", "Let's line up for one more turn.", "more"),
        ]),
        ("Chờ đợi giỏi như vậy, con thấy tự hào không?", "You waited so patiently! How do you feel?", "happy", [
            ("Vui", "Happy", "Ba mẹ rất tự hào về con!", "Mom and Dad are so proud of you!", "happy"),
            ("Cảm ơn", "Thank you", "Giỏi lắm con yêu!", "Well done!", "thanks"),
        ]),
        "Con đã biết chờ đến lượt thật bình tĩnh!", "You waited your turn so calmly!",
    ),
]


def upgrade_legacy_scenario(story: dict) -> dict:
    """Convert a 4.0 single-turn scenario into the v4.1 multi-turn graph model without losing data."""
    if story.get("version") == 2 and isinstance(story.get("nodes"), list):
        return story
    story_id = story.get("id") or secrets.token_urlsafe(10)
    question = story.get("question") or {}
    followup = story.get("followup") or {}
    raw_options = story.get("options") or []
    raw_end = story.get("end") or ["more", "stop"]

    n1_opts = []
    for idx, opt in enumerate(raw_options):
        cid = opt.get("id")
        branches = opt.get("branches") or [{}]
        first_branch = branches[0] if branches else {}
        n1_opts.append({
            "id": f"opt_{idx}",
            "cardId": cid,
            "vi": first_branch.get("vi") or cid or "Chọn",
            "en": first_branch.get("en") or "",
            "replyVi": first_branch.get("vi") or "Tốt lắm!",
            "replyEn": first_branch.get("en") or "Great!",
            "nextNodeId": "n2",
        })

    n2_opts = [
        {
            "id": f"end_{idx}",
            "cardId": cid,
            "vi": cid,
            "en": cid,
            "replyVi": "Con làm rất tốt!",
            "replyEn": "Great job!",
            "nextNodeId": "n_end",
        }
        for idx, cid in enumerate(raw_end)
    ]

    return {
        "id": story_id,
        "version": 2,
        "vi": story.get("vi", "Tình huống"),
        "en": story.get("en", ""),
        "topicId": story.get("topicId", "activity"),
        "difficulty": int(story.get("difficulty") or 1),
        "entryNodeId": "n1",
        "published": bool(story.get("published", False)),
        "builtIn": bool(story.get("builtIn", False)),
        "nodes": [
            _node("n1", question.get("vi", "Con chọn gì?"), question.get("en", ""), segment="Bắt đầu", options=n1_opts),
            _node("n2", followup.get("vi", "Con muốn làm gì tiếp?"), followup.get("en", ""), segment="Tiếp theo", options=n2_opts),
            _node("n_end", "Con hoàn thành tình huống rất tốt!", "You finished the scenario!", kind="ending", card_id="happy", segment="Kết thúc", options=[]),
        ],
    }


def validate_scenario_graph(story: dict, valid_cards: dict[str, dict]) -> dict:
    """Comprehensive graph validator: entry, endings, dead ends, unescaped cycles, card refs, bilingual completeness, 100-node cap."""
    errors: list[str] = []
    warnings: list[str] = []

    vi_title = str(story.get("vi", "")).strip()
    en_title = str(story.get("en", "")).strip()
    if not 1 <= len(vi_title) <= 120:
        errors.append("Tên tình huống tiếng Việt phải từ 1 đến 120 ký tự.")
    if len(en_title) > 120:
        errors.append("Tên tình huống tiếng Anh tối đa 120 ký tự.")

    nodes = story.get("nodes")
    if not isinstance(nodes, list) or not 1 <= len(nodes) <= MAX_SCENARIO_NODES:
        errors.append(f"Tình huống phải có từ 1 đến {MAX_SCENARIO_NODES} lượt/nút.")
        return {"valid": False, "errors": errors, "warnings": warnings, "nodeCount": 0, "endingCount": 0}

    node_map: dict[str, dict] = {}
    for idx, node in enumerate(nodes):
        if not isinstance(node, dict):
            errors.append(f"Nút #{idx + 1} không hợp lệ.")
            continue
        nid = str(node.get("id", "")).strip()
        if not nid or nid in node_map:
            errors.append(f"Mã nút không hợp lệ hoặc bị trùng: {nid or idx + 1}.")
            continue
        if not str(node.get("vi", "")).strip():
            errors.append(f"Nút “{nid}” thiếu lời thoại tiếng Việt.")
        card_id = node.get("cardId")
        if card_id and card_id not in valid_cards:
            warnings.append(f"Nút “{nid}” tham chiếu thẻ không còn hiển thị ({card_id}).")
        node_map[nid] = node

    entry_id = str(story.get("entryNodeId", "")).strip()
    if entry_id not in node_map:
        errors.append("Thiếu nút bắt đầu hợp lệ (entryNodeId).")
        return {"valid": False, "errors": errors, "warnings": warnings, "nodeCount": len(node_map), "endingCount": 0}

    endings = {nid for nid, n in node_map.items() if n.get("kind") == "ending"}
    if not endings:
        errors.append("Tình huống cần ít nhất một nút kết thúc.")

    # Check outgoing edges, dead ends, card refs, and bilingual completeness
    has_any_en = bool(en_title)
    missing_en_nodes: list[str] = []
    reverse_adj: dict[str, list[str]] = {nid: [] for nid in node_map}

    for nid, node in node_map.items():
        if node.get("en", "").strip():
            has_any_en = True
        elif has_any_en:
            missing_en_nodes.append(nid)

        opts = node.get("options") or []
        if node.get("kind") != "ending":
            if not isinstance(opts, list) or len(opts) == 0:
                errors.append(f"Nút “{nid}” là nút cụt (chưa có lựa chọn tiếp theo hoặc chưa đánh dấu Kết thúc).")
            elif len(opts) > 6:
                errors.append(f"Nút “{nid}” có quá 6 lựa chọn (tối đa 6 để dễ bấm cho trẻ).")
            for oidx, opt in enumerate(opts):
                if not isinstance(opt, dict):
                    errors.append(f"Lựa chọn #{oidx + 1} tại nút “{nid}” không hợp lệ.")
                    continue
                target = opt.get("nextNodeId")
                if target not in node_map:
                    errors.append(f"Lựa chọn “{opt.get('vi', oidx + 1)}” tại nút “{nid}” trỏ tới nút không tồn tại ({target}).")
                else:
                    reverse_adj[target].append(nid)
                ocid = opt.get("cardId")
                if ocid and ocid not in valid_cards:
                    warnings.append(f"Lựa chọn tại nút “{nid}” dùng thẻ đã ẩn/xóa ({ocid}).")
                if not str(opt.get("vi", "")).strip() and not ocid:
                    errors.append(f"Lựa chọn #{oidx + 1} tại nút “{nid}” thiếu nhãn hoặc thẻ.")

    # Forward reachability from entryNodeId
    reachable = {entry_id}
    q = deque([entry_id])
    while q:
        cur = q.popleft()
        for opt in (node_map[cur].get("options") or []):
            nxt = opt.get("nextNodeId")
            if nxt in node_map and nxt not in reachable:
                reachable.add(nxt)
                q.append(nxt)

    unreachable = [nid for nid in node_map if nid not in reachable]
    if unreachable:
        warnings.append(f"Có {len(unreachable)} nút chưa nối từ nút bắt đầu: {', '.join(unreachable[:5])}.")

    # Backward reachability from ending nodes (detects infinite cycles without exit!)
    can_finish = set(endings)
    bq = deque(endings)
    while bq:
        cur = bq.popleft()
        for prev in reverse_adj.get(cur, ()):
            if prev not in can_finish:
                can_finish.add(prev)
                bq.append(prev)

    if entry_id not in can_finish:
        errors.append("Không có đường đi nào từ nút bắt đầu tới nút kết thúc (có thể bị vòng lặp vô hạn).")
    trapped = [nid for nid in reachable if nid not in can_finish]
    if trapped:
        errors.append(f"Có nhánh bị kẹt vòng lặp hoặc không tới được kết thúc: {', '.join(trapped[:5])}.")

    if has_any_en and missing_en_nodes:
        warnings.append(f"Một số nút chưa có bản dịch tiếng Anh ({len(missing_en_nodes)} nút).")

    return {
        "valid": len(errors) == 0,
        "errors": errors,
        "warnings": warnings,
        "nodeCount": len(node_map),
        "endingCount": len(endings),
        "reachableCount": len(reachable),
    }


def sanitize_scenario_graph(body: dict, valid_cards: dict[str, dict], existing_id: str | None = None) -> tuple[dict, dict]:
    nodes_in = body.get("nodes") or []
    clean_nodes = []
    for idx, n in enumerate(nodes_in[:MAX_SCENARIO_NODES]):
        if not isinstance(n, dict):
            continue
        nid = str(n.get("id") or f"n{idx + 1}").strip()[:40]
        kind = "ending" if n.get("kind") == "ending" else "prompt"
        raw_opts = n.get("options") or []
        clean_opts = []
        if kind != "ending" and isinstance(raw_opts, list):
            for oidx, opt in enumerate(raw_opts[:6]):
                if not isinstance(opt, dict):
                    continue
                ocid = opt.get("cardId") if opt.get("cardId") in valid_cards else None
                clean_opts.append({
                    "id": str(opt.get("id") or f"{nid}_o{oidx + 1}").strip()[:40],
                    "cardId": ocid,
                    "vi": str(opt.get("vi", "")).strip()[:100],
                    "en": str(opt.get("en", "")).strip()[:100],
                    "replyVi": str(opt.get("replyVi", "")).strip()[:200],
                    "replyEn": str(opt.get("replyEn", "")).strip()[:200],
                    "nextNodeId": str(opt.get("nextNodeId", "")).strip()[:40],
                })
        ncid = n.get("cardId") if n.get("cardId") in valid_cards else None
        clean_nodes.append({
            "id": nid,
            "kind": kind,
            "speaker": "eve",
            "vi": str(n.get("vi", "")).strip()[:240],
            "en": str(n.get("en", "")).strip()[:240],
            "cardId": ncid,
            "segment": str(n.get("segment", "")).strip()[:50],
            "options": clean_opts,
        })

    story = {
        "id": existing_id or str(body.get("id") or f"sc_{secrets.token_urlsafe(8)}"),
        "version": 2,
        "vi": str(body.get("vi", "")).strip()[:120],
        "en": str(body.get("en", "")).strip()[:120],
        "topicId": str(body.get("topicId") or "activity"),
        "difficulty": max(1, min(3, int(body.get("difficulty") or 1))),
        "entryNodeId": str(body.get("entryNodeId") or (clean_nodes[0]["id"] if clean_nodes else "n1")).strip()[:40],
        "published": bool(body.get("published", False)),
        "builtIn": False,
        "nodes": clean_nodes,
    }
    report = validate_scenario_graph(story, valid_cards)
    return story, report
