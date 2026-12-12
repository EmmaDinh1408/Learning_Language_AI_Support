"""AI Content Studio (D1-D4 G4LMS-inspired pipeline) with checkpointed SQLite jobs & parent approval (EVE 4.1)."""

from __future__ import annotations

import hashlib
import json
import secrets
from datetime import datetime, timezone

from model import child_safety
from . import adaptive_learning, knowledge_graph, lessons, offline_topic_catalog, planner_v41, scenarios_v41, topics
from .scenario_account import ScenarioServiceError

JOB_TYPES = ("topic_pack", "sentence_pattern_pack", "scenario_pack", "lesson_pack", "weekly_pack")
AGE_GROUPS = ("3-5", "6-8", "9-10")
VALID_KINDS = ("noun", "verb", "pronoun", "feeling")
SAFE_ICONS = topics.TOPIC_ICONS


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def initialize(connection) -> None:
    connection.executescript(
        """
        CREATE TABLE IF NOT EXISTS ai_content_jobs (
            id TEXT PRIMARY KEY,
            idempotency_key TEXT UNIQUE,
            job_type TEXT NOT NULL,
            input_json TEXT NOT NULL,
            input_hash TEXT NOT NULL,
            status TEXT NOT NULL CHECK(status IN (
                'queued', 'd1_outline', 'd2_generating', 'd3_validated',
                'ready_for_review', 'published', 'failed', 'canceled'
            )),
            step TEXT NOT NULL DEFAULT 'd1',
            progress INTEGER NOT NULL DEFAULT 0,
            provider TEXT NOT NULL DEFAULT 'pending',
            model TEXT NOT NULL DEFAULT '',
            outline_json TEXT NOT NULL DEFAULT '{}',
            draft_json TEXT NOT NULL DEFAULT '{}',
            validation_json TEXT NOT NULL DEFAULT '{}',
            published_json TEXT NOT NULL DEFAULT '{}',
            error_message TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS ai_content_jobs_created ON ai_content_jobs(created_at DESC);
        """
    )


def _format_job(row) -> dict:
    return {
        "id": row["id"],
        "idempotencyKey": row["idempotency_key"],
        "jobType": row["job_type"],
        "input": json.loads(row["input_json"] or "{}"),
        "status": row["status"],
        "step": row["step"],
        "progress": row["progress"],
        "provider": row["provider"],
        "model": row["model"],
        "outline": json.loads(row["outline_json"] or "{}"),
        "draft": json.loads(row["draft_json"] or "{}"),
        "validation": json.loads(row["validation_json"] or "{}"),
        "published": json.loads(row["published_json"] or "{}"),
        "errorMessage": row["error_message"],
        "createdAt": row["created_at"],
        "updatedAt": row["updated_at"],
    }


def list_jobs(connection) -> list[dict]:
    rows = connection.execute(
        "SELECT * FROM ai_content_jobs ORDER BY created_at DESC LIMIT 20"
    ).fetchall()
    return [_format_job(r) for r in rows]


def get_job(connection, job_id: str) -> dict:
    row = connection.execute("SELECT * FROM ai_content_jobs WHERE id = ?", (job_id,)).fetchone()
    if row is None:
        raise LookupError("Không tìm thấy phiên tạo học liệu.")
    return _format_job(row)


