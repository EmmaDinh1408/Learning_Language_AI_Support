"""PIN-gated routing for the fixed adult demo prompts."""

import re

from model.companion import reply as offline_reply

from .scenario_account import ScenarioServiceError
from .workspace import require


SAMPLES = {
    "banana": {"vi": "Vỏ chuối chín màu gì?", "en": "What color is a ripe banana peel?"},
    "cat": {"vi": "Con mèo kêu như thế nào?", "en": "What sound does a cat make?"},
    "turn": {"vi": "Gợi ý một trò chơi đơn giản để tập chờ đến lượt.", "en": "Suggest a simple turn-taking game."},
    "choice": {"vi": "Gợi ý một cách tập chọn giữa hai đồ vật.", "en": "Suggest a way to practice choosing between two objects."},
}
LOCAL_GUIDES = {
    "turn": {"vi": "Luân phiên lăn bóng và nói “đến lượt con” trước mỗi lượt.",
             "en": "Take turns rolling a ball and say “your turn” before each turn."},
    "choice": {"vi": "Đặt hai đồ vật trước mặt và chờ con chỉ vào món muốn chọn.",
               "en": "Put two objects in reach and wait for a gesture toward one."},
}
FAILURES = {401: "signin", 403: "denied", 404: "not_deployed", 429: "limit", 502: "invalid_reply"}


def cloud_request(account, body):
    if not account.configured:
        return "not_configured", None
    session = account.session
    if not session or not session.owner_id:
        return "signin", None
    try:
        try:
            result = account._post("/functions/v1/adult-ai-demo", body, session, timeout=18)
        except ScenarioServiceError as exc:
            if exc.status != 401:
                raise
            session = account.refresh(session)
            result = account._post("/functions/v1/adult-ai-demo", body, session, timeout=18)
    except ScenarioServiceError as exc:
        return FAILURES.get(exc.status, "unavailable"), None
    if account.session is not session or not isinstance(result, dict):
        return "unavailable", None
    if body["action"] == "health" and result.get("status") == "configured":
        return "configured", None
    text = result.get("text")
    provider = result.get("provider")
    if (result.get("status") == "ok" and isinstance(provider, str) and provider != "offline"
            and re.fullmatch(r"[a-z0-9][a-z0-9_-]{0,39}", provider)
            and isinstance(text, str) and 0 < len(text.strip()) <= 240):
        reply = {"text": text.strip(), "provider": provider, "status": "ok"}
        model, label = result.get("model"), result.get("modelLabel")
        if (isinstance(model, str) and re.fullmatch(r"[a-z0-9][a-z0-9.-]{0,100}", model)
                and isinstance(label, str) and re.fullmatch(r"[A-Za-z0-9 .-]{1,100}", label)):
            reply.update(model=model, modelLabel=label)
        return "ok", reply
    return "invalid_reply", None


def answer(account, body):
    mode, sample, locale = (body.get(key) for key in ("mode", "sample", "locale"))
    require(set(body) == {"mode", "sample", "locale"} and mode in ("offline", "online", "auto")
            and isinstance(sample, str) and sample in SAMPLES and locale in ("vi", "en"),
            "Chọn chế độ và một câu hỏi demo có sẵn.")
    if mode != "offline":
        state, result = cloud_request(account, {"action": "demo", "sample": sample, "locale": locale})
        if result is not None:
            return result
    else:
        state = "offline"
    if sample in LOCAL_GUIDES:
        return {"text": LOCAL_GUIDES[sample][locale], "provider": "offline", "status": state}
    local = offline_reply(SAMPLES[sample][locale], locale, [], [])
    return {"text": local.text, "provider": "offline", "status": state}


def network_status(account):
    if not account.configured:
        return {"internet": "unknown", "supabase": "not_configured", "cloud": "not_configured"}
    try:
        account._request("GET", "/auth/v1/health", None, timeout=4)
    except ScenarioServiceError as exc:
        return {"internet": "unknown" if exc.status == 503 else "reachable",
                "supabase": "unavailable", "cloud": "unavailable"}
    supabase = "reachable"
    if account.session:
        try:
            account.user(account.session)
            supabase = "signed_in"
        except ScenarioServiceError:
            supabase = "signin"
    state, _ = cloud_request(account, {"action": "health"})
    return {"internet": "reachable", "supabase": supabase, "cloud": state}
