"""Unified Learning Plan, Weekly Calendar & Daily Schedule engine (EVE 4.1)."""

from __future__ import annotations

import json
import re
import secrets
from datetime import date, datetime, timedelta, timezone

TIME_RE = re.compile(r"^([01]\d|2[0-3]):[0-5]\d$")
ACTIVITY_TYPES = ("aac", "lesson", "scenario", "practice", "routine", "freeplay")

WEEK_TEMPLATES = {
    "school_day": {
        "id": "school_day",
        "vi": "Lịch ngày đi học nhẹ nhàng",
        "en": "Gentle school-day routine",
        "items": [
            {"startTime": "07:00", "endTime": "07:30", "titleVi": "Thức dậy & rửa mặt", "titleEn": "Wake up & wash up", "activityType": "routine", "cardId": "wash"},
            {"startTime": "07:30", "endTime": "08:00", "titleVi": "Ăn sáng cùng gia đình", "titleEn": "Breakfast with family", "activityType": "aac", "cardId": "eat"},
            {"startTime": "16:30", "endTime": "16:45", "titleVi": "Bài học ngắn buổi chiều", "titleEn": "Short afternoon lesson", "activityType": "lesson", "cardId": "read"},
            {"startTime": "19:30", "endTime": "19:45", "titleVi": "Luyện tình huống giao tiếp", "titleEn": "Communication scenario", "activityType": "scenario", "cardId": "happy"},
            {"startTime": "20:30", "endTime": "21:00", "titleVi": "Chuẩn bị đi ngủ", "titleEn": "Bedtime routine", "activityType": "routine", "cardId": "sleep"},
        ],
    },
    "weekend_calm": {
        "id": "weekend_calm",
        "vi": "Cuối tuần thư giãn & vui chơi",
        "en": "Calm weekend & play",
        "items": [
            {"startTime": "08:00", "endTime": "08:30", "titleVi": "Ăn sáng & chọn đồ uống", "titleEn": "Breakfast & choose a drink", "activityType": "aac", "cardId": "milk"},
            {"startTime": "09:30", "endTime": "09:50", "titleVi": "Bài học từ vựng mới", "titleEn": "New vocabulary lesson", "activityType": "lesson", "cardId": "apple"},
            {"startTime": "10:15", "endTime": "11:00", "titleVi": "Vẽ hoặc đi công viên", "titleEn": "Drawing or park walk", "activityType": "freeplay", "cardId": "draw"},
            {"startTime": "16:00", "endTime": "16:20", "titleVi": "Nói chuyện vui cùng EVE", "titleEn": "Fun chat with EVE", "activityType": "practice", "cardId": "play"},
        ],
    },
    "comm_boost": {
        "id": "comm_boost",
        "vi": "Tăng cường giao tiếp nhu cầu",
        "en": "Everyday needs communication boost",
        "items": [
            {"startTime": "08:00", "endTime": "08:15", "titleVi": "Ôn thẻ Con cần & Ăn uống", "titleEn": "Review Needs & Food cards", "activityType": "aac", "cardId": "want"},
            {"startTime": "10:00", "endTime": "10:15", "titleVi": "Bài học ngắn ghép câu 2 từ", "titleEn": "2-word sentence lesson", "activityType": "lesson", "cardId": "I"},
            {"startTime": "15:30", "endTime": "15:45", "titleVi": "Tập tình huống xin giúp đỡ", "titleEn": "Asking for help scenario", "activityType": "scenario", "cardId": "help"},
            {"startTime": "18:30", "endTime": "18:45", "titleVi": "Chia sẻ cảm xúc cuối ngày", "titleEn": "Evening feelings check-in", "activityType": "aac", "cardId": "calm"},
        ],
    },
}


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def initialize(connection) -> None:
    connection.executescript(
        """
        CREATE TABLE IF NOT EXISTS plan_activities (
            id TEXT PRIMARY KEY,
            plan_date TEXT NOT NULL,
            start_time TEXT NOT NULL DEFAULT '',
            end_time TEXT NOT NULL DEFAULT '',
            duration_min INTEGER NOT NULL DEFAULT 15,
            title_vi TEXT NOT NULL,
            title_en TEXT NOT NULL DEFAULT '',
            activity_type TEXT NOT NULL DEFAULT 'aac',
            card_id TEXT,
            topic_id TEXT,
            lesson_id TEXT,
            scenario_id TEXT,
            notes TEXT NOT NULL DEFAULT '',
            steps_json TEXT NOT NULL DEFAULT '[]',
            sort_order INTEGER NOT NULL DEFAULT 0,
            status TEXT NOT NULL DEFAULT 'published' CHECK(status IN ('draft', 'published')),
            done INTEGER NOT NULL DEFAULT 0,
            repeat_weekly INTEGER NOT NULL DEFAULT 0,
            updated_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS plan_activities_date ON plan_activities(plan_date, sort_order);

        CREATE TABLE IF NOT EXISTS plan_versions (
            id TEXT PRIMARY KEY,
            plan_scope TEXT NOT NULL,
            snapshot_json TEXT NOT NULL,
            summary TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'published',
            created_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS plan_versions_scope ON plan_versions(plan_scope, created_at DESC);
        """
    )


