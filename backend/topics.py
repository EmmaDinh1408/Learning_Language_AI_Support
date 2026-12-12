"""Dynamic AAC & learning topic management per child profile (EVE 4.1)."""

from __future__ import annotations

import json
import re
import secrets
from datetime import datetime, timezone

TOPIC_COLORS = ("sky", "mint", "amber", "lavender", "coral", "teal", "sage", "rose")
TOPIC_ICONS = (
    "sparkles", "heart", "apple", "milk", "coffee", "laugh", "game", "moon",
    "sun", "person", "leaf", "book", "music", "home", "school", "star", "paw", "car",
)
MAX_TOPICS = 40
SLUG_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{1,39}$")

DEFAULT_META = {
    "need": ("heart", "sky", "Các nhu cầu thiết yếu hằng ngày của bé."),
    "food": ("apple", "amber", "Đồ ăn, thức uống và bữa ăn quen thuộc."),
    "feeling": ("laugh", "lavender", "Nhận diện và diễn đạt cảm xúc cơ bản."),
    "activity": ("game", "mint", "Hoạt động vui chơi, học tập và sinh hoạt."),
    "people": ("person", "coral", "Người thân, thầy cô và những nơi quen thuộc."),
}


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def initialize(connection, default_categories: list[dict]) -> None:
    connection.executescript(
        """
        CREATE TABLE IF NOT EXISTS device_topics (
            id TEXT PRIMARY KEY,
            vi TEXT NOT NULL,
            en TEXT NOT NULL DEFAULT '',
            icon TEXT NOT NULL DEFAULT 'sparkles',
            color TEXT NOT NULL DEFAULT 'sky',
            description TEXT NOT NULL DEFAULT '',
            photo TEXT,
            sort_order INTEGER NOT NULL DEFAULT 0,
            hidden INTEGER NOT NULL DEFAULT 0,
            built_in INTEGER NOT NULL DEFAULT 0,
            status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'archived')),
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        """
    )
    now = _now()
    for idx, cat in enumerate(default_categories):
        icon, color, desc = DEFAULT_META.get(cat["id"], ("sparkles", "sky", ""))
        connection.execute(
            """
            INSERT OR IGNORE INTO device_topics
                (id, vi, en, icon, color, description, sort_order, hidden, built_in, status, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, 0, 1, 'active', ?, ?)
            """,
            (cat["id"], cat["vi"], cat.get("en", ""), icon, color, desc, idx, now, now),
        )


def list_topics(connection, *, include_hidden: bool = False, include_archived: bool = False) -> list[dict]:
    clauses = []
    if not include_archived:
        clauses.append("status = 'active'")
    if not include_hidden:
        clauses.append("hidden = 0")
    where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    rows = connection.execute(
        f"SELECT * FROM device_topics {where} ORDER BY sort_order ASC, created_at ASC"
    ).fetchall()
    return [
        {
            "id": row["id"],
            "vi": row["vi"],
            "en": row["en"],
            "icon": row["icon"],
            "color": row["color"],
            "description": row["description"],
            "photo": row["photo"],
            "sortOrder": row["sort_order"],
            "hidden": bool(row["hidden"]),
            "builtIn": bool(row["built_in"]),
            "status": row["status"],
            "createdAt": row["created_at"],
            "updatedAt": row["updated_at"],
        }
        for row in rows
    ]


def valid_topic_ids(connection) -> set[str]:
    return {
        row["id"]
        for row in connection.execute("SELECT id FROM device_topics WHERE status = 'active'")
    }


def _clean_text(value: object, minimum: int, maximum: int, message: str) -> str:
    if not isinstance(value, str):
        raise ValueError(message)
    cleaned = " ".join(value.strip().split())
    if not minimum <= len(cleaned) <= maximum:
        raise ValueError(message)
    return cleaned


def _slugify(text: str) -> str:
    base = re.sub(r"[^a-z0-9]+", "_", text.lower()).strip("_")[:24]
    suffix = secrets.token_hex(3)
    return f"topic_{base}_{suffix}" if base else f"topic_{suffix}"


