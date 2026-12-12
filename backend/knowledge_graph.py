"""Lightweight SQLite Knowledge Graph & Explainable Adaptive Learning Path (EVE 4.1)."""

from __future__ import annotations

import json
from collections import defaultdict, deque
from datetime import date, datetime, timedelta, timezone

NODE_TYPES = ("topic", "card", "concept", "lesson", "scenario", "skill")
EDGE_RELATIONS = ("PART_OF", "RELATED_TO", "PREREQUISITE", "TEACHES", "PRACTICES", "ASSESSES")
LEARNING_STATES = (
    "insufficient_data",
    "not_started",
    "introducing",
    "practicing",
    "completed",
    "needs_review",
    "parent_confirmed",
)

STATE_LABELS_VI = {
    "insufficient_data": "Chưa đủ dữ liệu",
    "not_started": "Chưa bắt đầu",
    "introducing": "Đang làm quen",
    "practicing": "Đang luyện tập",
    "completed": "Đã vững",
    "needs_review": "Cần ôn lại",
    "parent_confirmed": "Phụ huynh xác nhận đã vững",
}

STATE_LABELS_EN = {
    "insufficient_data": "Not enough data yet",
    "not_started": "Not started",
    "introducing": "Getting started",
    "practicing": "Practicing",
    "completed": "Comfortable",
    "needs_review": "Needs gentle review",
    "parent_confirmed": "Parent confirmed",
}

# Foundational prerequisite chain across core communication domains
CORE_TOPIC_PREREQS = (
    ("topic:need", "topic:food", "Bé cần làm quen cách bày tỏ nhu cầu cơ bản trước khi chọn món ăn, đồ uống."),
    ("topic:need", "topic:feeling", "Biết nói 'Có / Không / Giúp con' giúp bé dễ chia sẻ cảm xúc hơn."),
    ("topic:food", "topic:activity", "Mở rộng từ nhu cầu ăn uống hằng ngày sang lựa chọn hoạt động vui chơi."),
    ("topic:feeling", "topic:people", "Nhận biết cảm xúc giúp bé giao tiếp tự tin hơn với người thân và cô giáo."),
)

CORE_SKILLS = (
    ("skill:single_card", "Chọn thẻ đơn bày tỏ nhu cầu", "Single-card requesting", "need", 1),
    ("skill:two_word_combo", "Ghép câu ngắn 2–3 thẻ", "Building 2–3 card phrases", "food", 2),
    ("skill:emotion_naming", "Gọi tên cảm xúc cơ bản", "Naming basic feelings", "feeling", 2),
    ("skill:turn_taking", "Luân phiên trong tình huống giao tiếp", "Turn-taking in scenarios", "activity", 3),
    ("skill:social_greeting", "Chào hỏi và giao tiếp với người quen", "Greeting familiar people", "people", 3),
)

CORE_SKILL_PREREQS = (
    ("skill:single_card", "skill:two_word_combo", "Chọn vững từng thẻ đơn trước khi ghép thành câu ngắn."),
    ("skill:single_card", "skill:emotion_naming", "Làm quen bấm thẻ cơ bản rồi mở rộng sang gọi tên cảm xúc."),
    ("skill:two_word_combo", "skill:turn_taking", "Ghép được ý ngắn giúp bé phản hồi tự nhiên hơn trong tình huống."),
    ("skill:emotion_naming", "skill:social_greeting", "Hiểu cảm xúc hỗ trợ giao tiếp lễ phép với gia đình và thầy cô."),
)


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def initialize(connection) -> None:
    connection.executescript(
        """
        CREATE TABLE IF NOT EXISTS kg_nodes (
            id TEXT PRIMARY KEY,
            node_type TEXT NOT NULL CHECK(node_type IN ('topic', 'card', 'concept', 'lesson', 'scenario', 'skill')),
            label_vi TEXT NOT NULL,
            label_en TEXT NOT NULL DEFAULT '',
            topic_id TEXT,
            difficulty INTEGER NOT NULL DEFAULT 1,
            metadata_json TEXT NOT NULL DEFAULT '{}',
            updated_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS kg_nodes_type ON kg_nodes(node_type, topic_id);

        CREATE TABLE IF NOT EXISTS kg_edges (
            source_id TEXT NOT NULL REFERENCES kg_nodes(id) ON DELETE CASCADE,
            target_id TEXT NOT NULL REFERENCES kg_nodes(id) ON DELETE CASCADE,
            relation TEXT NOT NULL CHECK(relation IN ('PART_OF', 'RELATED_TO', 'PREREQUISITE', 'TEACHES', 'PRACTICES', 'ASSESSES')),
            weight REAL NOT NULL DEFAULT 1.0,
            reason TEXT NOT NULL DEFAULT '',
            PRIMARY KEY (source_id, target_id, relation)
        );
        CREATE INDEX IF NOT EXISTS kg_edges_target ON kg_edges(target_id, relation);

        CREATE TABLE IF NOT EXISTS kg_learner_state (
            node_id TEXT PRIMARY KEY REFERENCES kg_nodes(id) ON DELETE CASCADE,
            state TEXT NOT NULL CHECK(state IN (
                'insufficient_data', 'not_started', 'introducing', 'practicing',
                'completed', 'needs_review', 'parent_confirmed'
            )),
            mastery_score REAL NOT NULL DEFAULT 0.0,
            exposures INTEGER NOT NULL DEFAULT 0,
            successes INTEGER NOT NULL DEFAULT 0,
            last_practiced TEXT,
            parent_note TEXT NOT NULL DEFAULT '',
            updated_at TEXT NOT NULL
        );

        -- EVE 4.2 Additive Linguistic Knowledge Graph (separated from Learning KG prerequisites)
        CREATE TABLE IF NOT EXISTS kg_ling_nodes (
            id TEXT PRIMARY KEY,
            node_type TEXT NOT NULL CHECK(node_type IN (
                'card', 'concept', 'word_sense', 'intent', 'context', 'semantic_role', 'topic'
            )),
            locale TEXT NOT NULL DEFAULT 'both' CHECK(locale IN ('vi', 'en', 'both')),
            label_vi TEXT NOT NULL DEFAULT '',
            label_en TEXT NOT NULL DEFAULT '',
            pos TEXT NOT NULL DEFAULT 'noun',
            semantic_type TEXT NOT NULL DEFAULT 'general',
            semantic_roles_json TEXT NOT NULL DEFAULT '[]',
            word_senses_json TEXT NOT NULL DEFAULT '[]',
            contexts_json TEXT NOT NULL DEFAULT '[]',
            source TEXT NOT NULL DEFAULT 'builtin',
            approved INTEGER NOT NULL DEFAULT 1,
            metadata_json TEXT NOT NULL DEFAULT '{}',
            updated_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS kg_ling_nodes_type ON kg_ling_nodes(node_type, semantic_type, approved);

        CREATE TABLE IF NOT EXISTS kg_ling_edges (
            source_id TEXT NOT NULL,
            target_id TEXT NOT NULL,
            relation TEXT NOT NULL CHECK(relation IN (
                'BELONGS_TO', 'RELATED_TO', 'CAN_PERFORM', 'CAN_BE_OBJECT_OF',
                'HAS_WORD_SENSE', 'EXPRESSES', 'TYPICALLY_FOLLOWS', 'USED_IN_CONTEXT',
                'SUPPORTS_INTENT', 'HAS_SEMANTIC_ROLE', 'SUITABLE_FOR_LEARNING_CONTEXT'
            )),
            locale TEXT NOT NULL DEFAULT 'both' CHECK(locale IN ('vi', 'en', 'both')),
            weight REAL NOT NULL DEFAULT 1.0,
            context TEXT NOT NULL DEFAULT '',
            source TEXT NOT NULL DEFAULT 'builtin',
            approved INTEGER NOT NULL DEFAULT 1,
            metadata_json TEXT NOT NULL DEFAULT '{}',
            PRIMARY KEY (source_id, target_id, relation, locale)
        );
        CREATE INDEX IF NOT EXISTS kg_ling_edges_source ON kg_ling_edges(source_id, relation, locale, approved);
        CREATE INDEX IF NOT EXISTS kg_ling_edges_target ON kg_ling_edges(target_id, relation, locale, approved);

        CREATE TABLE IF NOT EXISTS kg_approved_patterns (
            id TEXT PRIMARY KEY,
            locale TEXT NOT NULL CHECK(locale IN ('vi', 'en')),
            card_ids_json TEXT NOT NULL DEFAULT '[]',
            text_vi TEXT NOT NULL DEFAULT '',
            text_en TEXT NOT NULL DEFAULT '',
            intent TEXT NOT NULL DEFAULT 'request',
            context TEXT NOT NULL DEFAULT 'general',
            topic_id TEXT NOT NULL DEFAULT '',
            source TEXT NOT NULL DEFAULT 'builtin',
            approved INTEGER NOT NULL DEFAULT 1,
            updated_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS kg_approved_patterns_locale ON kg_approved_patterns(locale, approved, intent);
        """
    )
    seed_linguistic_kg(connection)