def _to_minutes(hhmm: str) -> int | None:
    if not hhmm or not TIME_RE.fullmatch(hhmm):
        return None
    h, m = hhmm.split(":")
    return int(h) * 60 + int(m)


def _format_row(row) -> dict:
    return {
        "id": row["id"],
        "planDate": row["plan_date"],
        "startTime": row["start_time"],
        "endTime": row["end_time"],
        "durationMin": row["duration_min"],
        "titleVi": row["title_vi"],
        "titleEn": row["title_en"],
        "activityType": row["activity_type"],
        "cardId": row["card_id"],
        "topicId": row["topic_id"],
        "lessonId": row["lesson_id"],
        "scenarioId": row["scenario_id"],
        "notes": row["notes"],
        "steps": json.loads(row["steps_json"] or "[]"),
        "sortOrder": row["sort_order"],
        "status": row["status"],
        "done": bool(row["done"]),
        "repeatWeekly": bool(row["repeat_weekly"]),
        "updatedAt": row["updated_at"],
    }


def detect_overlaps(items: list[dict]) -> list[dict]:
    timed = []
    for item in items:
        s = _to_minutes(item.get("startTime", ""))
        if s is None:
            continue
        e = _to_minutes(item.get("endTime", ""))
        if e is None or e <= s:
            e = s + max(5, int(item.get("durationMin") or 15))
        timed.append((s, e, item))
    timed.sort(key=lambda entry: (entry[0], entry[1]))
    conflicts = []
    for i in range(len(timed) - 1):
        s1, e1, a = timed[i]
        s2, e2, b = timed[i + 1]
        if s2 < e1:
            conflicts.append({
                "firstId": a["id"],
                "secondId": b["id"],
                "messageVi": f"Trùng khung giờ giữa “{a['titleVi']}” ({a['startTime']}) và “{b['titleVi']}” ({b['startTime']}).",
                "messageEn": f"Time overlap between “{a['titleEn'] or a['titleVi']}” ({a['startTime']}) and “{b['titleEn'] or b['titleVi']}” ({b['startTime']}).",
            })
    return conflicts


def get_day_plan(connection, target_day: date, *, include_drafts: bool = True) -> dict:
    iso = target_day.isoformat()
    status_clause = "" if include_drafts else "AND status = 'published'"
    rows = connection.execute(
        f"""
        SELECT * FROM plan_activities
        WHERE plan_date = ? {status_clause}
        ORDER BY CASE WHEN start_time = '' THEN 1 ELSE 0 END, start_time ASC, sort_order ASC, id ASC
        """,
        (iso,),
    ).fetchall()
    items = [_format_row(r) for r in rows]
    return {
        "date": iso,
        "weekday": target_day.weekday(),
        "items": items,
        "overlaps": detect_overlaps(items),
    }


def get_week_overview(connection, anchor_day: date, *, include_drafts: bool = True) -> dict:
    monday = anchor_day - timedelta(days=anchor_day.weekday())
    days = []
    for offset in range(7):
        d = monday + timedelta(days=offset)
        day_plan = get_day_plan(connection, d, include_drafts=include_drafts)
        days.append(day_plan)
    versions = list_versions(connection, monday.isoformat())
    return {
        "weekStart": monday.isoformat(),
        "weekEnd": (monday + timedelta(days=6)).isoformat(),
        "selectedDate": anchor_day.isoformat(),
        "days": days,
        "templates": [
            {"id": t["id"], "vi": t["vi"], "en": t["en"], "count": len(t["items"])}
            for t in WEEK_TEMPLATES.values()
        ],
        "versions": versions,
    }


