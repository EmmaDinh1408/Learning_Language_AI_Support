"""Curated 15+ bilingual offline topic catalog & semantic coherence guard for EVE 4.2.2 Content Studio."""

from __future__ import annotations

import re
import unicodedata


def normalize_topic_text(text: str) -> str:
    raw = str(text or "").strip().lower().replace("đ", "d")
    decomposed = unicodedata.normalize("NFD", raw)
    stripped = "".join(ch for ch in decomposed if unicodedata.category(ch) != "Mn")
    return re.sub(r"[^a-z0-9\s]+", " ", stripped).strip()


# Tuple format per item: (vi, en, kind, icon, pos, semanticType)
OFFLINE_TOPICS: list[dict] = [
    {
        "id": "animals",
        "vi": "Động vật",
        "en": "Animals",
        "icon": "cat",
        "color": "emerald",
        "description": "Từ vựng và mẫu câu về các loài động vật gần gũi với bé.",
        "aliases": ["dong vat", "con vat", "thu cung", "the gioi dong vat", "animal", "animals", "pet", "pets", "zoo", "so thu"],
        "items": [
            ("Con chó", "Dog", "noun", "dog", "noun", "animal"),
            ("Con mèo", "Cat", "noun", "cat", "noun", "animal"),
            ("Con voi", "Elephant", "noun", "sparkles", "noun", "animal"),
            ("Con hổ", "Tiger", "noun", "sparkles", "noun", "animal"),
            ("Con sư tử", "Lion", "noun", "sun", "noun", "animal"),
            ("Con cá", "Fish", "noun", "droplet", "noun", "animal"),
            ("Con chim", "Bird", "noun", "sparkles", "noun", "animal"),
            ("Con thỏ", "Rabbit", "noun", "heart", "noun", "animal"),
            ("Con bò", "Cow", "noun", "leaf", "noun", "animal"),
            ("Con gà", "Chicken", "noun", "sun", "noun", "animal"),
            ("Con vịt", "Duck", "noun", "droplet", "noun", "animal"),
            ("Con lợn", "Pig", "noun", "heart", "noun", "animal"),
            ("Con khỉ", "Monkey", "noun", "leaf", "noun", "animal"),
            ("Hươu cao cổ", "Giraffe", "noun", "leaf", "noun", "animal"),
            ("Con ngựa", "Horse", "noun", "sparkles", "noun", "animal"),
            ("Con cừu", "Sheep", "noun", "leaf", "noun", "animal"),
            ("Con gấu", "Bear", "noun", "heart", "noun", "animal"),
            ("Con ếch", "Frog", "noun", "droplet", "noun", "animal"),
            ("Con rùa", "Turtle", "noun", "leaf", "noun", "animal"),
            ("Con bướm", "Butterfly", "noun", "sparkles", "noun", "animal"),
        ],
        "sentencePatterns": [
            ("Con thích con mèo", "I like the cat", ["Con", "thích", "con mèo"], ["I", "like", "the", "cat"], "preference"),
            ("Con thấy con chó", "I see a dog", ["Con", "thấy", "con chó"], ["I", "see", "a", "dog"], "comment"),
            ("Con muốn xem con voi", "I want to see the elephant", ["Con", "muốn", "xem", "con voi"], ["I", "want", "to", "see", "the", "elephant"], "request"),
            ("Con cá đang bơi", "The fish is swimming", ["Con cá", "đang", "bơi"], ["The", "fish", "is", "swimming"], "comment"),
        ],
    },
    {
        "id": "fruits",
        "vi": "Trái cây",
        "en": "Fruits",
        "icon": "apple",
        "color": "amber",
        "description": "Các loại trái cây quen thuộc giúp bé gọi tên và chọn món ăn.",
        "aliases": ["trai cay", "hoa qua", "qua", "fruit", "fruits"],
        "items": [
            ("Quả táo", "Apple", "noun", "apple", "noun", "food"),
            ("Quả chuối", "Banana", "noun", "apple", "noun", "food"),
            ("Quả cam", "Orange", "noun", "sun", "noun", "food"),
            ("Quả nho", "Grapes", "noun", "apple", "noun", "food"),
            ("Dưa hấu", "Watermelon", "noun", "apple", "noun", "food"),
            ("Quả xoài", "Mango", "noun", "sun", "noun", "food"),
            ("Dâu tây", "Strawberry", "noun", "heart", "noun", "food"),
            ("Quả dứa", "Pineapple", "noun", "sun", "noun", "food"),
            ("Quả lê", "Pear", "noun", "leaf", "noun", "food"),
            ("Quả ổi", "Guava", "noun", "leaf", "noun", "food"),
            ("Quả đào", "Peach", "noun", "heart", "noun", "food"),
            ("Quả đu đủ", "Papaya", "noun", "sun", "noun", "food"),
            ("Quả bơ", "Avocado", "noun", "leaf", "noun", "food"),
            ("Quả chanh", "Lemon", "noun", "sun", "noun", "food"),
            ("Quả dừa", "Coconut", "noun", "leaf", "noun", "food"),
            ("Thanh long", "Dragon fruit", "noun", "sparkles", "noun", "food"),
        ],
        "sentencePatterns": [
            ("Con muốn ăn táo", "I want to eat an apple", ["Con", "muốn", "ăn", "táo"], ["I", "want", "to", "eat", "an", "apple"], "request"),
            ("Quả chuối màu vàng", "The banana is yellow", ["Quả chuối", "màu", "vàng"], ["The", "banana", "is", "yellow"], "comment"),
            ("Cho con quả cam", "Give me an orange", ["Cho", "con", "quả cam"], ["Give", "me", "an", "orange"], "request"),
            ("Dưa hấu rất ngọt", "Watermelon is sweet", ["Dưa hấu", "rất", "ngọt"], ["Watermelon", "is", "sweet"], "comment"),
        ],
    },
    {
        "id": "vegetables",
        "vi": "Rau củ",
        "en": "Vegetables",
        "icon": "leaf",
        "color": "emerald",
        "description": "Từ vựng về rau củ quen thuộc trong bữa ăn gia đình.",
        "aliases": ["rau cu", "rau", "cu qua", "vegetable", "vegetables", "veggies"],
        "items": [
            ("Cà rốt", "Carrot", "noun", "leaf", "noun", "food"),
            ("Khoai tây", "Potato", "noun", "leaf", "noun", "food"),
            ("Cà chua", "Tomato", "noun", "apple", "noun", "food"),
            ("Bông cải xanh", "Broccoli", "noun", "leaf", "noun", "food"),
            ("Bắp cải", "Cabbage", "noun", "leaf", "noun", "food"),
            ("Dưa chuột", "Cucumber", "noun", "leaf", "noun", "food"),
            ("Bí đỏ", "Pumpkin", "noun", "sun", "noun", "food"),
            ("Củ hành", "Onion", "noun", "leaf", "noun", "food"),
            ("Bắp ngô", "Corn", "noun", "sun", "noun", "food"),
            ("Rau xà lách", "Lettuce", "noun", "leaf", "noun", "food"),
            ("Đậu xanh", "Green beans", "noun", "leaf", "noun", "food"),
            ("Củ cải trắng", "Radish", "noun", "leaf", "noun", "food"),
            ("Cây nấm", "Mushroom", "noun", "leaf", "noun", "food"),
            ("Rau muống", "Water spinach", "noun", "leaf", "noun", "food"),
        ],
        "sentencePatterns": [
            ("Con ăn cà rốt", "I eat carrots", ["Con", "ăn", "cà rốt"], ["I", "eat", "carrots"], "comment"),
            ("Con muốn ăn ngô", "I want to eat corn", ["Con", "muốn", "ăn", "ngô"], ["I", "want", "to", "eat", "corn"], "request"),
            ("Bông cải màu xanh", "Broccoli is green", ["Bông cải", "màu", "xanh"], ["Broccoli", "is", "green"], "comment"),
        ],
    },
    {
        "id": "drinks",
        "vi": "Đồ uống",
        "en": "Drinks",
        "icon": "droplet",
        "color": "sky",
        "description": "Các thức uống hằng ngày để bé bày tỏ nhu cầu khi khát.",
        "aliases": ["do uong", "thuc uong", "nuoc uong", "drink", "drinks", "beverage", "beverages"],
        "items": [
            ("Nước lọc", "Water", "noun", "droplet", "noun", "drink"),
            ("Sữa tươi", "Milk", "noun", "droplet", "noun", "drink"),
            ("Nước cam", "Orange juice", "noun", "sun", "noun", "drink"),
            ("Nước dừa", "Coconut water", "noun", "droplet", "noun", "drink"),
            ("Nước táo", "Apple juice", "noun", "apple", "noun", "drink"),
            ("Sữa chua uống", "Yogurt drink", "noun", "droplet", "noun", "drink"),
            ("Trà ấm", "Warm tea", "noun", "droplet", "noun", "drink"),
            ("Sinh tố dâu", "Strawberry smoothie", "noun", "heart", "noun", "drink"),
            ("Nước chanh", "Lemonade", "noun", "sun", "noun", "drink"),
            ("Sữa đậu nành", "Soy milk", "noun", "droplet", "noun", "drink"),
            ("Ca cao ấm", "Warm cocoa", "noun", "heart", "noun", "drink"),
            ("Nước ép dứa", "Pineapple juice", "noun", "sun", "noun", "drink"),
        ],
        "sentencePatterns": [
            ("Con muốn uống sữa", "I want to drink milk", ["Con", "muốn", "uống", "sữa"], ["I", "want", "to", "drink", "milk"], "request"),
            ("Cho con nước lọc", "Give me water please", ["Cho", "con", "nước lọc"], ["Give", "me", "water", "please"], "request"),
            ("Con thích nước cam", "I like orange juice", ["Con", "thích", "nước cam"], ["I", "like", "orange", "juice"], "preference"),
        ],
    },
    {
        "id": "family",
        "vi": "Gia đình",
        "en": "Family",
        "icon": "heart",
        "color": "rose",
        "description": "Các thành viên trong gia đình gần gũi với bé mỗi ngày.",
        "aliases": ["gia dinh", "nguoi than", "nha minh", "family", "parents", "relatives"],
        "items": [
            ("Mẹ", "Mom", "noun", "heart", "noun", "person"),
            ("Bố", "Dad", "noun", "person", "noun", "person"),
            ("Ông nội", "Grandpa", "noun", "person", "noun", "person"),
            ("Bà nội", "Grandma", "noun", "heart", "noun", "person"),
            ("Ông ngoại", "Grandfather", "noun", "person", "noun", "person"),
            ("Bà ngoại", "Grandmother", "noun", "heart", "noun", "person"),
            ("Anh trai", "Older brother", "noun", "person", "noun", "person"),
            ("Chị gái", "Older sister", "noun", "person", "noun", "person"),
            ("Em trai", "Younger brother", "noun", "person", "noun", "person"),
            ("Em gái", "Younger sister", "noun", "person", "noun", "person"),
            ("Cô", "Aunt", "noun", "person", "noun", "person"),
            ("Chú", "Uncle", "noun", "person", "noun", "person"),
            ("Bác", "Older uncle", "noun", "person", "noun", "person"),
            ("Cả nhà", "Whole family", "noun", "home", "noun", "person"),
        ],
        "sentencePatterns": [
            ("Con yêu mẹ nhiều", "I love mom", ["Con", "yêu", "mẹ", "nhiều"], ["I", "love", "mom"], "feeling"),
            ("Bố chơi với con", "Dad plays with me", ["Bố", "chơi", "với", "con"], ["Dad", "plays", "with", "me"], "request"),
            ("Con chào ông bà", "Hello grandma and grandpa", ["Con", "chào", "ông bà"], ["Hello", "grandma", "grandpa"], "social"),
        ],
    },
    {
        "id": "vehicles",
        "vi": "Phương tiện giao thông",
        "en": "Vehicles",
        "icon": "bus",
        "color": "sky",
        "description": "Các loại xe cộ và phương tiện đi lại bé thường gặp.",
        "aliases": ["phuong tien", "phuong tien giao thong", "xe co", "giao thong", "vehicle", "vehicles", "transport", "transportation", "cars"],
        "items": [
            ("Ô tô", "Car", "noun", "bus", "noun", "object"),
            ("Xe máy", "Motorbike", "noun", "bus", "noun", "object"),
            ("Xe đạp", "Bicycle", "noun", "bus", "noun", "object"),
            ("Xe buýt", "Bus", "noun", "bus", "noun", "object"),
            ("Tàu hỏa", "Train", "noun", "bus", "noun", "object"),
            ("Máy bay", "Airplane", "noun", "sparkles", "noun", "object"),
            ("Tàu thủy", "Ship", "noun", "droplet", "noun", "object"),
            ("Xe cứu hỏa", "Fire truck", "noun", "bus", "noun", "object"),
            ("Xe cứu thương", "Ambulance", "noun", "bus", "noun", "object"),
            ("Xe cảnh sát", "Police car", "noun", "bus", "noun", "object"),
            ("Xe tải", "Truck", "noun", "bus", "noun", "object"),
            ("Thuyền buồm", "Sailboat", "noun", "droplet", "noun", "object"),
            ("Tàu điện", "Subway train", "noun", "bus", "noun", "object"),
            ("Trực thăng", "Helicopter", "noun", "sparkles", "noun", "object"),
        ],
        "sentencePatterns": [
            ("Con thích xe buýt", "I like the bus", ["Con", "thích", "xe buýt"], ["I", "like", "the", "bus"], "preference"),
            ("Con đi học bằng ô tô", "I go by car", ["Con", "đi", "ô tô"], ["I", "go", "by", "car"], "comment"),
            ("Máy bay đang bay", "The airplane is flying", ["Máy bay", "đang", "bay"], ["The", "airplane", "is", "flying"], "comment"),
        ],
    },
    {
        "id": "professions",
        "vi": "Nghề nghiệp",
        "en": "Professions",
        "icon": "person",
        "color": "indigo",
        "description": "Các nghề nghiệp quen thuộc trong cộng đồng xung quanh bé.",
        "aliases": ["nghe nghiep", "cong viec", "profession", "professions", "jobs", "occupations"],
        "items": [
            ("Bác sĩ", "Doctor", "noun", "heart", "noun", "person"),
            ("Cô giáo", "Teacher", "noun", "book", "noun", "person"),
            ("Lính cứu hỏa", "Firefighter", "noun", "sparkles", "noun", "person"),
            ("Chú cảnh sát", "Police officer", "noun", "person", "noun", "person"),
            ("Đầu bếp", "Chef", "noun", "apple", "noun", "person"),
            ("Nông dân", "Farmer", "noun", "leaf", "noun", "person"),
            ("Phi công", "Pilot", "noun", "sparkles", "noun", "person"),
            ("Kỹ sư", "Engineer", "noun", "person", "noun", "person"),
            ("Họa sĩ", "Painter", "noun", "sparkles", "noun", "person"),
            ("Ca sĩ", "Singer", "noun", "music", "noun", "person"),
            ("Nha sĩ", "Dentist", "noun", "heart", "noun", "person"),
            ("Tài xế", "Driver", "noun", "bus", "noun", "person"),
        ],
        "sentencePatterns": [
            ("Bác sĩ khám bệnh", "The doctor helps people", ["Bác sĩ", "khám", "bệnh"], ["The", "doctor", "helps"], "comment"),
            ("Cô giáo dạy con", "The teacher teaches me", ["Cô giáo", "dạy", "con"], ["The", "teacher", "teaches", "me"], "comment"),
            ("Con chào cô giáo", "Hello teacher", ["Con", "chào", "cô giáo"], ["Hello", "teacher"], "social"),
        ],
    },
    {
        "id": "school",
        "vi": "Trường học",
        "en": "School",
        "icon": "book",
        "color": "indigo",
        "description": "Đồ dùng học tập và hoạt động quen thuộc tại trường lớp.",
        "aliases": ["truong hoc", "lop hoc", "di hoc", "do dung hoc tap", "school", "classroom", "study"],
        "items": [
            ("Lớp học", "Classroom", "noun", "school", "noun", "place"),
            ("Cặp sách", "Backpack", "noun", "book", "noun", "object"),
            ("Quyển vở", "Notebook", "noun", "book", "noun", "object"),
            ("Bút chì", "Pencil", "noun", "book", "noun", "object"),
            ("Cục tẩy", "Eraser", "noun", "book", "noun", "object"),
            ("Thước kẻ", "Ruler", "noun", "book", "noun", "object"),
            ("Bảng đen", "Blackboard", "noun", "school", "noun", "object"),
            ("Bàn học", "Desk", "noun", "school", "noun", "object"),
            ("Ghế ngồi", "Chair", "noun", "school", "noun", "object"),
            ("Sách truyện", "Storybook", "noun", "book", "noun", "object"),
            ("Sân trường", "Playground", "noun", "sun", "noun", "place"),
            ("Hộp bút", "Pencil case", "noun", "book", "noun", "object"),
            ("Bút màu", "Crayons", "noun", "sparkles", "noun", "object"),
            ("Bạn cùng lớp", "Classmate", "noun", "person", "noun", "person"),
        ],
        "sentencePatterns": [
            ("Con mang cặp sách", "I carry my backpack", ["Con", "mang", "cặp sách"], ["I", "carry", "my", "backpack"], "comment"),
            ("Con muốn vẽ bút màu", "I want to draw with crayons", ["Con", "muốn", "vẽ", "bút màu"], ["I", "want", "crayons"], "request"),
            ("Con đọc sách truyện", "I read a storybook", ["Con", "đọc", "sách truyện"], ["I", "read", "a", "storybook"], "comment"),
        ],
    },
    {
        "id": "household",
        "vi": "Đồ dùng gia đình",
        "en": "Household items",
        "icon": "home",
        "color": "teal",
        "description": "Các vật dụng quen thuộc trong ngôi nhà của bé.",
        "aliases": ["do dung gia dinh", "do vat trong nha", "do dung", "nha cua", "household", "home items", "furniture"],
        "items": [
            ("Cái bàn", "Table", "noun", "home", "noun", "object"),
            ("Cái ghế", "Chair", "noun", "home", "noun", "object"),
            ("Cái giường", "Bed", "noun", "moon", "noun", "object"),
            ("Cái gối", "Pillow", "noun", "moon", "noun", "object"),
            ("Cái chăn", "Blanket", "noun", "moon", "noun", "object"),
            ("Cái bát", "Bowl", "noun", "apple", "noun", "object"),
            ("Cái thìa", "Spoon", "noun", "apple", "noun", "object"),
            ("Cái cốc", "Cup", "noun", "droplet", "noun", "object"),
            ("Đèn học", "Lamp", "noun", "sun", "noun", "object"),
            ("Quạt máy", "Fan", "noun", "home", "noun", "object"),
            ("Tủ lạnh", "Fridge", "noun", "home", "noun", "object"),
            ("Tivi", "Television", "noun", "home", "noun", "object"),
            ("Bàn chải", "Toothbrush", "noun", "droplet", "noun", "object"),
            ("Khăn mặt", "Towel", "noun", "droplet", "noun", "object"),
        ],
        "sentencePatterns": [
            ("Cho con cái thìa", "Give me the spoon", ["Cho", "con", "cái thìa"], ["Give", "me", "the", "spoon"], "request"),
            ("Con lấy cái cốc", "I get the cup", ["Con", "lấy", "cái cốc"], ["I", "get", "the", "cup"], "comment"),
            ("Mẹ bật quạt máy", "Mom turn on the fan", ["Mẹ", "bật", "quạt máy"], ["Turn", "on", "the", "fan"], "request"),
        ],
    },
    {
        "id": "emotions",
        "vi": "Cảm xúc",
        "en": "Emotions",
        "icon": "laugh",
        "color": "rose",
        "description": "Giúp bé nhận biết và gọi tên cảm xúc của chính mình.",
        "aliases": ["cam xuc", "tinh cam", "tam trang", "emotion", "emotions", "feeling", "feelings"],
        "items": [
            ("Vui vẻ", "Happy", "feeling", "laugh", "adjective", "feeling"),
            ("Buồn bã", "Sad", "feeling", "heart", "adjective", "feeling"),
            ("Tức giận", "Angry", "feeling", "sparkles", "adjective", "feeling"),
            ("Lo lắng", "Worried", "feeling", "heart", "adjective", "feeling"),
            ("Sợ hãi", "Scared", "feeling", "heart", "adjective", "feeling"),
            ("Ngạc nhiên", "Surprised", "feeling", "sparkles", "adjective", "feeling"),
            ("Bình tĩnh", "Calm", "feeling", "leaf", "adjective", "feeling"),
            ("Tự hào", "Proud", "feeling", "star", "adjective", "feeling"),
            ("Xấu hổ", "Shy", "feeling", "heart", "adjective", "feeling"),
            ("Hào hứng", "Excited", "feeling", "star", "adjective", "feeling"),
            ("Mệt mỏi", "Tired", "feeling", "moon", "adjective", "feeling"),
            ("Thoải mái", "Comfortable", "feeling", "leaf", "adjective", "feeling"),
        ],
        "sentencePatterns": [
            ("Con thấy vui vẻ", "I feel happy", ["Con", "thấy", "vui vẻ"], ["I", "feel", "happy"], "feeling"),
            ("Con đang hơi buồn", "I feel a little sad", ["Con", "đang", "buồn"], ["I", "feel", "sad"], "feeling"),
            ("Con cần bình tĩnh", "I need to be calm", ["Con", "cần", "bình tĩnh"], ["I", "need", "calm"], "need"),
        ],
    },
    {
        "id": "body",
        "vi": "Bộ phận cơ thể",
        "en": "Body parts",
        "icon": "person",
        "color": "amber",
        "description": "Gọi tên các bộ phận cơ thể để bé mô tả sức khỏe và chăm sóc bản thân.",
        "aliases": ["bo phan co the", "co the", "body", "body parts", "health"],
        "items": [
            ("Cái đầu", "Head", "noun", "person", "noun", "body"),
            ("Đôi mắt", "Eyes", "noun", "person", "noun", "body"),
            ("Cái mũi", "Nose", "noun", "person", "noun", "body"),
            ("Cái miệng", "Mouth", "noun", "person", "noun", "body"),
            ("Đôi tai", "Ears", "noun", "person", "noun", "body"),
            ("Bàn tay", "Hand", "noun", "person", "noun", "body"),
            ("Bàn chân", "Foot", "noun", "person", "noun", "body"),
            ("Cánh tay", "Arm", "noun", "person", "noun", "body"),
            ("Cái bụng", "Tummy", "noun", "person", "noun", "body"),
            ("Cái lưng", "Back", "noun", "person", "noun", "body"),
            ("Mái tóc", "Hair", "noun", "person", "noun", "body"),
            ("Hàm răng", "Teeth", "noun", "person", "noun", "body"),
            ("Đôi vai", "Shoulders", "noun", "person", "noun", "body"),
            ("Đầu gối", "Knee", "noun", "person", "noun", "body"),
        ],
        "sentencePatterns": [
            ("Con đau cái bụng", "My tummy hurts", ["Con", "đau", "cái bụng"], ["My", "tummy", "hurts"], "need"),
            ("Con rửa bàn tay", "I wash my hands", ["Con", "rửa", "bàn tay"], ["I", "wash", "my", "hands"], "comment"),
            ("Con chải hàm răng", "I brush my teeth", ["Con", "chải", "răng"], ["I", "brush", "my", "teeth"], "comment"),
        ],
    },
    {
        "id": "daily_activities",
        "vi": "Hoạt động hằng ngày",
        "en": "Daily activities",
        "icon": "sun",
        "color": "teal",
        "description": "Các hành động sinh hoạt quen thuộc theo nhịp ngày của bé.",
        "aliases": ["hoat dong hang ngay", "sinh hoat", "thoi quen", "daily", "daily activities", "routine", "routines"],
        "items": [
            ("Thức dậy", "Wake up", "verb", "sun", "verb", "activity"),
            ("Đánh răng", "Brush teeth", "verb", "droplet", "verb", "activity"),
            ("Rửa mặt", "Wash face", "verb", "droplet", "verb", "activity"),
            ("Ăn sáng", "Eat breakfast", "verb", "apple", "verb", "activity"),
            ("Đi học", "Go to school", "verb", "school", "verb", "activity"),
            ("Học bài", "Study", "verb", "book", "verb", "activity"),
            ("Chơi đồ chơi", "Play with toys", "verb", "game", "verb", "activity"),
            ("Đọc sách", "Read a book", "verb", "book", "verb", "activity"),
            ("Vẽ tranh", "Draw a picture", "verb", "sparkles", "verb", "activity"),
            ("Tắm rửa", "Take a bath", "verb", "droplet", "verb", "activity"),
            ("Ăn tối", "Eat dinner", "verb", "apple", "verb", "activity"),
            ("Uống sữa", "Drink milk", "verb", "droplet", "verb", "activity"),
            ("Đi ngủ", "Go to sleep", "verb", "moon", "verb", "activity"),
            ("Dọn đồ chơi", "Clean up toys", "verb", "home", "verb", "activity"),
        ],
        "sentencePatterns": [
            ("Con đi đánh răng", "I brush my teeth", ["Con", "đi", "đánh răng"], ["I", "brush", "teeth"], "comment"),
            ("Con muốn vẽ tranh", "I want to draw", ["Con", "muốn", "vẽ tranh"], ["I", "want", "to", "draw"], "request"),
            ("Đến giờ đi ngủ", "Time to sleep", ["Đến", "giờ", "đi ngủ"], ["Time", "to", "sleep"], "comment"),
        ],
    },
    {
        "id": "colors",
        "vi": "Màu sắc",
        "en": "Colors",
        "icon": "sparkles",
        "color": "amber",
        "description": "Nhận biết các màu sắc cơ bản xung quanh bé.",
        "aliases": ["mau sac", "mau", "color", "colors", "colour", "colours"],
        "items": [
            ("Màu đỏ", "Red", "noun", "sparkles", "adjective", "quality"),
            ("Màu xanh dương", "Blue", "noun", "droplet", "adjective", "quality"),
            ("Màu xanh lá", "Green", "noun", "leaf", "adjective", "quality"),
            ("Màu vàng", "Yellow", "noun", "sun", "adjective", "quality"),
            ("Màu cam", "Orange", "noun", "sun", "adjective", "quality"),
            ("Màu tím", "Purple", "noun", "sparkles", "adjective", "quality"),
            ("Màu hồng", "Pink", "noun", "heart", "adjective", "quality"),
            ("Màu nâu", "Brown", "noun", "leaf", "adjective", "quality"),
            ("Màu đen", "Black", "noun", "moon", "adjective", "quality"),
            ("Màu trắng", "White", "noun", "star", "adjective", "quality"),
            ("Màu xám", "Gray", "noun", "sparkles", "adjective", "quality"),
            ("Màu cầu vồng", "Rainbow", "noun", "sparkles", "adjective", "quality"),
        ],
        "sentencePatterns": [
            ("Con thích màu xanh", "I like blue", ["Con", "thích", "màu xanh"], ["I", "like", "blue"], "preference"),
            ("Con chọn màu đỏ", "I choose red", ["Con", "chọn", "màu đỏ"], ["I", "choose", "red"], "request"),
            ("Quả bóng màu vàng", "The ball is yellow", ["Quả bóng", "màu", "vàng"], ["The", "ball", "is", "yellow"], "comment"),
        ],
    },
    {
        "id": "weather",
        "vi": "Thời tiết",
        "en": "Weather",
        "icon": "sun",
        "color": "sky",
        "description": "Mô tả thời tiết ngoài trời mỗi ngày.",
        "aliases": ["thoi tiet", "nang mua", "troi", "weather", "sky"],
        "items": [
            ("Trời nắng", "Sunny", "noun", "sun", "adjective", "quality"),
            ("Trời mưa", "Rainy", "noun", "droplet", "adjective", "quality"),
            ("Có gió", "Windy", "noun", "leaf", "adjective", "quality"),
            ("Có mây", "Cloudy", "noun", "sparkles", "adjective", "quality"),
            ("Cầu vồng", "Rainbow", "noun", "sparkles", "noun", "object"),
            ("Sấm chớp", "Thunderstorm", "noun", "sparkles", "noun", "object"),
            ("Trời lạnh", "Cold", "feeling", "droplet", "adjective", "quality"),
            ("Trời ấm", "Warm", "feeling", "sun", "adjective", "quality"),
            ("Sương mù", "Foggy", "noun", "sparkles", "adjective", "quality"),
            ("Gió mát", "Cool breeze", "noun", "leaf", "adjective", "quality"),
        ],
        "sentencePatterns": [
            ("Hôm nay trời nắng", "Today is sunny", ["Hôm nay", "trời", "nắng"], ["Today", "is", "sunny"], "comment"),
            ("Ngoài trời có mưa", "It is raining outside", ["Ngoài trời", "có", "mưa"], ["It", "is", "raining"], "comment"),
            ("Con thấy cầu vồng", "I see a rainbow", ["Con", "thấy", "cầu vồng"], ["I", "see", "a", "rainbow"], "comment"),
        ],
    },
    {
        "id": "clothing",
        "vi": "Quần áo",
        "en": "Clothing",
        "icon": "sparkles",
        "color": "rose",
        "description": "Trang phục quen thuộc giúp bé tự chọn đồ mặc hằng ngày.",
        "aliases": ["quan ao", "trang phuc", "do mac", "ao quan", "clothing", "clothes", "wear"],
        "items": [
            ("Áo phông", "T-shirt", "noun", "sparkles", "noun", "object"),
            ("Quần dài", "Pants", "noun", "sparkles", "noun", "object"),
            ("Quần ngắn", "Shorts", "noun", "sparkles", "noun", "object"),
            ("Áo khoác", "Jacket", "noun", "sparkles", "noun", "object"),
            ("Cái váy", "Dress", "noun", "heart", "noun", "object"),
            ("Đôi giày", "Shoes", "noun", "sparkles", "noun", "object"),
            ("Đôi dép", "Sandals", "noun", "sparkles", "noun", "object"),
            ("Đôi tất", "Socks", "noun", "sparkles", "noun", "object"),
            ("Cái mũ", "Hat", "noun", "sun", "noun", "object"),
            ("Khăn quàng", "Scarf", "noun", "heart", "noun", "object"),
            ("Áo mưa", "Raincoat", "noun", "droplet", "noun", "object"),
            ("Kính mát", "Sunglasses", "noun", "sun", "noun", "object"),
        ],
        "sentencePatterns": [
            ("Con mặc áo khoác", "I wear a jacket", ["Con", "mặc", "áo khoác"], ["I", "wear", "a", "jacket"], "comment"),
            ("Con mang đôi giày", "I put on my shoes", ["Con", "mang", "đôi giày"], ["I", "put", "on", "shoes"], "comment"),
            ("Cho con cái mũ", "Give me the hat", ["Cho", "con", "cái mũ"], ["Give", "me", "the", "hat"], "request"),
        ],
    },
]