def save_topic(connection, body: dict, photo_validator) -> dict:
    topic_id = body.get("id")
    existing = (
        connection.execute("SELECT * FROM device_topics WHERE id = ?", (topic_id,)).fetchone()
        if isinstance(topic_id, str) and topic_id
        else None
    )
    if topic_id and existing is None:
        raise LookupError("Không tìm thấy chủ đề cần chỉnh sửa.")
    if existing is None:
        count = connection.execute("SELECT COUNT(*) FROM device_topics WHERE status = 'active'").fetchone()[0]
        if count >= MAX_TOPICS:
            raise ValueError(f"Đã đạt giới hạn {MAX_TOPICS} chủ đề đang hoạt động.")

    vi = _clean_text(body.get("vi"), 1, 50, "Tên chủ đề tiếng Việt phải từ 1 đến 50 ký tự.")
    en = _clean_text(body.get("en", ""), 0, 50, "Tên chủ đề tiếng Anh tối đa 50 ký tự.")
    description = _clean_text(body.get("description", ""), 0, 160, "Mô tả chủ đề tối đa 160 ký tự.")
    icon = body.get("icon") or (existing["icon"] if existing else "sparkles")
    if not isinstance(icon, str) or icon not in TOPIC_ICONS:
        icon = "sparkles"
    color = body.get("color") or (existing["color"] if existing else "sky")
    if not isinstance(color, str) or color not in TOPIC_COLORS:
        color = "sky"
    photo = photo_validator(body["photo"]) if "photo" in body else (existing["photo"] if existing else None)
    now = _now()

    if existing is None:
        new_id = body.get("preferredId")
        if not isinstance(new_id, str) or not SLUG_RE.fullmatch(new_id):
            new_id = _slugify(en or vi)
        elif connection.execute("SELECT 1 FROM device_topics WHERE id = ?", (new_id,)).fetchone():
            new_id = _slugify(new_id)
        max_order = connection.execute("SELECT COALESCE(MAX(sort_order), -1) FROM device_topics").fetchone()[0]
        connection.execute(
            """
            INSERT INTO device_topics
                (id, vi, en, icon, color, description, photo, sort_order, hidden, built_in, status, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 'active', ?, ?)
            """,
            (new_id, vi, en, icon, color, description, photo, max_order + 1, now, now),
        )
        topic_id = new_id
    else:
        connection.execute(
            """
            UPDATE device_topics
            SET vi = ?, en = ?, icon = ?, color = ?, description = ?, photo = ?, updated_at = ?
            WHERE id = ?
            """,
            (vi, en, icon, color, description, photo, now, existing["id"]),
        )
        topic_id = existing["id"]

    return next(t for t in list_topics(connection, include_hidden=True, include_archived=True) if t["id"] == topic_id)


def toggle_hidden(connection, topic_id: str, hidden: bool) -> dict:
    row = connection.execute("SELECT * FROM device_topics WHERE id = ? AND status = 'active'", (topic_id,)).fetchone()
    if row is None:
        raise LookupError("Không tìm thấy chủ đề.")
    if hidden:
        visible_count = connection.execute(
            "SELECT COUNT(*) FROM device_topics WHERE status = 'active' AND hidden = 0"
        ).fetchone()[0]
        if visible_count <= 1 and not row["hidden"]:
            raise ValueError("Cần giữ lại ít nhất một chủ đề hiển thị trên bảng giao tiếp.")
    connection.execute(
        "UPDATE device_topics SET hidden = ?, updated_at = ? WHERE id = ?",
        (int(hidden), _now(), topic_id),
    )
    return next(t for t in list_topics(connection, include_hidden=True, include_archived=True) if t["id"] == topic_id)


def reorder_topic(connection, topic_id: str, direction: str) -> list[dict]:
    if direction not in ("up", "down"):
        raise ValueError("Hướng sắp xếp không hợp lệ.")
    rows = list(
        connection.execute("SELECT id, sort_order FROM device_topics WHERE status = 'active' ORDER BY sort_order ASC, created_at ASC")
    )
    index = next((i for i, r in enumerate(rows) if r["id"] == topic_id), None)
    if index is None:
        raise LookupError("Không tìm thấy chủ đề.")
    target = index - 1 if direction == "up" else index + 1
    if 0 <= target < len(rows):
        ids = [r["id"] for r in rows]
        ids[index], ids[target] = ids[target], ids[index]
        now = _now()
        for order, tid in enumerate(ids):
            connection.execute(
                "UPDATE device_topics SET sort_order = ?, updated_at = ? WHERE id = ?",
                (order, now, tid),
            )
    return list_topics(connection, include_hidden=True)