def save_activity(connection, body: dict, valid_cards: set[str], valid_topics: set[str]) -> dict:
    plan_date_str = body.get("planDate")
    try:
        target_day = date.fromisoformat(str(plan_date_str))
    except ValueError as exc:
        raise ValueError("Ngày lập kế hoạch không hợp lệ.") from exc

    title_vi = str(body.get("titleVi", "")).strip()
    if not 1 <= len(title_vi) <= 80:
        raise ValueError("Tên hoạt động phải từ 1 đến 80 ký tự.")
    title_en = str(body.get("titleEn", "")).strip()[:80]

    start_time = str(body.get("startTime", "")).strip()
    end_time = str(body.get("endTime", "")).strip()
    if start_time and not TIME_RE.fullmatch(start_time):
        raise ValueError("Giờ bắt đầu phải theo định dạng HH:MM (ví dụ 08:30).")
    if end_time and not TIME_RE.fullmatch(end_time):
        raise ValueError("Giờ kết thúc phải theo định dạng HH:MM (ví dụ 09:00).")
    duration_min = int(body.get("durationMin") or 15)
    duration_min = max(5, min(180, duration_min))
    if start_time and end_time:
        s_min, e_min = _to_minutes(start_time), _to_minutes(end_time)
        if s_min is not None and e_min is not None:
            if e_min <= s_min:
                raise ValueError("Giờ kết thúc phải sau giờ bắt đầu.")
            duration_min = e_min - s_min

    activity_type = body.get("activityType", "aac")
    if activity_type not in ACTIVITY_TYPES:
        activity_type = "aac"

    card_id = body.get("cardId") or None
    if card_id is not None and card_id not in valid_cards:
        raise ValueError("Thẻ liên kết không tồn tại.")
    topic_id = body.get("topicId") or None
    if topic_id is not None and topic_id not in valid_topics:
        topic_id = None
    lesson_id = str(body.get("lessonId")).strip()[:64] if body.get("lessonId") else None
    scenario_id = str(body.get("scenarioId")).strip()[:64] if body.get("scenarioId") else None
    notes = str(body.get("notes", "")).strip()[:240]
    status = body.get("status", "published")
    if status not in ("draft", "published"):
        status = "published"
    repeat_weekly = bool(body.get("repeatWeekly", False))

    raw_steps = body.get("steps") or []
    clean_steps = []
    if isinstance(raw_steps, list):
        for step in raw_steps[:8]:
            if isinstance(step, dict) and str(step.get("vi", "")).strip():
                sc = step.get("cardId") if step.get("cardId") in valid_cards else None
                clean_steps.append({
                    "vi": str(step["vi"]).strip()[:80],
                    "en": str(step.get("en", "")).strip()[:80],
                    "cardId": sc,
                })

    activity_id = body.get("id")
    existing = (
        connection.execute("SELECT * FROM plan_activities WHERE id = ?", (activity_id,)).fetchone()
        if isinstance(activity_id, str) and activity_id
        else None
    )
    now = _now()
    if existing is None:
        count_day = connection.execute(
            "SELECT COUNT(*) FROM plan_activities WHERE plan_date = ?", (target_day.isoformat(),)
        ).fetchone()[0]
        if count_day >= 20:
            raise ValueError("Mỗi ngày tối đa 20 hoạt động để giữ lịch học nhẹ nhàng cho bé.")
        new_id = secrets.token_urlsafe(10)
        connection.execute(
            """
            INSERT INTO plan_activities
                (id, plan_date, start_time, end_time, duration_min, title_vi, title_en, activity_type,
                 card_id, topic_id, lesson_id, scenario_id, notes, steps_json, sort_order, status, done, repeat_weekly, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
            """,
            (
                new_id, target_day.isoformat(), start_time, end_time, duration_min, title_vi, title_en, activity_type,
                card_id, topic_id, lesson_id, scenario_id, notes, json.dumps(clean_steps), count_day, status,
                int(repeat_weekly), now,
            ),
        )
        saved_id = new_id
    else:
        connection.execute(
            """
            UPDATE plan_activities
            SET plan_date = ?, start_time = ?, end_time = ?, duration_min = ?, title_vi = ?, title_en = ?,
                activity_type = ?, card_id = ?, topic_id = ?, lesson_id = ?, scenario_id = ?, notes = ?,
                steps_json = ?, status = ?, repeat_weekly = ?, updated_at = ?
            WHERE id = ?
            """,
            (
                target_day.isoformat(), start_time, end_time, duration_min, title_vi, title_en,
                activity_type, card_id, topic_id, lesson_id, scenario_id, notes,
                json.dumps(clean_steps), status, int(repeat_weekly), now, existing["id"],
            ),
        )
        saved_id = existing["id"]

    # If repeatWeekly is enabled, propagate a matching copy to the same weekday next week if not already present.
    if repeat_weekly:
        next_week_day = (target_day + timedelta(days=7)).isoformat()
        already = connection.execute(
            "SELECT 1 FROM plan_activities WHERE plan_date = ? AND title_vi = ? AND start_time = ?",
            (next_week_day, title_vi, start_time),
        ).fetchone()
        if not already:
            cnt = connection.execute("SELECT COUNT(*) FROM plan_activities WHERE plan_date = ?", (next_week_day,)).fetchone()[0]
            connection.execute(
                """
                INSERT INTO plan_activities
                    (id, plan_date, start_time, end_time, duration_min, title_vi, title_en, activity_type,
                     card_id, topic_id, lesson_id, scenario_id, notes, steps_json, sort_order, status, done, repeat_weekly, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 1, ?)
                """,
                (
                    secrets.token_urlsafe(10), next_week_day, start_time, end_time, duration_min, title_vi, title_en,
                    activity_type, card_id, topic_id, lesson_id, scenario_id, notes, json.dumps(clean_steps),
                    cnt, status, now,
                ),
            )

    day_plan = get_day_plan(connection, target_day)
    saved = next(i for i in day_plan["items"] if i["id"] == saved_id)
    return {"item": saved, "day": day_plan}