def would_create_cycle(connection, source_id: str, target_id: str, relation: str = "PREREQUISITE") -> bool:
    if relation != "PREREQUISITE":
        return False
    if source_id == target_id:
        return True
    adj: dict[str, list[str]] = defaultdict(list)
    for row in connection.execute("SELECT source_id, target_id FROM kg_edges WHERE relation = 'PREREQUISITE'"):
        adj[row["source_id"]].append(row["target_id"])
    # Adding source -> target creates a cycle iff source is reachable from target.
    seen = {target_id}
    queue = deque([target_id])
    while queue:
        cur = queue.popleft()
        if cur == source_id:
            return True
        for nxt in adj.get(cur, ()):
            if nxt not in seen:
                seen.add(nxt)
                queue.append(nxt)
    return False


def add_edge_safe(connection, source_id: str, target_id: str, relation: str, reason: str = "", weight: float = 1.0) -> bool:
    if relation not in EDGE_RELATIONS:
        raise ValueError("Loại quan hệ tri thức không hợp lệ.")
    if source_id == target_id:
        return False
    if would_create_cycle(connection, source_id, target_id, relation):
        raise ValueError("Phát hiện vòng lặp điều kiện tiên quyết trong đồ thị học tập.")
    connection.execute(
        """
        INSERT INTO kg_edges (source_id, target_id, relation, weight, reason)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(source_id, target_id, relation) DO UPDATE SET weight = excluded.weight, reason = excluded.reason
        """,
        (source_id, target_id, relation, weight, reason),
    )
    return True


def sync_graph(connection, topics: list[dict], cards: list[dict], scenarios: list[dict] | None = None) -> None:
    """Keep the lightweight Knowledge Graph aligned with profile topics, cards, skills and scenarios."""
    now = _now()
    for idx, topic in enumerate(topics):
        if topic.get("status", "active") != "active":
            continue
        node_id = f"topic:{topic['id']}"
        difficulty = 1 if topic["id"] == "need" else 2 if topic["id"] in ("food", "feeling") else 3
        connection.execute(
            """
            INSERT INTO kg_nodes (id, node_type, label_vi, label_en, topic_id, difficulty, metadata_json, updated_at)
            VALUES (?, 'topic', ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET label_vi = excluded.label_vi, label_en = excluded.label_en, updated_at = excluded.updated_at
            """,
            (node_id, topic["vi"], topic.get("en", ""), topic["id"], difficulty, json.dumps({"sortOrder": idx}), now),
        )

    for skill_id, vi, en, topic_id, diff in CORE_SKILLS:
        connection.execute(
            """
            INSERT INTO kg_nodes (id, node_type, label_vi, label_en, topic_id, difficulty, metadata_json, updated_at)
            VALUES (?, 'skill', ?, ?, ?, ?, '{}', ?)
            ON CONFLICT(id) DO UPDATE SET label_vi = excluded.label_vi, label_en = excluded.label_en, updated_at = excluded.updated_at
            """,
            (skill_id, vi, en, topic_id, diff, now),
        )

    active_topic_ids = {f"topic:{t['id']}" for t in topics if t.get("status", "active") == "active"}
    for card in cards:
        if card.get("hidden"):
            continue
        cid = f"card:{card['id']}"
        tid = card.get("category", "need")
        diff = 1 if tid == "need" else 2 if tid in ("food", "feeling") else 3
        connection.execute(
            """
            INSERT INTO kg_nodes (id, node_type, label_vi, label_en, topic_id, difficulty, metadata_json, updated_at)
            VALUES (?, 'card', ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET label_vi = excluded.label_vi, label_en = excluded.label_en, topic_id = excluded.topic_id, updated_at = excluded.updated_at
            """,
            (cid, card["vi"], card.get("en", ""), tid, diff, json.dumps({"kind": card.get("kind", "noun")}), now),
        )
        topic_node = f"topic:{tid}"
        if topic_node in active_topic_ids:
            connection.execute(
                """
                INSERT OR IGNORE INTO kg_edges (source_id, target_id, relation, weight, reason)
                VALUES (?, ?, 'PART_OF', 1.0, 'Thẻ thuộc chủ đề này')
                """,
                (cid, topic_node),
            )

    for src, dst, reason in CORE_TOPIC_PREREQS:
        if src in active_topic_ids and dst in active_topic_ids:
            if not would_create_cycle(connection, src, dst, "PREREQUISITE"):
                connection.execute(
                    "INSERT OR IGNORE INTO kg_edges (source_id, target_id, relation, weight, reason) VALUES (?, ?, 'PREREQUISITE', 1.0, ?)",
                    (src, dst, reason),
                )

    for src, dst, reason in CORE_SKILL_PREREQS:
        if not would_create_cycle(connection, src, dst, "PREREQUISITE"):
            connection.execute(
                "INSERT OR IGNORE INTO kg_edges (source_id, target_id, relation, weight, reason) VALUES (?, ?, 'PREREQUISITE', 1.0, ?)",
                (src, dst, reason),
            )

    for story in (scenarios or []):
        if not story.get("published"):
            continue
        sid = f"scenario:{story['id']}"
        tid = story.get("topicId", "activity")
        connection.execute(
            """
            INSERT INTO kg_nodes (id, node_type, label_vi, label_en, topic_id, difficulty, metadata_json, updated_at)
            VALUES (?, 'scenario', ?, ?, ?, ?, '{}', ?)
            ON CONFLICT(id) DO UPDATE SET label_vi = excluded.label_vi, label_en = excluded.label_en, updated_at = excluded.updated_at
            """,
            (sid, story["vi"], story.get("en", ""), tid, int(story.get("difficulty") or 2), now),
        )
        topic_node = f"topic:{tid}"
        if topic_node in active_topic_ids:
            connection.execute(
                "INSERT OR IGNORE INTO kg_edges (source_id, target_id, relation, weight, reason) VALUES (?, ?, 'PRACTICES', 1.0, 'Tình huống giúp luyện chủ đề này')",
                (sid, topic_node),
            )


def _compute_card_evidence(connection, day: date, locale: str) -> dict[str, dict]:
    since_30 = (day - timedelta(days=29)).isoformat()
    evidence: dict[str, dict] = defaultdict(lambda: {
        "aac": 0, "practice_ok": 0, "practice_try": 0,
        "remembered": 0, "again": 0, "due": False, "last_day": None,
    })

    for row in connection.execute(
        """
        SELECT kind, outcome, local_day, card_ids FROM device_events
        WHERE profile_id = 1 AND local_day BETWEEN ? AND ?
        """,
        (since_30, day.isoformat()),
    ):
        for card_id in json.loads(row["card_ids"] or "[]"):
            item = evidence[card_id]
            if row["kind"] == "aac":
                item["aac"] += 1
            elif row["kind"] == "practice":
                if row["outcome"] == "matched":
                    item["practice_ok"] += 1
                else:
                    item["practice_try"] += 1
            if not item["last_day"] or row["local_day"] > item["last_day"]:
                item["last_day"] = row["local_day"]

    for row in connection.execute(
        """
        SELECT card_id, rating, due_day, local_day FROM device_card_reviews
        WHERE profile_id = 1 AND locale = ?
        ORDER BY local_day ASC
        """,
        (locale,),
    ):
        item = evidence[row["card_id"]]
        if row["rating"] == "remembered":
            item["remembered"] += 1
            item["due"] = row["due_day"] <= day.isoformat()
        else:
            item["again"] += 1
            item["due"] = True
        if not item["last_day"] or row["local_day"] > item["last_day"]:
            item["last_day"] = row["local_day"]

    return evidence