def _sanitize_request(body: dict) -> dict:
    job_type = body.get("jobType", "topic_pack")
    if job_type not in JOB_TYPES:
        raise ValueError("Loại nội dung cần tạo không hợp lệ.")
    prompt_topic = " ".join(str(body.get("topicPrompt", "")).strip().split())
    if not 2 <= len(prompt_topic) <= 80:
        raise ValueError("Hãy nhập tên chủ đề hoặc mục tiêu ngắn gọn (2–80 ký tự).")

    # Enforce privacy & child-safety before anything leaves the device (zero PII!)
    safety_cfg = child_safety.normalize_config(None)
    safety_check = child_safety.inspect_input(prompt_topic, "vi", safety_cfg)
    if not safety_check.allow_cloud:
        raise ValueError("Yêu cầu chứa thông tin nhạy cảm hoặc chưa phù hợp cho trẻ. Hãy nhập chủ đề học tập chung (ví dụ: Động vật, Đồ chơi, Đi siêu thị).")

    age_group = body.get("ageGroup", "3-5")
    if age_group not in AGE_GROUPS:
        age_group = "3-5"
    card_count = max(4, min(20, int(body.get("cardCount") or 12)))
    scenario_turns = max(3, min(20, int(body.get("scenarioTurns") or 5)))
    bilingual = bool(body.get("bilingual", True))
    if body.get("useOfflineStarter"):
        raise ValueError("Tạo học liệu cần kết nối Cloud AI.")
    return {
        "jobType": job_type,
        "topicPrompt": prompt_topic,
        "ageGroup": age_group,
        "cardCount": card_count,
        "scenarioTurns": scenario_turns,
        "bilingual": bilingual,

    }


def _d1_outline(req: dict) -> dict:
    """D1: Build deterministic, privacy-safe outline and schema contract."""
    return {
        "stage": "D1_OUTLINE",
        "topicPrompt": req["topicPrompt"],
        "ageGroup": req["ageGroup"],
        "bilingual": req["bilingual"],
        "targets": {
            "topic": True,
            "cards": req["cardCount"] if req["jobType"] in ("topic_pack", "sentence_pattern_pack") else 0,
            "sentencePatterns": req["jobType"] in ("topic_pack", "sentence_pattern_pack"),
            "lesson": req["jobType"] in ("topic_pack", "lesson_pack"),
            "scenario": req["jobType"] in ("topic_pack", "scenario_pack"),
            "scenarioTurns": req["scenarioTurns"],
            "weeklyPlan": req["jobType"] == "weekly_pack",
        },
        "privacyGuarantee": "Không gửi tên trẻ, ảnh cá nhân, lịch sử hội thoại hay dữ liệu sức khỏe ra ngoài.",
    }


def _call_cloud_gateway(account, req: dict) -> tuple[dict | None, str, str, str]:
    """D2: Call Supabase Edge Function /functions/v1/content-studio. Never fake Cloud AI if unavailable."""
    if not account or not account.configured:
        return None, "cloud_not_configured", "", "Ứng dụng chưa được cấu hình máy chủ Cloud (Supabase)."
    session = account.session
    if not session or not session.access_token:
        return None, "auth_required", "", "Cần đăng nhập tài khoản EVE để dùng Cloud AI."

    payload = {
        "jobType": req["jobType"],
        "topicPrompt": req["topicPrompt"],
        "ageGroup": req["ageGroup"],
        "cardCount": req["cardCount"],
        "scenarioTurns": req["scenarioTurns"],
        "bilingual": req["bilingual"],
    }
    try:
        try:
            result = account._request("POST", "/functions/v1/content-studio", payload, session, timeout=20, limit=512_000)
        except ScenarioServiceError as exc:
            if exc.status != 401:
                raise
            session = account.refresh(session)
            result = account._request("POST", "/functions/v1/content-studio", payload, session, timeout=20, limit=512_000)
    except ScenarioServiceError as exc:
        if exc.status == 404:
            return None, "edge_not_deployed", "", "Edge Function content-studio trên Supabase chưa được triển khai (HTTP 404)."
        if exc.status in (401, 403):
            return None, "auth_expired", "", "Phiên đăng nhập Cloud đã hết hạn (HTTP 401/403). Hãy đăng nhập lại tài khoản Cloud ngay phía trên."
        if exc.status == 429:
            return None, "provider_rate_limited", "", "Dịch vụ Cloud AI đang tạm giới hạn lượt gọi (429). Vui lòng thử lại sau ít phút."
        if exc.status == 504:
            return None, "provider_timeout", "", "Máy chủ Cloud AI phản hồi quá thời gian chờ (504). Vui lòng thử lại."
        if exc.status == 502:
            return None, "provider_auth_error", "", "Nhà cung cấp AI báo lỗi khóa/cấu hình (502). Kiểm tra bí mật AI_API_KEY & EVE_AI_MODEL trên Supabase."
        return None, "edge_unavailable", "", f"Không thể kết nối Cloud AI lúc này (mã {exc.status}). Kiểm tra kết nối mạng và thử lại."

    if not isinstance(result, dict) or result.get("status") != "ok" or not isinstance(result.get("draft"), dict):
        return None, "invalid_model_output", "", "Phản hồi Cloud AI chưa đúng định dạng dự kiến."
    return result["draft"], str(result.get("provider") or "cloud_ai"), str(result.get("model") or ""), ""