def delete_activity(connection, activity_id: str) -> dict:
    row = connection.execute("SELECT plan_date FROM plan_activities WHERE id = ?", (activity_id,)).fetchone()
    if row is None:
        raise LookupError("Không tìm thấy hoạt động.")
    connection.execute("DELETE FROM plan_activities WHERE id = ?", (activity_id,))
    return get_day_plan(connection, date.fromisoformat(row["plan_date"]))


def mark_activity(connection, activity_id: str, done: bool) -> dict:
    row = connection.execute("SELECT plan_date FROM plan_activities WHERE id = ?", (activity_id,)).fetchone()
    if row is None:
        raise LookupError("Không tìm thấy hoạt động.")
    connection.execute(
        "UPDATE plan_activities SET done = ?, updated_at = ? WHERE id = ?",
        (int(bool(done)), _now(), activity_id),
    )
    return get_day_plan(connection, date.fromisoformat(row["plan_date"]))


def copy_day(connection, source_iso: str, target_isos: list[str], *, replace: bool = False) -> dict:
    source_day = date.fromisoformat(source_iso)
    source_items = get_day_plan(connection, source_day)["items"]
    if not source_items:
        raise ValueError("Ngày nguồn chưa có hoạt động nào để sao chép.")
    now = _now()
    copied = 0
    for iso in target_isos[:14]:
        target_day = date.fromisoformat(iso)
        if target_day == source_day:
            continue
        if replace:
            connection.execute("DELETE FROM plan_activities WHERE plan_date = ?", (iso,))
        base_order = connection.execute("SELECT COUNT(*) FROM plan_activities WHERE plan_date = ?", (iso,)).fetchone()[0]
        for idx, item in enumerate(source_items):
            if base_order + idx >= 20:
                break
            connection.execute(
                """
                INSERT INTO plan_activities
                    (id, plan_date, start_time, end_time, duration_min, title_vi, title_en, activity_type,
                     card_id, topic_id, lesson_id, scenario_id, notes, steps_json, sort_order, status, done, repeat_weekly, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
                """,
                (
                    secrets.token_urlsafe(10), iso, item["startTime"], item["endTime"], item["durationMin"],
                    item["titleVi"], item["titleEn"], item["activityType"], item["cardId"], item["topicId"],
                    item["lessonId"], item["scenarioId"], item["notes"], json.dumps(item["steps"]),
                    base_order + idx, item["status"], int(item["repeatWeekly"]), now,
                ),
            )
            copied += 1
    return {"copied": copied}