def _classify_state(exposures: int, successes: int, agains: int, due: bool, parent_confirmed: bool) -> tuple[str, float]:
    if parent_confirmed:
        return "parent_confirmed", 1.0
    if exposures == 0 and agains == 0:
        return "not_started", 0.0
    score = round(min(1.0, (successes + 0.35 * max(0, exposures - successes)) / max(1, exposures + agains)), 2)
    if due or (agains >= 1 and agains >= successes):
        return "needs_review", min(score, 0.55)
    if successes >= 3 and score >= 0.75:
        return "completed", score
    if exposures >= 2:
        return "practicing", score
    return "introducing", max(score, 0.2)


def generate_learning_path(
    connection,
    topics: list[dict],
    cards: list[dict],
    locale: str,
    day: date,
    history_enabled: bool,
    scenarios: list[dict] | None = None,
) -> dict:
    """Build an explainable, profile-specific adaptive learning path using the SQLite KG."""
    sync_graph(connection, topics, cards, scenarios)
    parent_states = {
        row["node_id"]: dict(row)
        for row in connection.execute("SELECT * FROM kg_learner_state")
    }
    evidence = _compute_card_evidence(connection, day, locale) if history_enabled else {}

    visible_cards = [c for c in cards if not c.get("hidden") and (c.get(locale) or c.get("vi"))]
    cards_by_topic: dict[str, list[dict]] = defaultdict(list)
    for c in visible_cards:
        cards_by_topic[c.get("category", "need")].append(c)

    topic_summaries = []
    review_targets = []
    introduce_targets = []
    total_exposures = 0

    for topic in topics:
        if topic.get("status", "active") != "active" or topic.get("hidden"):
            continue
        tcards = cards_by_topic.get(topic["id"], [])
        t_exp = 0
        t_suc = 0
        t_again = 0
        t_due = 0
        t_completed = 0
        for card in tcards:
            ev = evidence.get(card["id"])
            p_override = parent_states.get(f"card:{card['id']}", {}).get("state") == "parent_confirmed"
            exp = (ev["aac"] + ev["practice_ok"] + ev["practice_try"] + ev["remembered"] + ev["again"]) if ev else 0
            suc = (ev["practice_ok"] + ev["remembered"] + min(ev["aac"], 2)) if ev else 0
            ag = ev["again"] if ev else 0
            due = bool(ev and ev["due"])
            c_state, c_score = _classify_state(exp, suc, ag, due, p_override)
            t_exp += exp
            t_suc += suc
            t_again += ag
            if due or c_state == "needs_review":
                t_due += 1
                review_targets.append((ag + (1 if due else 0), card, topic))
            elif c_state in ("not_started", "introducing"):
                introduce_targets.append((topic["sortOrder"], card, topic))
            if c_state in ("completed", "parent_confirmed"):
                t_completed += 1

        total_exposures += t_exp
        t_node_id = f"topic:{topic['id']}"
        t_override = parent_states.get(t_node_id, {})
        t_override_state = t_override.get("state")
        override_source = "algorithm"

        if t_override_state == "parent_confirmed":
            t_state, t_score = "parent_confirmed", 1.0
            override_source = "parent"
        elif t_override_state == "needs_review":
            t_state, t_score = "needs_review", min(0.35, round(t_completed / max(1, len(tcards)), 2))
            override_source = "parent"
            if tcards:
                t_due = max(t_due, min(3, len(tcards)))
                existing_review_ids = {c["id"] for _, c, _ in review_targets}
                for card in tcards[:3]:
                    if card["id"] not in existing_review_ids:
                        review_targets.append((5, card, topic))
                        existing_review_ids.add(card["id"])
        elif t_override_state == "practicing":
            t_state, t_score = "practicing", max(0.5, round(t_completed / max(1, len(tcards)), 2))
            override_source = "parent"
        elif not history_enabled:
            t_state, t_score = "insufficient_data", 0.0
        elif len(tcards) > 0 and t_completed >= max(2, int(len(tcards) * 0.6)):
            t_state, t_score = "completed", round(t_completed / len(tcards), 2)
        else:
            t_state, t_score = _classify_state(t_exp, t_suc, t_again, t_due > 0, False)

        topic_summaries.append({
            "nodeId": t_node_id,
            "topicId": topic["id"],
            "vi": topic["vi"],
            "en": topic.get("en", ""),
            "color": topic.get("color", "sky"),
            "cardCount": len(tcards),
            "completedCards": t_completed,
            "dueCards": t_due,
            "exposures": t_exp,
            "state": t_state,
            "stateLabelVi": STATE_LABELS_VI[t_state],
            "stateLabelEn": STATE_LABELS_EN[t_state],
            "masteryScore": t_score,
            "overrideSource": override_source,
            "parentNote": t_override.get("parent_note", "") if override_source == "parent" else "",
        })

    # Determine prerequisite readiness per topic
    prereq_map: dict[str, list[str]] = defaultdict(list)
    for row in connection.execute("SELECT source_id, target_id FROM kg_edges WHERE relation = 'PREREQUISITE'"):
        prereq_map[row["target_id"]].append(row["source_id"])
    state_by_node = {t["nodeId"]: t["state"] for t in topic_summaries}

    recommendations = []
    # 1. Gentle review first when the profile actually has cards needing review
    review_targets.sort(key=lambda item: (-item[0], item[1]["id"]))
    if review_targets:
        picked = review_targets[:3]
        labels_vi = ", ".join(c["vi"] for _, c, _ in picked)
        labels_en = ", ".join(c.get("en") or c["vi"] for _, c, _ in picked)
        recommendations.append({
            "id": "step_review",
            "priority": 1,
            "kind": "review",
            "topicId": picked[0][2]["id"],
            "cardIds": [c["id"] for _, c, _ in picked],
            "titleVi": f"Ôn nhẹ {len(picked)} thẻ bé hay nhầm",
            "titleEn": f"Gentle review of {len(picked)} cards",
            "reasonVi": f"Gần đây bé đã chọn “Ôn lại” hoặc đến lịch nhắc cho các thẻ: {labels_vi}. Ôn ngắn 2–3 phút giúp bé nhớ tự nhiên.",
            "reasonEn": f"These cards are due for a friendly reminder: {labels_en}. A 2–3 minute recap helps them stick.",
            "estimatedMin": 3,
        })

    # 2. Next topic unlocked by Knowledge Graph prerequisites
    focus_topic = None
    all_topics_mastered = bool(topic_summaries) and all(
        s["state"] in ("completed", "parent_confirmed") for s in topic_summaries
    )
    for summary in topic_summaries:
        if summary["state"] in ("completed", "parent_confirmed"):
            continue
        prereqs = prereq_map.get(summary["nodeId"], [])
        prereqs_ok = all(
            state_by_node.get(p) in ("practicing", "completed", "parent_confirmed")
            for p in prereqs
            if p in state_by_node
        )
        if prereqs_ok or not prereqs:
            focus_topic = summary
            break
    if focus_topic is None and topic_summaries:
        focus_topic = topic_summaries[-1]

    if focus_topic:
        topic_cards = cards_by_topic.get(focus_topic["topicId"], [])
        fresh = [c for c in topic_cards if not evidence.get(c["id"]) or evidence[c["id"]]["remembered"] == 0][:3]
        chosen = fresh or topic_cards[:3]
        if all_topics_mastered:
            title_vi = "Nâng cao: Ghép câu dài & kể chuyện tự nhiên"
            title_en = "Next level: Longer sentences & storytelling"
            reason_vi = (
                "Bé đã vững toàn bộ các chủ đề hiện tại. EVE chuyển sang ưu tiên ghép câu dài "
                "nhiều vế và giao tiếp linh hoạt theo ngữ cảnh."
            )
            reason_en = "All current topics are mastered. EVE shifts focus to multi-clause sentences and flexible context communication."
        else:
            title_vi = f"Bài học ngắn: {focus_topic['vi']}"
            title_en = f"Short lesson: {focus_topic['en'] or focus_topic['vi']}"
            if total_exposures == 0 and focus_topic["overrideSource"] != "parent":
                reason_vi = (
                    f"Hồ sơ mới bắt đầu nên EVE gợi ý làm quen chủ đề cốt lõi “{focus_topic['vi']}” trước "
                    "để bé dễ bày tỏ nhu cầu hằng ngày."
                )
                reason_en = f"Starting with the core topic “{focus_topic['en'] or focus_topic['vi']}” helps build everyday communication first."
            else:
                mastered_count = sum(1 for t in topic_summaries if t["state"] in ("completed", "parent_confirmed"))
                reason_vi = (
                    f"Bé đã nắm vững {mastered_count}/{len(topic_summaries)} chủ đề ({total_exposures} lượt luyện gần đây). "
                    f"Chủ đề “{focus_topic['vi']}” là bước phù hợp tiếp theo."
                )
                reason_en = f"With {mastered_count}/{len(topic_summaries)} mastered topics ({total_exposures} recent moments), “{focus_topic['en'] or focus_topic['vi']}” is the best next step."
        recommendations.append({
            "id": f"step_focus_{'advanced' if all_topics_mastered else focus_topic['topicId']}",
            "priority": 2 if review_targets else 1,
            "kind": "lesson",
            "topicId": focus_topic["topicId"],
            "cardIds": [c["id"] for c in chosen],
            "titleVi": title_vi,
            "titleEn": title_en,
            "reasonVi": reason_vi,
            "reasonEn": reason_en,
            "estimatedMin": 4,
        })

    # 3. Practice communication in context (scenario)
    if focus_topic:
        recommendations.append({
            "id": f"step_scenario_{focus_topic['topicId']}",
            "priority": len(recommendations) + 1,
            "kind": "scenario",
            "topicId": focus_topic["topicId"],
            "cardIds": [c["id"] for c in cards_by_topic.get(focus_topic["topicId"], [])[:2]],
            "titleVi": f"Thực hành tình huống: {focus_topic['vi']}",
            "titleEn": f"Scenario practice: {focus_topic['en'] or focus_topic['vi']}",
            "reasonVi": f"Sau khi làm quen thẻ của chủ đề “{focus_topic['vi']}”, luyện ghép lời trong tình huống sinh hoạt giúp bé áp dụng ngoài đời thực.",
            "reasonEn": f"Using “{focus_topic['en'] or focus_topic['vi']}” in a short everyday story helps transfer it to real life.",
            "estimatedMin": 3,
        })

    node_count = connection.execute("SELECT COUNT(*) FROM kg_nodes").fetchone()[0]
    edge_count = connection.execute("SELECT COUNT(*) FROM kg_edges").fetchone()[0]
    return {
        "locale": locale,
        "day": day.isoformat(),
        "historyEnabled": history_enabled,
        "evidenceSummary": {
            "totalExposures": total_exposures,
            "reviewDueCount": len(review_targets),
            "topicsCompleted": sum(1 for t in topic_summaries if t["state"] in ("completed", "parent_confirmed")),
            "totalTopics": len(topic_summaries),
            "graphNodes": node_count,
            "graphEdges": edge_count,
        },
        "topics": topic_summaries,
        "recommendations": recommendations,
    }