VALID_POS = ("noun", "verb", "pronoun", "adjective", "adverb", "conjunction", "preposition", "question", "social", "negation")
VALID_SEMANTIC_TYPES = ("person", "animal", "food", "drink", "object", "place", "activity", "feeling", "body", "abstract", "action", "quality")
VALID_RELATION_TYPES = (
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


def _plain_parent_relation_sentence(relation: dict, card_labels: dict[str, str], topic_label: str) -> str:
    rel_type = relation.get("relationType", "RELATED_TO")
    src = card_labels.get(str(relation.get("source", "")), str(relation.get("sourceLabel") or relation.get("source", "")))
    dst = card_labels.get(str(relation.get("target", "")), str(relation.get("targetLabel") or relation.get("target", "")))
    if not src or not dst:
        return ""
    if rel_type == "CAN_BE_OBJECT_OF":
        return f"Từ “{src}” có thể đi cùng hành động “{dst}”."
    if rel_type == "CAN_PERFORM":
        return f"“{src}” có thể thực hiện hành động “{dst}”."
    if rel_type == "TYPICALLY_FOLLOWS":
        return f"Sau từ “{src}” thường có thể chọn tiếp “{dst}”."
    if rel_type == "USED_IN_CONTEXT":
        return f"Từ “{src}” phù hợp dùng trong ngữ cảnh {dst}."
    if rel_type == "BELONGS_TO":
        return f"Từ “{src}” thuộc nhóm chủ đề “{topic_label or dst}”."
    return f"Từ “{src}” có liên hệ gần với “{dst}”."




def _d3_validate_draft(
    connection,
    draft: dict,
    existing_cards: list[dict],
    existing_topics: list[dict],
    extra_meta: dict | None = None,
) -> tuple[dict, dict]:
    """D3: Deterministic schema, duplicate, safety, semantic coherence & graph validation."""
    issues: list[str] = []
    warnings: list[str] = list((extra_meta or {}).get("extraWarnings") or [])
    existing_card_labels = {c["vi"].strip().casefold() for c in existing_cards}
    existing_topic_labels = {t["vi"].strip().casefold() for t in existing_topics}
    valid_card_map = {c["id"]: c for c in existing_cards}

    clean = {
        "topic": None,
        "cards": [],
        "relations": [],
        "phrases": [],
        "sampleSentences": [],
        "sentencePatterns": [],
        "lesson": None,
        "scenario": None,
    }

    raw_topic = draft.get("topic")
    topic_label = ""
    if isinstance(raw_topic, dict) and str(raw_topic.get("vi", "")).strip():
        t_vi = " ".join(str(raw_topic["vi"]).strip().split())[:50]
        topic_label = t_vi
        is_dup = t_vi.casefold() in existing_topic_labels
        if is_dup:
            warnings.append(f"Chủ đề “{t_vi}” đã tồn tại — khi duyệt sẽ gộp thẻ vào chủ đề hiện có hoặc tạo bản mới.")
        clean["topic"] = {
            "vi": t_vi,
            "en": " ".join(str(raw_topic.get("en", "")).strip().split())[:50],
            "icon": raw_topic.get("icon") if raw_topic.get("icon") in SAFE_ICONS else "sparkles",
            "color": raw_topic.get("color") if raw_topic.get("color") in topics.TOPIC_COLORS else "teal",
            "description": str(raw_topic.get("description", "")).strip()[:160],
            "selected": bool(raw_topic.get("selected", True)),
            "diff": "duplicate_warning" if is_dup else "new",
        }

    seen_in_batch = set()
    temp_card_labels: dict[str, str] = {}
    safety_cfg = child_safety.normalize_config(None)
    for idx, c in enumerate((draft.get("cards") or [])[:20]):
        if not isinstance(c, dict):
            continue
        c_vi = " ".join(str(c.get("vi", "")).strip().split())[:60]
        c_en = " ".join(str(c.get("en", "")).strip().split())[:60]
        if not c_vi:
            continue
        # Semantic coherence guard: block legacy generic template junk on concrete noun topics
        if (
            topic_label
            and offline_topic_catalog.match_offline_topic(topic_label) is not None
            and (
                c_vi.casefold() in offline_topic_catalog.BANNED_GENERIC_TEMPLATE_VI
                or c_en.casefold() in offline_topic_catalog.BANNED_GENERIC_TEMPLATE_EN
            )
        ):
            warnings.append(f"Đã loại bỏ thẻ lạc chủ đề khỏi “{topic_label}”: “{c_vi}”.")
            continue
        safety = child_safety.inspect_input(c_vi, "vi", safety_cfg)
        if not safety.allow_cloud:
            warnings.append(f"Đã loại bỏ 1 thẻ không phù hợp an toàn trẻ em (#{idx + 1}).")
            continue
        key = c_vi.casefold()
        if key in seen_in_batch:
            warnings.append(f"Đã bỏ qua thẻ trùng lặp trong cùng đợt: “{c_vi}”.")
            continue
        seen_in_batch.add(key)
        is_dup = key in existing_card_labels
        temp_id = str(c.get("tempId") or f"card_{idx + 1}")
        temp_card_labels[temp_id] = c_vi
        kind = c.get("kind") if c.get("kind") in VALID_KINDS else "noun"
        pos = c.get("pos") if c.get("pos") in VALID_POS else ("verb" if kind == "verb" else "pronoun" if kind == "pronoun" else "adjective" if kind == "feeling" else "noun")
        sem_type = c.get("semanticType") if c.get("semanticType") in VALID_SEMANTIC_TYPES else ("action" if pos == "verb" else "feeling" if kind == "feeling" else "object")
        roles = [str(r)[:32] for r in (c.get("semanticRoles") or []) if isinstance(r, str)][:4]
        contexts = [str(ctx)[:40] for ctx in (c.get("contexts") or []) if isinstance(ctx, str)][:4]
        word_senses = [str(ws)[:60] for ws in (c.get("wordSenses") or []) if isinstance(ws, str)][:4]
        clean["cards"].append({
            "tempId": temp_id,
            "vi": c_vi,
            "en": " ".join(str(c.get("en", "")).strip().split())[:60],
            "kind": kind,
            "icon": c.get("icon") if c.get("icon") in SAFE_ICONS else "sparkles",
            "pos": pos,
            "semanticType": sem_type,
            "semanticRoles": roles,
            "meaningVi": " ".join(str(c.get("meaningVi", "")).strip().split())[:140],
            "meaningEn": " ".join(str(c.get("meaningEn", "")).strip().split())[:140],
            "wordSenses": word_senses,
            "contexts": contexts,
            "selected": bool(c.get("selected", not is_dup)),
            "diff": "duplicate_warning" if is_dup else "new",
        })

    # Sanitize linguistic relations (approved only after D4 parent publish)
    parent_summary: list[str] = []
    for raw_rel in (draft.get("relations") or [])[:30]:
        if not isinstance(raw_rel, dict):
            continue
        rel_type = str(raw_rel.get("relationType") or "RELATED_TO").strip().upper()
        if rel_type not in VALID_RELATION_TYPES:
            rel_type = "RELATED_TO"
        src = str(raw_rel.get("source") or "").strip()[:64]
        dst = str(raw_rel.get("target") or "").strip()[:64]
        if not src or not dst or src == dst:
            continue
        weight = max(0.1, min(1.0, float(raw_rel.get("weight") or 0.7)))
        rel_item = {
            "source": src,
            "target": dst,
            "sourceLabel": temp_card_labels.get(src, str(raw_rel.get("sourceLabel") or src)[:60]),
            "targetLabel": temp_card_labels.get(dst, str(raw_rel.get("targetLabel") or dst)[:60]),
            "relationType": rel_type,
            "weight": round(weight, 3),
        }
        clean["relations"].append(rel_item)
        sentence = _plain_parent_relation_sentence(rel_item, temp_card_labels, topic_label)
        if sentence and len(parent_summary) < 8:
            parent_summary.append(sentence)

    for raw_p in (draft.get("phrases") or [])[:12]:
        if not isinstance(raw_p, dict):
            continue
        p_vi = " ".join(str(raw_p.get("vi", "")).strip().split())[:120]
        if not p_vi:
            continue
        if not child_safety.inspect_input(p_vi, "vi", safety_cfg).allow_cloud:
            warnings.append("Đã loại bỏ 1 cụm từ gợi ý chưa phù hợp cho trẻ.")
            continue
        p_en = " ".join(str(raw_p.get("en", "")).strip().split())[:120]
        clean["phrases"].append({"vi": p_vi, "en": p_en})

    for raw_s in (draft.get("sampleSentences") or [])[:12]:
        if not isinstance(raw_s, dict):
            continue
        s_vi = " ".join(str(raw_s.get("vi", "")).strip().split())[:160]
        if not s_vi:
            continue
        if not child_safety.inspect_input(s_vi, "vi", safety_cfg).allow_cloud:
            warnings.append("Đã loại bỏ 1 câu mẫu chưa phù hợp cho trẻ.")
            continue
        s_en = " ".join(str(raw_s.get("en", "")).strip().split())[:160]
        clean["sampleSentences"].append({"vi": s_vi, "en": s_en})

    for raw_sp in (draft.get("sentencePatterns") or [])[:12]:
        if not isinstance(raw_sp, dict):
            continue
        sp_vi = " ".join(str(raw_sp.get("patternVi") or raw_sp.get("vi") or "").strip().split())[:120]
        if not sp_vi or len(sp_vi.split()) < 2:
            continue
        if not child_safety.inspect_input(sp_vi, "vi", safety_cfg).allow_cloud:
            warnings.append("Đã loại bỏ 1 mẫu câu chưa phù hợp cho trẻ.")
            continue
        sp_en = " ".join(str(raw_sp.get("patternEn") or raw_sp.get("en") or "").strip().split())[:120]
        tok_vi = [str(t).strip() for t in (raw_sp.get("tokensVi") or sp_vi.split()) if str(t).strip()][:8]
        tok_en = [str(t).strip() for t in (raw_sp.get("tokensEn") or (sp_en.split() if sp_en else [])) if str(t).strip()][:8]
        clean["sentencePatterns"].append({
            "patternVi": sp_vi,
            "patternEn": sp_en,
            "tokensVi": tok_vi,
            "tokensEn": tok_en,
            "intent": str(raw_sp.get("intent") or "request")[:32],
            "difficulty": max(1, min(3, int(raw_sp.get("difficulty") or 1))),
            "selected": bool(raw_sp.get("selected", True)),
        })

    if clean["phrases"] and len(parent_summary) < 8:
        parent_summary.append(
            f"Gồm {len(clean['phrases'])} cụm câu giao tiếp gợi ý như “{clean['phrases'][0]['vi']}”."
        )

    raw_lesson = draft.get("lesson")
    if isinstance(raw_lesson, dict) and str(raw_lesson.get("titleVi", "")).strip():
        clean["lesson"] = {
            "titleVi": str(raw_lesson["titleVi"]).strip()[:90],
            "titleEn": str(raw_lesson.get("titleEn", "")).strip()[:90],
            "summaryVi": str(raw_lesson.get("summaryVi", "")).strip()[:200],
            "summaryEn": str(raw_lesson.get("summaryEn", "")).strip()[:200],
            "difficulty": max(1, min(3, int(raw_lesson.get("difficulty") or 1))),
            "estimatedMin": max(1, min(15, int(raw_lesson.get("estimatedMin") or 3))),
            "selected": bool(raw_lesson.get("selected", True)),
            "steps": list(raw_lesson.get("steps") or [])[:10],
            "diff": "new",
        }

    raw_scenario = draft.get("scenario")
    if isinstance(raw_scenario, dict) and isinstance(raw_scenario.get("nodes"), list) and raw_scenario["nodes"]:
        sanitized, report = scenarios_v41.sanitize_scenario_graph(raw_scenario, valid_card_map)
        if not report["valid"]:
            issues.extend(report["errors"])
        warnings.extend(report["warnings"])
        clean["scenario"] = {
            **sanitized,
            "selected": bool(raw_scenario.get("selected", report["valid"])),
            "validation": report,
            "diff": "new" if report["valid"] else "invalid",
        }

    validation = {
        "valid": len(issues) == 0,
        "issues": issues,
        "warnings": warnings,
        "parentSummary": parent_summary,
        "partialCount": (extra_meta or {}).get("partialCount"),
        "counts": {
            "cards": len(clean["cards"]),
            "newCards": sum(1 for c in clean["cards"] if c["diff"] == "new"),
            "duplicateCards": sum(1 for c in clean["cards"] if c["diff"] == "duplicate_warning"),
            "relations": len(clean["relations"]),
            "phrases": len(clean["phrases"]),
            "sentencePatterns": len(clean["sentencePatterns"]),
            "hasTopic": clean["topic"] is not None,
            "hasLesson": clean["lesson"] is not None,
            "hasScenario": clean["scenario"] is not None,
        },
    }
    return clean, validation


def create_or_resume_job(connection, account, body: dict, existing_cards: list[dict], existing_topics: list[dict]) -> dict:
    req = _sanitize_request(body)
    idem = str(body.get("idempotencyKey") or "").strip()[:80] or None
    if idem:
        existing = connection.execute("SELECT * FROM ai_content_jobs WHERE idempotency_key = ?", (idem,)).fetchone()
        if existing is not None:
            return _format_job(existing)

    job_id = f"job_{secrets.token_urlsafe(9)}"
    input_json = json.dumps(req, ensure_ascii=False, sort_keys=True)
    input_hash = hashlib.sha256(input_json.encode("utf-8")).hexdigest()[:16]
    now = _now()

    # Checkpoint D1
    outline = _d1_outline(req)
    connection.execute(
        """
        INSERT INTO ai_content_jobs
            (id, idempotency_key, job_type, input_json, input_hash, status, step, progress, provider, model,
             outline_json, draft_json, validation_json, published_json, error_message, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, 'd1_outline', 'd1', 25, 'pending', '', ?, '{}', '{}', '{}', '', ?, ?)
        """,
        (job_id, idem, req["jobType"], input_json, input_hash, json.dumps(outline, ensure_ascii=False), now, now),
    )

    # Checkpoint D2
    raw_draft, provider, model, err = _call_cloud_gateway(account, req)

    if raw_draft is None:
        fail_validation = {
            "valid": False,
            "issues": [err] if err else [],
            "warnings": [],

        }
        connection.execute(
            """
            UPDATE ai_content_jobs
            SET status = 'failed', step = 'd2', progress = 35, provider = ?, model = ?,
                validation_json = ?, error_message = ?, updated_at = ?
            WHERE id = ?
            """,
            (provider, model, json.dumps(fail_validation, ensure_ascii=False), err, _now(), job_id),
        )
        return get_job(connection, job_id)

    # Checkpoint D3
    clean_draft, validation = _d3_validate_draft(connection, raw_draft, existing_cards, existing_topics)
    connection.execute(
        """
        UPDATE ai_content_jobs
        SET status = 'ready_for_review', step = 'd3', progress = 80, provider = ?, model = ?,
            draft_json = ?, validation_json = ?, error_message = '', updated_at = ?
        WHERE id = ?
        """,
        (
            provider,
            model,
            json.dumps(clean_draft, ensure_ascii=False),
            json.dumps(validation, ensure_ascii=False),
            _now(),
            job_id,
        ),
    )
    return get_job(connection, job_id)


def update_job_draft(connection, job_id: str, draft: dict, existing_cards: list[dict], existing_topics: list[dict]) -> dict:
    row = connection.execute("SELECT * FROM ai_content_jobs WHERE id = ?", (job_id,)).fetchone()
    if row is None:
        raise LookupError("Không tìm thấy phiên tạo học liệu.")
    if row["status"] == "published":
        raise ValueError("Phiên này đã được xuất bản. Hãy tạo phiên mới để không ghi đè dữ liệu đã duyệt.")
    clean_draft, validation = _d3_validate_draft(connection, draft, existing_cards, existing_topics)
    connection.execute(
        """
        UPDATE ai_content_jobs
        SET draft_json = ?, validation_json = ?, status = 'ready_for_review', step = 'd3', updated_at = ?
        WHERE id = ?
        """,
        (json.dumps(clean_draft, ensure_ascii=False), json.dumps(validation, ensure_ascii=False), _now(), job_id),
    )
    return get_job(connection, job_id)


def publish_job(
    connection,
    job_id: str,
    custom_cards: list[dict],
    custom_scenarios: list[dict],
    builtin_cards: list[dict],
    photo_validator,
) -> tuple[dict, list[dict], list[dict]]:
    """D4: Parent approves and publishes selected items atomically into the active child profile."""
    row = connection.execute("SELECT * FROM ai_content_jobs WHERE id = ?", (job_id,)).fetchone()
    if row is None:
        raise LookupError("Không tìm thấy phiên tạo học liệu.")
    if row["status"] == "published":
        return _format_job(row), custom_cards, custom_scenarios
    if row["status"] != "ready_for_review":
        raise ValueError("Bản nháp chưa sẵn sàng để xuất bản.")

    draft = json.loads(row["draft_json"] or "{}")
    updated_cards = list(custom_cards)
    updated_scenarios = list(custom_scenarios)
    published_summary = {"topicId": None, "cardIds": [], "lessonId": None, "scenarioId": None}

    # 1. Topic
    target_topic_id = "activity"
    topic_draft = draft.get("topic")
    if isinstance(topic_draft, dict) and topic_draft.get("selected"):
        existing_topics = topics.list_topics(connection, include_hidden=True)
        matched = next((t for t in existing_topics if t["vi"].strip().casefold() == topic_draft["vi"].strip().casefold()), None)
        if matched:
            target_topic_id = matched["id"]
        else:
            saved_topic = topics.save_topic(connection, topic_draft, photo_validator)
            target_topic_id = saved_topic["id"]
        published_summary["topicId"] = target_topic_id

    # 2. Cards
    created_card_ids: list[str] = []
    for card_draft in (draft.get("cards") or []):
        if not isinstance(card_draft, dict) or not card_draft.get("selected"):
            continue
        if len(updated_cards) >= 300:
            break
        cid = secrets.token_urlsafe(12)
        updated_cards.append({
            "id": cid,
            "vi": card_draft["vi"],
            "en": card_draft.get("en", ""),
            "category": target_topic_id,
            "kind": card_draft.get("kind", "noun"),
            "icon": card_draft.get("icon", "sparkles"),
            "hidden": False,
            "photo": None,
        })
        created_card_ids.append(cid)
    published_summary["cardIds"] = created_card_ids

    # 3. Lesson
    lesson_draft = draft.get("lesson")
    if isinstance(lesson_draft, dict) and lesson_draft.get("selected"):
        all_card_ids = created_card_ids or [c["id"] for c in builtin_cards[:4]]
        steps = []
        for idx, st in enumerate(lesson_draft.get("steps") or []):
            target = all_card_ids[idx % len(all_card_ids)]
            opts = list(dict.fromkeys([target, *all_card_ids[:3]]))[:3]
            steps.append({**st, "targetCardId": st.get("targetCardId") or target, "optionCardIds": st.get("optionCardIds") or opts})
        saved_lesson = lessons.save_custom_lesson(
            connection,
            {**lesson_draft, "topicId": target_topic_id, "steps": steps, "status": "published", "source": row["provider"]},
        )
        published_summary["lessonId"] = saved_lesson["id"]

    # 4. Scenario
    scenario_draft = draft.get("scenario")
    if isinstance(scenario_draft, dict) and scenario_draft.get("selected"):
        all_cards_map = {c["id"]: c for c in [*builtin_cards, *updated_cards] if not c.get("hidden")}
        sanitized, report = scenarios_v41.sanitize_scenario_graph(
            {**scenario_draft, "topicId": target_topic_id, "published": True},
            all_cards_map,
        )
        if report["valid"] and len(updated_scenarios) < scenarios_v41.MAX_CUSTOM_SCENARIOS:
            updated_scenarios.append(sanitized)
            published_summary["scenarioId"] = sanitized["id"]

    # 5. Sync Learning Knowledge Graph + Linguistic Knowledge Graph atomically (preserving approved relations)
    all_topics = topics.list_topics(connection, include_hidden=True)
    all_cards = [*builtin_cards, *updated_cards]
    knowledge_graph.sync_graph(connection, all_topics, all_cards, updated_scenarios)
    knowledge_graph.sync_linguistic_cards(connection, all_topics, all_cards)

    cards_by_vi = {str(c.get("vi", "")).strip().lower(): str(c["id"]) for c in all_cards if c.get("vi")}
    ling_relations = [
        {
            "relation": r.get("relationType", "RELATED_TO"),
            "sourceVi": r.get("sourceLabel") or r.get("source", ""),
            "targetVi": r.get("targetLabel") or r.get("target", ""),
            "weight": r.get("weight", 0.7),
        }
        for r in (draft.get("relations") or [])
        if isinstance(r, dict)
    ]
    ling_result = knowledge_graph.upsert_linguistic_pack(
        connection,
        topic_id=target_topic_id,
        cards_by_vi=cards_by_vi,
        relations=ling_relations,
        phrases=list(draft.get("phrases") or []),
        sample_sentences=list(draft.get("sampleSentences") or []),
        source=f"content_studio:{row['provider']}",
    )
    published_summary["linguisticEdges"] = ling_result.get("edgesAdded", 0)
    published_summary["linguisticPatterns"] = ling_result.get("patternsAdded", 0)

    # 6. Publish approved sentence patterns directly into Sentence Patterns practice pool (EVE 4.2.2 Milestone G & H)
    saved_sp_ids = adaptive_learning.save_sentence_patterns(
        connection,
        topic_id=target_topic_id,
        patterns=list(draft.get("sentencePatterns") or []),
        source=f"content_studio:{row['provider']}",
    )
    published_summary["sentencePatternIds"] = saved_sp_ids

    connection.execute(
        """
        UPDATE ai_content_jobs
        SET status = 'published', step = 'd4', progress = 100, published_json = ?, updated_at = ?
        WHERE id = ?
        """,
        (json.dumps(published_summary, ensure_ascii=False), _now(), job_id),
    )
    return get_job(connection, job_id), updated_cards, updated_scenarios