def apply_template(connection, template_id: str, target_iso: str, *, replace: bool = False) -> dict:
    template = WEEK_TEMPLATES.get(template_id)
    if not template:
        raise ValueError("Không tìm thấy mẫu lịch học.")
    target_day = date.fromisoformat(target_iso)
    if replace:
        connection.execute("DELETE FROM plan_activities WHERE plan_date = ?", (target_iso,))
    now = _now()
    base_order = connection.execute("SELECT COUNT(*) FROM plan_activities WHERE plan_date = ?", (target_iso,)).fetchone()[0]
    for idx, item in enumerate(template["items"]):
        if base_order + idx >= 20:
            break
        connection.execute(
            """
            INSERT INTO plan_activities
                (id, plan_date, start_time, end_time, duration_min, title_vi, title_en, activity_type,
                 card_id, topic_id, lesson_id, scenario_id, notes, steps_json, sort_order, status, done, repeat_weekly, updated_at)
            VALUES (?, ?, ?, ?, 20, ?, ?, ?, ?, NULL, NULL, NULL, '', '[]', ?, 'published', 0, 0, ?)
            """,
            (
                secrets.token_urlsafe(10), target_iso, item["startTime"], item["endTime"],
                item["titleVi"], item["titleEn"], item["activityType"], item["cardId"], base_order + idx, now,
            ),
        )
    return get_day_plan(connection, target_day)


def publish_week(connection, week_start_iso: str, summary: str = "") -> dict:
    monday = date.fromisoformat(week_start_iso)
    monday = monday - timedelta(days=monday.weekday())
    end = monday + timedelta(days=6)
    now = _now()
    connection.execute(
        "UPDATE plan_activities SET status = 'published', updated_at = ? WHERE plan_date BETWEEN ? AND ?",
        (now, monday.isoformat(), end.isoformat()),
    )
    rows = connection.execute(
        "SELECT * FROM plan_activities WHERE plan_date BETWEEN ? AND ? ORDER BY plan_date, start_time, sort_order",
        (monday.isoformat(), end.isoformat()),
    ).fetchall()
    snapshot = [_format_row(r) for r in rows]
    version_id = secrets.token_urlsafe(8)
    connection.execute(
        """
        INSERT INTO plan_versions (id, plan_scope, snapshot_json, summary, status, created_at)
        VALUES (?, ?, ?, ?, 'published', ?)
        """,
        (version_id, monday.isoformat(), json.dumps(snapshot), summary or f"Xuất bản tuần {monday.isoformat()} ({len(snapshot)} hoạt động)", now),
    )
    return {"versionId": version_id, "count": len(snapshot)}


def list_versions(connection, week_start_iso: str) -> list[dict]:
    rows = connection.execute(
        "SELECT id, plan_scope, summary, status, created_at FROM plan_versions WHERE plan_scope = ? ORDER BY created_at DESC LIMIT 10",
        (week_start_iso,),
    ).fetchall()
    return [
        {
            "id": r["id"],
            "weekStart": r["plan_scope"],
            "summary": r["summary"],
            "status": r["status"],
            "createdAt": r["created_at"],
        }
        for r in rows
    ]


def restore_version(connection, version_id: str) -> dict:
    row = connection.execute("SELECT * FROM plan_versions WHERE id = ?", (version_id,)).fetchone()
    if row is None:
        raise LookupError("Không tìm thấy phiên bản kế hoạch.")
    monday = date.fromisoformat(row["plan_scope"])
    end = monday + timedelta(days=6)
    snapshot = json.loads(row["snapshot_json"] or "[]")
    now = _now()
    connection.execute("DELETE FROM plan_activities WHERE plan_date BETWEEN ? AND ?", (monday.isoformat(), end.isoformat()))
    for idx, item in enumerate(snapshot):
        connection.execute(
            """
            INSERT INTO plan_activities
                (id, plan_date, start_time, end_time, duration_min, title_vi, title_en, activity_type,
                 card_id, topic_id, lesson_id, scenario_id, notes, steps_json, sort_order, status, done, repeat_weekly, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'published', ?, ?, ?)
            """,
            (
                item.get("id") or secrets.token_urlsafe(10),
                item["planDate"], item.get("startTime", ""), item.get("endTime", ""),
                int(item.get("durationMin") or 15), item["titleVi"], item.get("titleEn", ""),
                item.get("activityType", "aac"), item.get("cardId"), item.get("topicId"),
                item.get("lessonId"), item.get("scenarioId"), item.get("notes", ""),
                json.dumps(item.get("steps") or []), idx, int(bool(item.get("done", False))),
                int(bool(item.get("repeatWeekly", False))), now,
            ),
        )
    return get_week_overview(connection, monday)