def duplicate_topic(connection, topic_id: str, custom_cards: list[dict], *, include_cards: bool = False) -> tuple[dict, list[dict]]:
    row = connection.execute("SELECT * FROM device_topics WHERE id = ? AND status = 'active'", (topic_id,)).fetchone()
    if row is None:
        raise LookupError("Không tìm thấy chủ đề.")
    new_id = _slugify(row["en"] or row["vi"])
    max_order = connection.execute("SELECT COALESCE(MAX(sort_order), -1) FROM device_topics").fetchone()[0]
    now = _now()
    vi_copy = f"{row['vi']} (bản sao)"[:50]
    en_copy = f"{row['en']} (copy)"[:50] if row["en"] else ""
    connection.execute(
        """
        INSERT INTO device_topics
            (id, vi, en, icon, color, description, photo, sort_order, hidden, built_in, status, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 'active', ?, ?)
        """,
        (new_id, vi_copy, en_copy, row["icon"], row["color"], row["description"], row["photo"], max_order + 1, now, now),
    )
    updated_cards = list(custom_cards)
    if include_cards:
        for card in custom_cards:
            if card.get("category") == topic_id and len(updated_cards) < 300:
                copied = {**card, "id": secrets.token_urlsafe(12), "category": new_id}
                copied.pop("photoPath", None)
                updated_cards.append(copied)
    topic = next(t for t in list_topics(connection, include_hidden=True) if t["id"] == new_id)
    return topic, updated_cards


def move_cards(connection, card_ids: list[str], target_topic_id: str, custom_cards: list[dict]) -> tuple[int, list[dict]]:
    if target_topic_id not in valid_topic_ids(connection):
        raise ValueError("Chủ đề đích không hợp lệ.")
    wanted = set(card_ids)
    moved = 0
    updated = []
    for card in custom_cards:
        if card["id"] in wanted:
            updated.append({**card, "category": target_topic_id})
            moved += 1
        else:
            updated.append(card)
    return moved, updated


def archive_or_delete_topic(
    connection,
    topic_id: str,
    custom_cards: list[dict],
    builtin_cards: list[dict],
    *,
    move_to_topic_id: str | None = None,
    archive_only: bool = True,
) -> tuple[dict, list[dict]]:
    row = connection.execute("SELECT * FROM device_topics WHERE id = ?", (topic_id,)).fetchone()
    if row is None:
        raise LookupError("Không tìm thấy chủ đề.")
    if row["built_in"]:
        raise ValueError("Không thể xóa chủ đề cốt lõi của EVE. Bạn có thể ẩn chủ đề nếu cần.")
    builtin_refs = sum(1 for c in builtin_cards if c.get("category") == topic_id)
    if builtin_refs > 0:
        raise ValueError("Chủ đề đang chứa thẻ mặc định của hệ thống.")

    cards_in_topic = [c for c in custom_cards if c.get("category") == topic_id]
    updated_cards = list(custom_cards)
    if cards_in_topic:
        if move_to_topic_id:
            if move_to_topic_id == topic_id or move_to_topic_id not in valid_topic_ids(connection):
                raise ValueError("Chủ đề đích để chuyển thẻ không hợp lệ.")
            _, updated_cards = move_cards(
                connection, [c["id"] for c in cards_in_topic], move_to_topic_id, custom_cards
            )
        else:
            raise ValueError(
                f"Chủ đề đang có {len(cards_in_topic)} thẻ. Hãy chuyển thẻ sang chủ đề khác trước khi xóa/lưu trữ."
            )

    if archive_only:
        connection.execute(
            "UPDATE device_topics SET status = 'archived', hidden = 1, updated_at = ? WHERE id = ?",
            (_now(), topic_id),
        )
        result = {"id": topic_id, "status": "archived", "movedCards": len(cards_in_topic)}
    else:
        connection.execute("DELETE FROM device_topics WHERE id = ?", (topic_id,))
        result = {"id": topic_id, "status": "deleted", "movedCards": len(cards_in_topic)}
    return result, updated_cards