def _ensure_snapshot_table(connection) -> None:
    connection.execute(
        """
        CREATE TABLE IF NOT EXISTS kg_path_snapshots (
            locale TEXT PRIMARY KEY,
            snapshot_json TEXT NOT NULL,
            updated_at TEXT NOT NULL
        )
        """
    )


def _snapshot_from_path(path: dict) -> dict:
    return {
        "topics": {
            t["topicId"]: {"state": t["state"], "vi": t["vi"], "en": t["en"], "source": t["overrideSource"]}
            for t in path["topics"]
        },
        "recommendations": [
            {"id": r["id"], "kind": r["kind"], "topicId": r["topicId"], "titleVi": r["titleVi"], "titleEn": r["titleEn"]}
            for r in path["recommendations"]
        ],
    }


def ensure_baseline_snapshot(connection, path: dict) -> None:
    """Seed an initial path snapshot once so subsequent parent overrides compute accurate diffs."""
    _ensure_snapshot_table(connection)
    locale = path.get("locale", "vi")
    existing = connection.execute(
        "SELECT 1 FROM kg_path_snapshots WHERE locale = ?",
        (locale,),
    ).fetchone()
    if not existing:
        connection.execute(
            "INSERT OR IGNORE INTO kg_path_snapshots (locale, snapshot_json, updated_at) VALUES (?, ?, ?)",
            (locale, json.dumps(_snapshot_from_path(path)), _now()),
        )


def recalculate_learning_path(
    connection,
    topics: list[dict],
    cards: list[dict],
    locale: str,
    day: date,
    history_enabled: bool,
    scenarios: list[dict] | None = None,
) -> dict:
    """Recompute adaptive learning path and return an honest diff against the previous applied path."""
    _ensure_snapshot_table(connection)
    prev_row = connection.execute(
        "SELECT snapshot_json FROM kg_path_snapshots WHERE locale = ?",
        (locale,),
    ).fetchone()
    prev_snapshot = json.loads(prev_row["snapshot_json"]) if prev_row else None

    path = generate_learning_path(connection, topics, cards, locale, day, history_enabled, scenarios)
    new_snapshot = _snapshot_from_path(path)

    added: list[dict] = []
    moved_to_review: list[dict] = []
    deprioritized: list[dict] = []
    kept: list[dict] = []

    if prev_snapshot:
        prev_topics = prev_snapshot.get("topics", {})
        for t in path["topics"]:
            tid = t["topicId"]
            old_state = prev_topics.get(tid, {}).get("state")
            new_state = t["state"]
            if old_state != new_state:
                if new_state in ("parent_confirmed", "completed"):
                    deprioritized.append({
                        "topicId": tid,
                        "labelVi": t["vi"],
                        "labelEn": t["en"] or t["vi"],
                        "reasonVi": f"Đã đánh dấu vững “{t['vi']}” → giảm ưu tiên lặp lại và mở khóa bước tiếp theo.",
                        "reasonEn": f"Marked “{t['en'] or t['vi']}” as mastered → lowered priority and unlocked next step.",
                    })
                elif new_state == "needs_review":
                    moved_to_review.append({
                        "topicId": tid,
                        "labelVi": t["vi"],
                        "labelEn": t["en"] or t["vi"],
                        "reasonVi": f"Đưa “{t['vi']}” lên đầu hàng đợi ôn nhẹ.",
                        "reasonEn": f"Moved “{t['en'] or t['vi']}” to the top of gentle review.",
                    })

        prev_rec_ids = {r["id"] for r in prev_snapshot.get("recommendations", [])}
        for rec in path["recommendations"]:
            if rec["id"] not in prev_rec_ids:
                added.append({
                    "id": rec["id"],
                    "topicId": rec["topicId"],
                    "labelVi": rec["titleVi"],
                    "labelEn": rec["titleEn"],
                    "reasonVi": rec["reasonVi"],
                    "reasonEn": rec["reasonEn"],
                })
            else:
                kept.append({
                    "id": rec["id"],
                    "topicId": rec["topicId"],
                    "labelVi": rec["titleVi"],
                    "labelEn": rec["titleEn"],
                })
    else:
        for rec in path["recommendations"]:
            kept.append({
                "id": rec["id"],
                "topicId": rec["topicId"],
                "labelVi": rec["titleVi"],
                "labelEn": rec["titleEn"],
            })

    has_changes = bool(added or moved_to_review or deprioritized)
    has_any_override = any(t["overrideSource"] == "parent" for t in path["topics"])
    has_evidence = path["evidenceSummary"]["totalExposures"] > 0 or has_any_override

    if not history_enabled and not has_any_override:
        recalc_status = "insufficient_data"
        summary_vi = "Chưa đủ dữ liệu luyện tập để cá nhân hóa sâu"
        summary_en = "Not enough practice data to personalize deeply yet"
        reason_vi = (
            "Đang tắt lưu lịch sử luyện tập và chưa có xác nhận mức độ nắm vững từ phụ huynh. "
            "EVE giữ nguyên lộ trình nền tảng an toàn để bé bắt đầu."
        )
        reason_en = "Practice history is off and no parent mastery updates exist yet. EVE keeps the foundational path."
    elif has_changes:
        recalc_status = "changed"
        parts_vi = []
        if added:
            parts_vi.append(f"+{len(added)} gợi ý ưu tiên mới")
        if moved_to_review:
            parts_vi.append(f"{len(moved_to_review)} mục đưa vào ôn nhẹ")
        if deprioritized:
            parts_vi.append(f"{len(deprioritized)} chủ đề đã vững được chuyển sang bước cao hơn")
        summary_vi = "Lộ trình đã cập nhật theo mức độ mới của bé (" + ", ".join(parts_vi) + ")."
        summary_en = "Learning path updated based on latest mastery and practice evidence."
        reason_vi = "Bài học hôm nay và thứ tự ưu tiên đã được đồng bộ theo trạng thái mới nhất."
        reason_en = "Today's lessons and priorities are now synced with the latest mastery states."
    elif not has_evidence:
        recalc_status = "insufficient_data"
        summary_vi = "Chưa có thêm dữ liệu mới — giữ lộ trình nền tảng"
        summary_en = "No new practice data yet — keeping foundational path"
        reason_vi = (
            "Bé chưa có lượt luyện mới và phụ huynh chưa thay đổi trạng thái chủ đề nào. "
            "Khi bé luyện thêm hoặc bạn xác nhận chủ đề đã vững, lộ trình sẽ tự điều chỉnh ngay."
        )
        reason_en = "No new practice sessions or parent mastery changes yet. Practice more or confirm a mastered topic to adapt the path."
    else:
        recalc_status = "unchanged"
        summary_vi = "Lộ trình hiện tại đã phù hợp, chưa cần thay đổi"
        summary_en = "Current learning path is already optimal"
        reason_vi = (
            f"Đã kiểm tra {path['evidenceSummary']['totalExposures']} lượt luyện gần đây và trạng thái "
            f"{path['evidenceSummary']['topicsCompleted']}/{path['evidenceSummary']['totalTopics']} chủ đề vững. "
            "Thứ tự ưu tiên hiện tại vẫn là bước phù hợp nhất cho bé."
        )
        reason_en = "Reviewed recent practice and confirmed topics; current priorities remain the best fit."

    now = _now()
    connection.execute(
        """
        INSERT INTO kg_path_snapshots (locale, snapshot_json, updated_at)
        VALUES (?, ?, ?)
        ON CONFLICT(locale) DO UPDATE SET snapshot_json = excluded.snapshot_json, updated_at = excluded.updated_at
        """,
        (locale, json.dumps(new_snapshot, ensure_ascii=False), now),
    )

    path["recalculation"] = {
        "status": recalc_status,
        "summaryVi": summary_vi,
        "summaryEn": summary_en,
        "reasonVi": reason_vi,
        "reasonEn": reason_en,
        "added": added,
        "movedToReview": moved_to_review,
        "deprioritized": deprioritized,
        "kept": kept,
        "updatedAt": now,
    }
    return path