# Legacy generic template labels that must NEVER leak into concrete topic packs (EVE 4.2.2 Milestone H guard)
BANNED_GENERIC_TEMPLATE_VI = {"nhìn xem", "cầm lấy", "mở ra", "cất đi", "chỉ tay"}
BANNED_GENERIC_TEMPLATE_EN = {"look", "hold", "open", "put away", "point"}


def match_offline_topic(topic_prompt: str) -> dict | None:
    """Match a user prompt to one of the 15+ curated offline topics (diacritic-insensitive, VI/EN)."""
    norm = normalize_topic_text(topic_prompt)
    if not norm:
        return None
    words = set(norm.split())
    best: tuple[int, dict] | None = None
    for topic in OFFLINE_TOPICS:
        candidates = [normalize_topic_text(topic["vi"]), normalize_topic_text(topic["en"]), *topic["aliases"]]
        score = 0
        for alias in candidates:
            if not alias:
                continue
            if norm == alias:
                score = max(score, 100)
            elif f" {alias} " in f" {norm} ":
                score = max(score, 80 + len(alias))
            elif len(norm) >= 3 and norm in alias:
                score = max(score, 60)
            else:
                alias_words = set(alias.split())
                overlap = len(words & alias_words)
                if overlap > 0 and overlap == len(alias_words):
                    score = max(score, 70)
        if score >= 60 and (best is None or score > best[0]):
            best = (score, topic)
    return best[1] if best else None


def suggest_closest_topics(topic_prompt: str, limit: int = 4) -> list[dict]:
    """Return suggested supported offline topics when a prompt is not yet in the offline catalog."""
    norm = normalize_topic_text(topic_prompt)
    words = set(norm.split())
    scored: list[tuple[int, dict]] = []
    for topic in OFFLINE_TOPICS:
        haystack = " ".join([normalize_topic_text(topic["vi"]), normalize_topic_text(topic["en"]), *topic["aliases"]])
        overlap = sum(1 for w in words if len(w) >= 2 and w in haystack)
        scored.append((overlap, topic))
    scored.sort(key=lambda pair: (-pair[0], pair[1]["vi"]))
    return [{"id": t["id"], "vi": t["vi"], "en": t["en"]} for _, t in scored[:limit]]


def list_supported_topics() -> list[dict]:
    return [{"id": t["id"], "vi": t["vi"], "en": t["en"], "itemCount": len(t["items"])} for t in OFFLINE_TOPICS]
