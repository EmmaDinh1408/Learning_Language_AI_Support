"""Replicate opted-in conversation records under the parent's account."""

import base64
from urllib.parse import urlencode

from .chat_store import ChatError, recording
from .scenario_account import ScenarioServiceError

COLLECTIONS = {
    "turns": ("id", "session_id", "created_at", "locale", "child", "eve", "provider", "changed_at", "deleted"),
    "memories": ("id", "fact", "changed_at", "deleted"),
}


def _context(connection, chat):
    settings = chat._settings(connection)
    session = chat.account.session
    profile = connection.execute("SELECT salt FROM device_profile WHERE id = 1").fetchone()
    if not chat.sync_active() or not profile or not settings or not settings["cloud_sync"] or not session:
        return None
    owner = settings["linked_owner"]
    if not owner or session.owner_id != owner:
        return None
    return profile["salt"], owner


def _send(chat, owner, method, collection, query, body=None):
    path = f"eve_chat_{collection}?" + urlencode(query)
    session = chat.account.session
    if not chat.sync_active() or not session or session.owner_id != owner:
        raise ScenarioServiceError(401, "Phiên tài khoản đã hết hạn.")
    try:
        return chat.account.data(method, path, body, session)
    except ScenarioServiceError as exc:
        if exc.status != 401:
            raise
        updated = chat.account.refresh(session)
        if not chat.sync_active():
            raise ScenarioServiceError(409, "Đồng bộ hồ sơ đã dừng.")
        return chat.account.data(method, path, body, updated)


def _push(chat, collection, fields, context):
    table = f"companion_{collection}"
    with chat.database.connect() as connection:
        pending = list(connection.execute(f"SELECT * FROM {table} WHERE dirty = 1 ORDER BY changed_at LIMIT 12"))
    for row in pending:
        with chat.database.connect() as connection:
            if _context(connection, chat) != context:
                return
        payload = {name: row[name] for name in fields}
        payload["deleted"] = bool(payload["deleted"])
        payload["owner_id"] = context[1]
        if collection == "turns":
            payload["audio"] = base64.b64encode(row["audio"]).decode("ascii") if row["audio"] is not None else None
        _send(chat, context[1], "POST", collection, {"on_conflict": "owner_id,id"}, payload)
        with chat.database.connect() as connection:
            connection.execute("BEGIN IMMEDIATE")
            if _context(connection, chat) == context:
                connection.execute(f"UPDATE {table} SET dirty=0 WHERE id=? AND changed_at=?", (row["id"], row["changed_at"]))


def _pull(chat, collection, fields, context):
    table = f"companion_{collection}"
    select = (*fields, "server_updated", "has_audio") if collection == "turns" else (*fields, "server_updated")
    with chat.database.connect() as connection:
        cursor = connection.execute("SELECT * FROM companion_sync_cursors WHERE profile_id=1 AND collection=?", (collection,)).fetchone()
    query = {"select": ",".join(select), "order": "server_updated.asc,id.asc", "limit": "30"}
    if cursor:
        stamp, key = cursor["stamp"], cursor["last_id"]
        query["or"] = f"(server_updated.gt.{stamp},and(server_updated.eq.{stamp},id.gt.{key}))"
    rows = _send(chat, context[1], "GET", collection, query)
    if not isinstance(rows, list):
        raise ChatError(502, "Dữ liệu đồng bộ không hợp lệ.")
    for row in rows:
        audio = None
        with chat.database.connect() as connection:
            if _context(connection, chat) != context:
                return
            local = connection.execute(f"SELECT * FROM {table} WHERE id=?", (row["id"],)).fetchone()
        transfer = collection == "turns" and row["has_audio"] and not row["deleted"]
        if transfer and not (local and local["changed_at"] == row["changed_at"] and local["audio"]):
            files = _send(chat, context[1], "GET", collection,
                          {"id": f"eq.{row['id']}", "select": "audio,changed_at", "limit": "1"})
            if not files or files[0]["changed_at"] != row["changed_at"]:
                return  # The next pass will see the newer revision.
            audio = recording(files[0]["audio"])
        elif transfer:
            audio = local["audio"]
        with chat.database.connect() as connection:
            connection.execute("BEGIN IMMEDIATE")
            if _context(connection, chat) != context:
                return
            active = connection.execute(f"SELECT changed_at, deleted FROM {table} WHERE id=?", (row["id"],)).fetchone()
            if not active or (not active["deleted"] and (row["deleted"] or row["changed_at"] > active["changed_at"])):
                keys = (*fields, "audio") if collection == "turns" else fields
                values = [row[key] for key in fields]
                if collection == "turns":
                    values.append(audio)
                placeholders = ",".join("?" for _ in keys)
                updates = ",".join(f"{key}=excluded.{key}" for key in keys if key != "id")
                connection.execute(f"""
                    INSERT INTO {table}(profile_id,dirty,{','.join(keys)}) VALUES(1,0,{placeholders})
                    ON CONFLICT(id) DO UPDATE SET dirty=0,{updates}
                """, values)
            connection.execute("""
                INSERT INTO companion_sync_cursors(profile_id,collection,stamp,last_id) VALUES(1,?,?,?)
                ON CONFLICT(profile_id,collection) DO UPDATE SET stamp=excluded.stamp,last_id=excluded.last_id
            """, (collection, row["server_updated"], row["id"]))


def synchronize(chat):
    with chat.database.connect() as connection:
        context = _context(connection, chat)
    if not context:
        return {"status": "off"}
    try:
        for collection, fields in COLLECTIONS.items():
            _push(chat, collection, fields, context)
            _pull(chat, collection, fields, context)
    except ScenarioServiceError as exc:
        return {"status": "signin" if exc.status == 401 else "pending"}
    return {"status": "synced"}