def parent_update_node_state(connection, node_id: str, state: str, note: str = "") -> dict:
    if state not in LEARNING_STATES:
        raise ValueError("Trạng thái học không hợp lệ.")
    exists = connection.execute("SELECT 1 FROM kg_nodes WHERE id = ?", (node_id,)).fetchone()
    if not exists:
        raise LookupError("Không tìm thấy mục kiến thức trong lộ trình.")
    now = _now()
    score = 1.0 if state in ("completed", "parent_confirmed") else 0.5 if state == "practicing" else 0.25 if state == "needs_review" else 0.0
    connection.execute(
        """
        INSERT INTO kg_learner_state (node_id, state, mastery_score, parent_note, updated_at)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(node_id) DO UPDATE SET state = excluded.state, mastery_score = excluded.mastery_score,
            parent_note = excluded.parent_note, updated_at = excluded.updated_at
        """,
        (node_id, state, score, note.strip()[:200], now),
    )
    return {"nodeId": node_id, "state": state, "stateLabelVi": STATE_LABELS_VI[state]}


# =============================================================================
# EVE 4.2 — Additive Linguistic Knowledge Graph (19.10)
# Strictly separated from Learning KG PREREQUISITE edges while sharing card/topic IDs.
# =============================================================================

LING_RELATIONS = (
    "BELONGS_TO",
    "RELATED_TO",
    "CAN_PERFORM",
    "CAN_BE_OBJECT_OF",
    "HAS_WORD_SENSE",
    "EXPRESSES",
    "TYPICALLY_FOLLOWS",
    "USED_IN_CONTEXT",
    "SUPPORTS_INTENT",
    "HAS_SEMANTIC_ROLE",
    "SUITABLE_FOR_LEARNING_CONTEXT",
)

# Deterministic linguistic metadata for the 50 legacy cards in content.json
LEGACY_CARD_LINGUISTICS: dict[str, dict] = {
    "I": {"pos": "pronoun", "semanticType": "person", "roles": ["agent", "experiencer"], "contexts": ["general"]},
    "want": {"pos": "verb", "semanticType": "desire_action", "roles": ["predicate"], "contexts": ["general"]},
    "help": {"pos": "verb", "semanticType": "help_action", "roles": ["predicate", "request"], "contexts": ["general", "safety"]},
    "more": {"pos": "quantity", "semanticType": "quantity", "roles": ["modifier"], "contexts": ["food", "play"]},
    "stop": {"pos": "verb", "semanticType": "boundary_action", "roles": ["predicate", "boundary"], "contexts": ["general", "safety"]},
    "yes": {"pos": "social", "semanticType": "affirmation", "roles": ["response"], "contexts": ["general"]},
    "no": {"pos": "negation", "semanticType": "negation", "roles": ["negator", "boundary"], "contexts": ["general", "safety"]},
    "please": {"pos": "social", "semanticType": "politeness", "roles": ["modifier"], "contexts": ["general"]},
    "thanks": {"pos": "social", "semanticType": "gratitude", "roles": ["response"], "contexts": ["general"]},
    "rest": {"pos": "verb", "semanticType": "comfort_action", "roles": ["predicate"], "contexts": ["home", "school"]},
    "drink": {"pos": "verb", "semanticType": "consume_liquid", "roles": ["predicate"], "contexts": ["food", "home"]},
    "milk": {"pos": "noun", "semanticType": "drinkable", "roles": ["object"], "contexts": ["food", "home"]},
    "water": {"pos": "noun", "semanticType": "drinkable", "roles": ["object"], "contexts": ["food", "home", "school"]},
    "eat": {"pos": "verb", "semanticType": "consume_solid", "roles": ["predicate"], "contexts": ["food", "home"]},
    "apple": {"pos": "noun", "semanticType": "edible", "roles": ["object"], "contexts": ["food", "home"]},
    "cookie": {"pos": "noun", "semanticType": "edible", "roles": ["object"], "contexts": ["food", "home"]},
    "rice": {"pos": "noun", "semanticType": "edible", "roles": ["object"], "contexts": ["food", "home"]},
    "banana": {"pos": "noun", "semanticType": "edible", "roles": ["object"], "contexts": ["food", "home"]},
    "bread": {"pos": "noun", "semanticType": "edible", "roles": ["object"], "contexts": ["food", "home"]},
    "soup": {"pos": "noun", "semanticType": "edible_liquid", "roles": ["object"], "contexts": ["food", "home"]},
    "happy": {"pos": "feeling", "semanticType": "positive_feeling", "roles": ["state"], "contexts": ["feeling"]},
    "love": {"pos": "feeling", "semanticType": "positive_feeling", "roles": ["state", "emotion_verb"], "contexts": ["feeling", "people"]},
    "sad": {"pos": "feeling", "semanticType": "negative_feeling", "roles": ["state"], "contexts": ["feeling"]},
    "scared": {"pos": "feeling", "semanticType": "safety_feeling", "roles": ["state"], "contexts": ["feeling", "safety"]},
    "angry": {"pos": "feeling", "semanticType": "negative_feeling", "roles": ["state"], "contexts": ["feeling"]},
    "tired": {"pos": "feeling", "semanticType": "body_state", "roles": ["state"], "contexts": ["feeling", "home"]},
    "hurt": {"pos": "feeling", "semanticType": "pain_state", "roles": ["state", "health"], "contexts": ["feeling", "safety"]},
    "calm": {"pos": "feeling", "semanticType": "positive_feeling", "roles": ["state"], "contexts": ["feeling"]},
    "surprised": {"pos": "feeling", "semanticType": "neutral_feeling", "roles": ["state"], "contexts": ["feeling"]},
    "uncomfortable": {"pos": "feeling", "semanticType": "body_state", "roles": ["state"], "contexts": ["feeling", "safety"]},
    "play": {"pos": "verb", "semanticType": "play_action", "roles": ["predicate"], "contexts": ["activity", "home", "school"]},
    "sleep": {"pos": "verb", "semanticType": "comfort_action", "roles": ["predicate"], "contexts": ["activity", "home"]},
    "read": {"pos": "verb", "semanticType": "learning_action", "roles": ["predicate"], "contexts": ["activity", "home", "school"]},
    "draw": {"pos": "verb", "semanticType": "creative_action", "roles": ["predicate"], "contexts": ["activity", "home", "school"]},
    "walk": {"pos": "verb", "semanticType": "motion_action", "roles": ["predicate"], "contexts": ["activity", "outside"]},
    "listen": {"pos": "verb", "semanticType": "perception_action", "roles": ["predicate"], "contexts": ["activity", "school"]},
    "wash": {"pos": "verb", "semanticType": "hygiene_action", "roles": ["predicate"], "contexts": ["activity", "home", "bathroom"]},
    "sit": {"pos": "verb", "semanticType": "posture_action", "roles": ["predicate"], "contexts": ["activity", "school"]},
    "stand": {"pos": "verb", "semanticType": "posture_action", "roles": ["predicate"], "contexts": ["activity", "school"]},
    "open": {"pos": "verb", "semanticType": "object_action", "roles": ["predicate"], "contexts": ["activity", "home"]},
    "mom": {"pos": "noun", "semanticType": "person", "roles": ["agent", "companion", "recipient"], "contexts": ["people", "home"]},
    "dad": {"pos": "noun", "semanticType": "person", "roles": ["agent", "companion", "recipient"], "contexts": ["people", "home"]},
    "grandma": {"pos": "noun", "semanticType": "person", "roles": ["agent", "companion", "recipient"], "contexts": ["people", "home"]},
    "grandpa": {"pos": "noun", "semanticType": "person", "roles": ["agent", "companion", "recipient"], "contexts": ["people", "home"]},
    "friend": {"pos": "noun", "semanticType": "person", "roles": ["agent", "companion"], "contexts": ["people", "school", "play"]},
    "teacher": {"pos": "noun", "semanticType": "person", "roles": ["agent", "companion", "recipient"], "contexts": ["people", "school"]},
    "home": {"pos": "noun", "semanticType": "place", "roles": ["location"], "contexts": ["people", "home"]},
    "school": {"pos": "noun", "semanticType": "place", "roles": ["location"], "contexts": ["people", "school"]},
    "room": {"pos": "noun", "semanticType": "place", "roles": ["location"], "contexts": ["people", "home"]},
    "bathroom": {"pos": "noun", "semanticType": "place", "roles": ["location"], "contexts": ["people", "home", "school"]},
}

# Seed linguistic edges (source, target, relation, locale, weight, context)
SEED_LING_EDGES: tuple[tuple[str, str, str, str, float, str], ...] = (
    # Verb-Object compatibility (CAN_BE_OBJECT_OF: object -> verb, TYPICALLY_FOLLOWS: verb -> object)
    ("card:water", "card:drink", "CAN_BE_OBJECT_OF", "both", 1.0, "food"),
    ("card:milk", "card:drink", "CAN_BE_OBJECT_OF", "both", 1.0, "food"),
    ("card:soup", "card:drink", "CAN_BE_OBJECT_OF", "both", 0.65, "food"),
    ("card:drink", "card:water", "TYPICALLY_FOLLOWS", "both", 0.95, "food"),
    ("card:drink", "card:milk", "TYPICALLY_FOLLOWS", "both", 0.92, "food"),
    ("card:rice", "card:eat", "CAN_BE_OBJECT_OF", "both", 1.0, "food"),
    ("card:bread", "card:eat", "CAN_BE_OBJECT_OF", "both", 0.95, "food"),
    ("card:apple", "card:eat", "CAN_BE_OBJECT_OF", "both", 0.95, "food"),
    ("card:banana", "card:eat", "CAN_BE_OBJECT_OF", "both", 0.92, "food"),
    ("card:cookie", "card:eat", "CAN_BE_OBJECT_OF", "both", 0.90, "food"),
    ("card:soup", "card:eat", "CAN_BE_OBJECT_OF", "both", 0.85, "food"),
    ("card:eat", "card:rice", "TYPICALLY_FOLLOWS", "both", 0.92, "food"),
    ("card:eat", "card:apple", "TYPICALLY_FOLLOWS", "both", 0.90, "food"),
    ("card:eat", "card:bread", "TYPICALLY_FOLLOWS", "both", 0.88, "food"),
    ("card:eat", "card:cookie", "TYPICALLY_FOLLOWS", "both", 0.85, "food"),
    ("card:eat", "card:banana", "TYPICALLY_FOLLOWS", "both", 0.84, "food"),

    # Subject / desire / need transitions
    ("card:I", "card:want", "TYPICALLY_FOLLOWS", "both", 0.96, "general"),
    ("card:I", "card:core_need", "TYPICALLY_FOLLOWS", "both", 0.85, "general"),
    ("card:I", "card:core_not", "TYPICALLY_FOLLOWS", "both", 0.84, "general"),
    ("card:I", "card:happy", "TYPICALLY_FOLLOWS", "both", 0.72, "feeling"),
    ("card:I", "card:tired", "TYPICALLY_FOLLOWS", "both", 0.70, "feeling"),
    ("card:I", "card:hurt", "TYPICALLY_FOLLOWS", "both", 0.75, "safety"),
    ("card:want", "card:drink", "TYPICALLY_FOLLOWS", "both", 0.94, "food"),
    ("card:want", "card:eat", "TYPICALLY_FOLLOWS", "both", 0.93, "food"),
    ("card:want", "card:play", "TYPICALLY_FOLLOWS", "both", 0.88, "activity"),
    ("card:want", "card:rest", "TYPICALLY_FOLLOWS", "both", 0.86, "home"),
    ("card:want", "card:core_go", "TYPICALLY_FOLLOWS", "both", 0.85, "general"),
    ("card:want", "card:sleep", "TYPICALLY_FOLLOWS", "both", 0.80, "home"),
    ("card:core_not", "card:eat", "TYPICALLY_FOLLOWS", "both", 0.88, "food"),
    ("card:core_not", "card:drink", "TYPICALLY_FOLLOWS", "both", 0.84, "food"),
    ("card:core_not", "card:play", "TYPICALLY_FOLLOWS", "both", 0.82, "activity"),
    ("card:core_not", "card:core_go", "TYPICALLY_FOLLOWS", "both", 0.80, "general"),
    ("card:core_need", "card:help", "TYPICALLY_FOLLOWS", "both", 0.94, "general"),
    ("card:core_need", "card:water", "TYPICALLY_FOLLOWS", "both", 0.86, "food"),
    ("card:core_need", "card:rest", "TYPICALLY_FOLLOWS", "both", 0.84, "home"),

    # Motion & place
    ("card:core_go", "card:bathroom", "TYPICALLY_FOLLOWS", "both", 0.95, "need"),
    ("card:core_go", "card:home", "TYPICALLY_FOLLOWS", "both", 0.90, "people"),
    ("card:core_go", "card:school", "TYPICALLY_FOLLOWS", "both", 0.88, "school"),
    ("card:core_go", "card:core_outside", "TYPICALLY_FOLLOWS", "both", 0.84, "activity"),
    ("card:bathroom", "card:core_go", "CAN_BE_OBJECT_OF", "both", 0.95, "need"),
    ("card:home", "card:core_go", "CAN_BE_OBJECT_OF", "both", 0.90, "people"),
    ("card:school", "card:core_go", "CAN_BE_OBJECT_OF", "both", 0.88, "school"),

    # Play, companions & social
    ("card:play", "card:core_with", "TYPICALLY_FOLLOWS", "both", 0.88, "activity"),
    ("card:play", "card:friend", "TYPICALLY_FOLLOWS", "both", 0.86, "activity"),
    ("card:play", "card:mom", "TYPICALLY_FOLLOWS", "both", 0.82, "home"),
    ("card:play", "card:dad", "TYPICALLY_FOLLOWS", "both", 0.82, "home"),
    ("card:core_with", "card:mom", "TYPICALLY_FOLLOWS", "both", 0.90, "people"),
    ("card:core_with", "card:dad", "TYPICALLY_FOLLOWS", "both", 0.88, "people"),
    ("card:core_with", "card:friend", "TYPICALLY_FOLLOWS", "both", 0.88, "people"),
    ("card:core_with", "card:teacher", "TYPICALLY_FOLLOWS", "both", 0.82, "school"),

    # Health & body parts
    ("card:hurt", "card:core_belly", "TYPICALLY_FOLLOWS", "vi", 0.95, "health"),
    ("card:hurt", "card:core_head", "TYPICALLY_FOLLOWS", "vi", 0.90, "health"),
    ("card:hurt", "card:core_teeth", "TYPICALLY_FOLLOWS", "vi", 0.85, "health"),
    ("card:hurt", "card:help", "TYPICALLY_FOLLOWS", "both", 0.88, "safety"),
    ("card:hurt", "card:mom", "TYPICALLY_FOLLOWS", "both", 0.84, "safety"),

    # Polysemy word senses for "đánh" (core_brush)
    ("card:core_brush", "card:core_teeth", "TYPICALLY_FOLLOWS", "vi", 0.95, "hygiene"),
    ("card:core_brush", "sense:brush_teeth", "HAS_WORD_SENSE", "vi", 1.0, "hygiene"),
    ("card:core_brush", "sense:play_instrument", "HAS_WORD_SENSE", "vi", 0.8, "music"),
    ("card:core_teeth", "card:wash", "RELATED_TO", "both", 0.85, "hygiene"),
    ("card:core_teeth", "card:bathroom", "USED_IN_CONTEXT", "both", 0.85, "hygiene"),

    # Cause / reason connectors
    ("card:core_because", "card:tired", "TYPICALLY_FOLLOWS", "both", 0.88, "feeling"),
    ("card:core_because", "card:core_hungry", "TYPICALLY_FOLLOWS", "both", 0.86, "food"),
    ("card:core_because", "card:core_thirsty", "TYPICALLY_FOLLOWS", "both", 0.86, "food"),
    ("card:core_because", "card:core_loud", "TYPICALLY_FOLLOWS", "both", 0.85, "sensory"),
    ("card:core_because", "card:hurt", "TYPICALLY_FOLLOWS", "both", 0.84, "health"),
    ("card:core_because", "card:scared", "TYPICALLY_FOLLOWS", "both", 0.82, "safety"),
    ("card:core_so", "card:want", "TYPICALLY_FOLLOWS", "both", 0.86, "general"),
    ("card:core_so", "card:rest", "TYPICALLY_FOLLOWS", "both", 0.84, "home"),

    # Feelings -> EXPRESSES / SUPPORTS_INTENT
    ("card:happy", "intent:feeling", "EXPRESSES", "both", 1.0, "feeling"),
    ("card:sad", "intent:feeling", "EXPRESSES", "both", 1.0, "feeling"),
    ("card:angry", "intent:feeling", "EXPRESSES", "both", 1.0, "feeling"),
    ("card:scared", "intent:safety", "SUPPORTS_INTENT", "both", 1.0, "safety"),
    ("card:help", "intent:help", "SUPPORTS_INTENT", "both", 1.0, "safety"),
    ("card:stop", "intent:boundary", "SUPPORTS_INTENT", "both", 1.0, "safety"),
    ("card:no", "intent:refusal", "SUPPORTS_INTENT", "both", 1.0, "general"),

    # People CAN_PERFORM everyday actions
    ("card:mom", "card:help", "CAN_PERFORM", "both", 0.9, "home"),
    ("card:dad", "card:help", "CAN_PERFORM", "both", 0.9, "home"),
    ("card:teacher", "card:help", "CAN_PERFORM", "both", 0.9, "school"),
    ("card:friend", "card:play", "CAN_PERFORM", "both", 0.9, "play"),
)

SEED_APPROVED_PATTERNS: tuple[tuple[str, str, list[str], str, str, str, str], ...] = (
    ("pat_vi_drink_water", "vi", ["I", "want", "drink", "water"], "Con muốn uống nước", "I want to drink water", "request", "food"),
    ("pat_vi_drink_milk", "vi", ["I", "want", "drink", "milk"], "Con muốn uống sữa", "I want to drink milk", "request", "food"),
    ("pat_vi_eat_rice", "vi", ["I", "want", "eat", "rice"], "Con muốn ăn cơm", "I want to eat rice", "request", "food"),
    ("pat_vi_eat_bread", "vi", ["I", "want", "eat", "bread"], "Con muốn ăn bánh mì", "I want to eat bread", "request", "food"),
    ("pat_vi_eat_apple", "vi", ["I", "want", "eat", "apple"], "Con muốn ăn táo", "I want to eat an apple", "request", "food"),
    ("pat_vi_go_bath", "vi", ["I", "want", "core_go", "bathroom"], "Con muốn đi nhà vệ sinh", "I want to go to the bathroom", "request", "need"),
    ("pat_vi_want_rest", "vi", ["I", "want", "rest"], "Con muốn nghỉ", "I want to rest", "comfort", "home"),
    ("pat_vi_need_help", "vi", ["I", "core_need", "help"], "Con cần giúp con", "I need help", "help", "safety"),
    ("pat_vi_play_friend", "vi", ["I", "want", "play", "core_with", "friend"], "Con muốn chơi với bạn", "I want to play with a friend", "request", "activity"),
    ("pat_vi_hurt_belly", "vi", ["I", "hurt", "core_belly"], "Con đau bụng", "My tummy hurts", "health", "safety"),
    ("pat_vi_not_eat", "vi", ["I", "core_not", "eat"], "Con không muốn ăn", "I don't want to eat", "refusal", "food"),
    ("pat_vi_brush_teeth", "vi", ["I", "core_brush", "core_teeth"], "Con đánh răng", "I brush my teeth", "routine", "hygiene"),
    ("pat_en_drink_water", "en", ["I", "want", "drink", "water"], "Con muốn uống nước", "I want water", "request", "food"),
    ("pat_en_drink_milk", "en", ["I", "want", "drink", "milk"], "Con muốn uống sữa", "I want milk", "request", "food"),
    ("pat_en_eat_apple", "en", ["I", "want", "eat", "apple"], "Con muốn ăn táo", "I want to eat apple", "request", "food"),
    ("pat_en_go_bath", "en", ["I", "want", "core_go", "bathroom"], "Con muốn đi vệ sinh", "I want to go bathroom", "request", "need"),
    ("pat_en_want_rest", "en", ["I", "want", "rest"], "Con muốn nghỉ", "I want to rest", "comfort", "home"),
    ("pat_en_need_help", "en", ["I", "core_need", "help"], "Con cần giúp đỡ", "I need help", "help", "safety"),
    ("pat_en_play_friend", "en", ["I", "want", "play", "core_with", "friend"], "Con muốn chơi với bạn", "I want to play with friend", "request", "activity"),
    ("pat_en_not_eat", "en", ["I", "core_not", "eat"], "Con không muốn ăn", "I don't want to eat", "refusal", "food"),
)


def seed_linguistic_kg(connection) -> None:
    """Idempotently seed Linguistic KG nodes, edges, and approved patterns."""
    now = _now()
    for card_id, meta in LEGACY_CARD_LINGUISTICS.items():
        connection.execute(
            """
            INSERT OR IGNORE INTO kg_ling_nodes
            (id, node_type, locale, pos, semantic_type, semantic_roles_json, contexts_json, source, approved, updated_at)
            VALUES (?, 'card', 'both', ?, ?, ?, ?, 'builtin', 1, ?)
            """,
            (
                f"card:{card_id}",
                meta["pos"],
                meta["semanticType"],
                json.dumps(meta["roles"]),
                json.dumps(meta["contexts"]),
                now,
            ),
        )

    for src, dst, rel, loc, weight, ctx in SEED_LING_EDGES:
        connection.execute(
            """
            INSERT OR IGNORE INTO kg_ling_edges
            (source_id, target_id, relation, locale, weight, context, source, approved)
            VALUES (?, ?, ?, ?, ?, ?, 'builtin', 1)
            """,
            (src, dst, rel, loc, weight, ctx),
        )

    for pat_id, loc, card_ids, text_vi, text_en, intent, ctx in SEED_APPROVED_PATTERNS:
        connection.execute(
            """
            INSERT OR IGNORE INTO kg_approved_patterns
            (id, locale, card_ids_json, text_vi, text_en, intent, context, topic_id, source, approved, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, '', 'builtin', 1, ?)
            """,
            (pat_id, loc, json.dumps(card_ids), text_vi, text_en, intent, ctx, now),
        )


def sync_linguistic_cards(connection, cards: list[dict], topics_list: list[dict] | None = None) -> None:
    """Sync visible cards and custom topics into the Linguistic KG without overwriting curated edges."""
    now = _now()
    for topic in (topics_list or []):
        approved = 1 if topic.get("status", "active") == "active" else 0
        connection.execute(
            """
            INSERT INTO kg_ling_nodes (id, node_type, locale, label_vi, label_en, pos, semantic_type, source, approved, updated_at)
            VALUES (?, 'topic', 'both', ?, ?, 'topic', 'topic', ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET label_vi = excluded.label_vi, label_en = excluded.label_en,
                approved = excluded.approved, updated_at = excluded.updated_at
            """,
            (f"topic:{topic['id']}", topic.get("vi", ""), topic.get("en", ""), topic.get("source", "builtin"), approved, now),
        )

    for card in cards:
        cid = f"card:{card['id']}"
        legacy_meta = LEGACY_CARD_LINGUISTICS.get(card["id"])
        pos = card.get("pos") or (legacy_meta["pos"] if legacy_meta else card.get("kind", "noun"))
        sem_type = card.get("semanticType") or (legacy_meta["semanticType"] if legacy_meta else card.get("kind", "noun"))
        roles = card.get("semanticRoles") or (legacy_meta["roles"] if legacy_meta else [])
        contexts = card.get("contexts") or (legacy_meta["contexts"] if legacy_meta else [card.get("category", "general")])
        approved = 0 if card.get("hidden") else 1
        connection.execute(
            """
            INSERT INTO kg_ling_nodes
            (id, node_type, locale, label_vi, label_en, pos, semantic_type, semantic_roles_json, contexts_json, source, approved, updated_at)
            VALUES (?, 'card', 'both', ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                label_vi = excluded.label_vi,
                label_en = excluded.label_en,
                pos = CASE WHEN excluded.pos != '' THEN excluded.pos ELSE kg_ling_nodes.pos END,
                semantic_type = CASE WHEN excluded.semantic_type != '' THEN excluded.semantic_type ELSE kg_ling_nodes.semantic_type END,
                approved = excluded.approved,
                updated_at = excluded.updated_at
            """,
            (
                cid,
                card.get("vi", ""),
                card.get("en", ""),
                pos,
                sem_type,
                json.dumps(roles),
                json.dumps(contexts),
                card.get("source", "custom" if card["id"] not in LEGACY_CARD_LINGUISTICS else "builtin"),
                approved,
                now,
            ),
        )
        cat = card.get("category")
        if cat:
            connection.execute(
                """
                INSERT OR IGNORE INTO kg_ling_edges
                (source_id, target_id, relation, locale, weight, context, source, approved)
                VALUES (?, ?, 'BELONGS_TO', 'both', 1.0, ?, 'sync', ?)
                """,
                (cid, f"topic:{cat}", cat, approved),
            )


def upsert_linguistic_pack(
    connection,
    *,
    topic_id: str,
    cards_by_vi: dict[str, str],
    relations: list[dict],
    phrases: list[dict],
    sample_sentences: list[dict],
    source: str = "content_studio",
) -> dict:
    """Atomically insert approved linguistic relations & patterns without overwriting existing approved rows."""
    now = _now()
    edges_added = 0
    patterns_added = 0
    for rel in relations:
        rel_type = str(rel.get("relation", "")).upper()
        if rel_type not in LING_RELATIONS:
            continue
        src_vi = str(rel.get("sourceVi", "")).strip().lower()
        dst_vi = str(rel.get("targetVi", "")).strip().lower()
        src_id = cards_by_vi.get(src_vi)
        dst_id = cards_by_vi.get(dst_vi)
        if not src_id or not dst_id or src_id == dst_id:
            continue
        loc = rel.get("locale") if rel.get("locale") in ("vi", "en", "both") else "vi"
        cur = connection.execute(
            """
            INSERT OR IGNORE INTO kg_ling_edges
            (source_id, target_id, relation, locale, weight, context, source, approved)
            VALUES (?, ?, ?, ?, 0.85, ?, ?, 1)
            """,
            (f"card:{src_id}", f"card:{dst_id}", rel_type, loc, topic_id, source),
        )
        if cur.rowcount:
            edges_added += 1

    for idx, item in enumerate([*phrases, *sample_sentences]):
        vi = str(item.get("vi", "")).strip()
        en = str(item.get("en", "")).strip()
        if not vi:
            continue
        pat_id = f"{source}_{topic_id}_{idx}_{abs(hash(vi)) % 100000}"
        intent = str(item.get("intent", "describe"))[:24] or "describe"
        ctx = str(item.get("context", topic_id))[:32] or topic_id
        card_ids = item.get("cardIds") if isinstance(item.get("cardIds"), list) else []
        cur = connection.execute(
            """
            INSERT OR IGNORE INTO kg_approved_patterns
            (id, locale, card_ids_json, text_vi, text_en, intent, context, topic_id, source, approved, updated_at)
            VALUES (?, 'vi', ?, ?, ?, ?, ?, ?, ?, 1, ?)
            """,
            (pat_id, json.dumps(card_ids), vi, en, intent, ctx, topic_id, source, now),
        )
        if cur.rowcount:
            patterns_added += 1
        if en:
            cur_en = connection.execute(
                """
                INSERT OR IGNORE INTO kg_approved_patterns
                (id, locale, card_ids_json, text_vi, text_en, intent, context, topic_id, source, approved, updated_at)
                VALUES (?, 'en', ?, ?, ?, ?, ?, ?, ?, 1, ?)
                """,
                (f"{pat_id}_en", json.dumps(card_ids), vi, en, intent, ctx, topic_id, source, now),
            )
            if cur_en.rowcount:
                patterns_added += 1
    return {"edgesAdded": edges_added, "patternsAdded": patterns_added}


def query_linguistic_neighbors(connection, card_id: str, locale: str, relations: tuple[str, ...] | None = None) -> list[dict]:
    node_id = f"card:{card_id}"
    if relations:
        placeholders = ",".join("?" for _ in relations)
        rows = connection.execute(
            f"""
            SELECT target_id, relation, weight, context FROM kg_ling_edges
            WHERE source_id = ? AND approved = 1 AND locale IN (?, 'both') AND relation IN ({placeholders})
            ORDER BY weight DESC
            """,
            (node_id, locale, *relations),
        ).fetchall()
    else:
        rows = connection.execute(
            """
            SELECT target_id, relation, weight, context FROM kg_ling_edges
            WHERE source_id = ? AND approved = 1 AND locale IN (?, 'both')
            ORDER BY weight DESC
            """,
            (node_id, locale),
        ).fetchall()
    return [
        {
            "targetId": row["target_id"].removeprefix("card:"),
            "rawTarget": row["target_id"],
            "relation": row["relation"],
            "weight": float(row["weight"]),
            "context": row["context"],
        }
        for row in rows
    ]


def query_approved_patterns(connection, locale: str, limit: int = 80) -> list[dict]:
    rows = connection.execute(
        """
        SELECT id, card_ids_json, text_vi, text_en, intent, context, topic_id, source
        FROM kg_approved_patterns
        WHERE locale = ? AND approved = 1
        ORDER BY updated_at DESC LIMIT ?
        """,
        (locale, limit),
    ).fetchall()
    return [
        {
            "id": row["id"],
            "cardIds": json.loads(row["card_ids_json"]),
            "textVi": row["text_vi"],
            "textEn": row["text_en"],
            "intent": row["intent"],
            "context": row["context"],
            "topicId": row["topic_id"],
            "source": row["source"],
        }
        for row in rows
    ]

