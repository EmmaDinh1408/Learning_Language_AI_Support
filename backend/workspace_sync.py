"""Replicate device workspace (profile, settings, cards, schedule, marks, events) across devices via Supabase."""

import json
import secrets
from datetime import date, timedelta
from urllib.parse import urlencode

from model import child_safety
from .chat_store import utc_now
from .scenario_account import ScenarioServiceError
from .workspace_photos import decode_cards, encode_cards


def _save_remote_voicebot_config(connection, vb_raw):
    if not isinstance(vb_raw, dict):
        return
    vb_json = json.dumps(child_safety.normalize_config(vb_raw))
    connection.execute("""
        INSERT INTO companion_settings(profile_id, voicebot_config) VALUES (1, ?)
        ON CONFLICT(profile_id) DO UPDATE SET voicebot_config=excluded.voicebot_config
    """, (vb_json,))


def _active_session(workspace, owner_id):
    with workspace.database.connect() as connection:
        row = workspace._row(connection)
        session = workspace.account.session
        if (not workspace.sync_active() or not session or session.owner_id != owner_id
                or not row or row["workspace_sync_owner"] != owner_id):
            raise ScenarioServiceError(403, "Đồng bộ hồ sơ đang tắt.")
    return session


def _send(workspace, owner_id, method, table, query, body=None):
    path = f"{table}?" + urlencode(query)
    account = workspace.account
    session = _active_session(workspace, owner_id)
    try:
        return account.data(method, path, body, session)
    except ScenarioServiceError as exc:
        if exc.status != 401:
            raise
        account.refresh(session)
        return account.data(method, path, body, _active_session(workspace, owner_id))


def _photo(workspace, owner_id, method, path, image=None):
    account = workspace.account
    session = _active_session(workspace, owner_id)
    try:
        return account.card_photo(method, path, image, session)
    except ScenarioServiceError as exc:
        if exc.status != 401:
            raise
        account.refresh(session)
        return account.card_photo(method, path, image, _active_session(workspace, owner_id))


def ensure_remote_profile(workspace, name, session):
    account = workspace.account
    identifier = workspace.profile or "00000000-0000-0000-0000-000000000000"
    params = urlencode({"id": f"eq.{identifier}", "select": "archived", "limit": "1"})
    try:
        rows = account.data("GET", "eve_child_profiles?" + params, None, session)
    except ScenarioServiceError as exc:
        if exc.status == 404 and not workspace.profile:
            return True
        if exc.status != 401:
            raise
        session = account.refresh(session)
        rows = account.data("GET", "eve_child_profiles?" + params, None, session)
    if not isinstance(rows, list) or not workspace.sync_active() or account.session is not session:
        raise ScenarioServiceError(409, "Đồng bộ hồ sơ đã dừng.")
    if rows:
        return not rows[0]["archived"]
    if workspace.profile:
        account.rpc("eve_put_child_profile", {"child": workspace.profile, "nickname": name}, session)
    return True


def _upload_photo(workspace, owner_id, path, image):
    try:
        _photo(workspace, owner_id, "POST", path, image)
    except ScenarioServiceError as exc:
        if exc.status not in (400, 409) or _photo(workspace, owner_id, "GET", path) != image:
            raise


def restore_workspace(workspace, initial_name=None):
    """A cloud-authenticated installation can restore a previously shared profile."""
    session = workspace.account.session
    if not session or not session.owner_id:
        return False
    with workspace.database.connect() as connection:
        if workspace._row(connection):
            return False
    account = workspace.account
    scope = session.owner_id
    path = "eve_device_workspace?" + urlencode({"owner_id": f"eq.{scope}", "limit": "1",
        "select": "child_name,settings,cards,schedule,updated_at,server_updated"})
    try:
        rows = account.data("GET", path, None, session)
    except ScenarioServiceError as exc:
        if exc.status != 401:
            raise
        session = account.refresh(session)
        rows = account.data("GET", path, None, session)
    if not isinstance(rows, list):
        raise ScenarioServiceError(502, "Dữ liệu hồ sơ Cloud chưa hợp lệ.")
    if not workspace.sync_active() or account.session is not session:
        return False
    if not rows and initial_name and not workspace.profile:
        from .workspace import DEFAULT_PREFERENCES, INITIAL_SCHEDULE
        # A null base permits INSERT only. A concurrent device may create the row first.
        account.rpc("eve_store_workspace_v5", {
            "child": None, "base": None,
            "snapshot": {"child_name": initial_name[:30], "settings": DEFAULT_PREFERENCES,
                         "cards": [], "schedule": INITIAL_SCHEDULE},
        }, session)
        rows = account.data("GET", path, None, session)
        if not isinstance(rows, list) or not rows:
            raise ScenarioServiceError(503, "Chưa xác minh được hồ sơ trên Cloud.")
    if not rows:
        return False
    row = rows[0]
    remote_settings = dict(row["settings"]) if isinstance(row.get("settings"), dict) else {}
    remote_vb = remote_settings.pop("voicebotConfig", None)
    with workspace.database.connect() as connection:
        connection.execute("BEGIN IMMEDIATE")
        if account.session is not session or not workspace.sync_active():
            return False
        added = connection.execute("""
            INSERT OR IGNORE INTO device_profile
                (id, name, salt, verifier, settings, schedule, workspace_sync_owner)
            VALUES (1, ?, ?, ?, ?, ?, ?)
        """, (row["child_name"], secrets.token_bytes(16), secrets.token_bytes(32),
              json.dumps(remote_settings), json.dumps(row["schedule"]), scope)).rowcount
        if added:
            _save_remote_voicebot_config(connection, remote_vb)
    return bool(added)


def _pilot_enabled(workspace, owner_id):
    try:
        rows = _send(workspace, owner_id, "GET", "eve_pilot_accounts", {"select": "enabled", "limit": "1"})
    except ScenarioServiceError as exc:
        if exc.status != 404:  # Supabase deployments with the 3.8 schema still accept inline photos.
            raise
        return False
    return isinstance(rows, list) and bool(rows) and rows[0].get("enabled") is True


def _sync_history_deletion(workspace, owner_id):
    with workspace.database.connect() as connection:
        pending = connection.execute(
            "SELECT through FROM device_history_deletions WHERE owner_id = ? AND dirty = 1", (owner_id,),
        ).fetchone()
    if pending:
        account = workspace.account
        session = _active_session(workspace, owner_id)
        try:
            account.rpc("eve_clear_device_history", {"cutoff": pending["through"]}, session)
        except ScenarioServiceError as exc:
            if exc.status != 401:
                raise
            account.rpc("eve_clear_device_history", {"cutoff": pending["through"]}, account.refresh(session))
    rows = _send(workspace, owner_id, "GET", "eve_device_history_deletions",
                 {"owner_id": f"eq.{owner_id}", "select": "through", "limit": "1"})
    if not isinstance(rows, list) or not rows:
        return False
    through = rows[0]["through"]
    with workspace.database.connect() as connection:
        connection.execute("BEGIN IMMEDIATE")
        row = workspace._row(connection)
        if not row or row["workspace_sync_owner"] != owner_id or not workspace.workspace_sync_allowed(row):
            return False
        connection.execute("""
            INSERT INTO device_history_deletions(owner_id, through, dirty) VALUES (?, ?, 0)
            ON CONFLICT(owner_id) DO UPDATE SET through = excluded.through, dirty = 0
            WHERE through <= excluded.through
        """, (owner_id, through))
        count = connection.execute("DELETE FROM device_events WHERE profile_id = 1 AND created_at <= ?", (through,)).rowcount
        reviews = connection.execute("DELETE FROM device_card_reviews WHERE profile_id = 1 AND created_at <= ?", (through,)).rowcount
    return bool(count or reviews)


def _push_workspace(workspace, owner_id):
    with workspace.database.connect() as connection:
        row = workspace._row(connection)
        if not row or not row["sync_dirty"]:
            return
        if row["sync_conflict"]:
            return False
        local_stamp = row["updated_at"]
        stamp = local_stamp or utc_now()
        local_settings = json.loads(row["settings"])
        chat_prefs = workspace.chat._settings(connection) if hasattr(workspace, "chat") else None
        if chat_prefs and "voicebot_config" in chat_prefs.keys() and chat_prefs["voicebot_config"]:
            local_settings = {**local_settings, "voicebotConfig": child_safety.normalize_config(chat_prefs["voicebot_config"])}
        payload = {
            "owner_id": owner_id,
            "child_name": row["name"],
            "settings": local_settings,
            "cards": json.loads(row["cards"]),
            "schedule": json.loads(row["schedule"]),
            "ai_enabled": False,
            "updated_at": stamp,
        }
    local_cards = payload["cards"]
    if any(card.get("photo") for card in local_cards):
        enabled = _pilot_enabled(workspace, owner_id)
    else:
        enabled = False
    photo_scope = f"{owner_id}/{workspace.profile}" if workspace.profile else owner_id
    payload["cards"] = encode_cards(local_cards, photo_scope, enabled,
                                   lambda path, image: _upload_photo(workspace, owner_id, path, image))
    account = workspace.account
    session = _active_session(workspace, owner_id)
    snapshot = {"child": workspace.profile, "base": row["sync_base"], "snapshot": payload}
    try:
        revision = account.rpc("eve_store_workspace_v5", snapshot, session)
    except ScenarioServiceError as exc:
        if exc.status != 401:
            raise
        account.refresh(session)
        revision = account.rpc("eve_store_workspace_v5", snapshot, _active_session(workspace, owner_id))
    if not revision:
        return False
    if workspace.profile:
        workspace.account.rpc("eve_put_child_profile", {"child": workspace.profile, "nickname": payload["child_name"]},
                              _active_session(workspace, owner_id))
    for local, remote in zip(local_cards, payload["cards"], strict=True):
        if remote.get("photoPath"):
            local["photoPath"] = remote["photoPath"]
        else:
            local.pop("photoPath", None)
    with workspace.database.connect() as connection:
        connection.execute("BEGIN IMMEDIATE")
        connection.execute(
            """UPDATE device_profile SET sync_dirty = 0, updated_at = ?, cards = ?, sync_base = ?
            WHERE id = 1 AND updated_at = ? AND workspace_sync_owner = ?""",
            (stamp, json.dumps(local_cards), revision, local_stamp, owner_id),
        )
        connection.execute("UPDATE device_profile SET sync_base=? WHERE id=1 AND workspace_sync_owner=? AND sync_dirty=1",
                           (revision, owner_id))
    return True


def _pull_workspace(workspace, owner_id):
    rows = _send(
        workspace, owner_id,
        "GET",
        "eve_device_workspace",
        {
            "owner_id": f"eq.{owner_id}",
            "select": "child_name,settings,cards,schedule,updated_at,server_updated",
            "limit": "1",
        },
    )
    if not isinstance(rows, list) or not rows:
        return False
    remote = rows[0]
    remote_updated = remote.get("updated_at") or ""
    revision = remote.get("server_updated")
    with workspace.database.connect() as connection:
        connection.execute("BEGIN IMMEDIATE")
        row = workspace._row(connection)
        if not row or not workspace.workspace_sync_allowed(row) or revision == row["sync_base"]:
            return False
        if row["sync_dirty"]:
            connection.execute("UPDATE device_profile SET sync_conflict=? WHERE id=1", (revision,))
            return False
        local_updated = row["updated_at"]
        local_cards = json.loads(row["cards"])
    photo_scope = f"{owner_id}/{workspace.profile}" if workspace.profile else owner_id
    cards = decode_cards(remote.get("cards") or [], local_cards, photo_scope,
                         lambda path: _photo(workspace, owner_id, "GET", path))
    with workspace.database.connect() as connection:
        connection.execute("BEGIN IMMEDIATE")
        row = workspace._row(connection)
        if not row or row["workspace_sync_owner"] != owner_id or not workspace.workspace_sync_allowed(row):
            return False
        if not row["sync_dirty"] and row["updated_at"] == local_updated and revision != row["sync_base"]:
            child_name = (remote.get("child_name") or row["name"]).strip()[:30] or row["name"]
            remote_settings = dict(remote.get("settings") or {})
            remote_vb = remote_settings.pop("voicebotConfig", None)
            clean_settings = remote_settings or json.loads(row["settings"])
            connection.execute(
                """UPDATE device_profile
                SET name = ?, settings = ?, cards = ?, schedule = ?,
                    ai = 0, updated_at = ?, sync_dirty = 0, sync_base = ?, sync_conflict = NULL
                WHERE id = 1""",
                (
                    child_name,
                    json.dumps(clean_settings),
                    json.dumps(cards),
                    json.dumps(remote.get("schedule") or []),
                    remote_updated, revision,
                ),
            )
            _save_remote_voicebot_config(connection, remote_vb)
            return True
    return False


def _push_events(workspace, owner_id):
    with workspace.database.connect() as connection:
        pending = list(
            connection.execute(
                "SELECT id, kind, outcome, local_day, created_at FROM device_events WHERE profile_id = 1 AND dirty = 1 LIMIT 50"
            )
        )
    if not pending:
        return
    payload = [
        {
            "owner_id": owner_id,
            "id": row["id"],
            "kind": row["kind"],
            "outcome": row["outcome"],
            "local_day": row["local_day"],
            "created_at": row["created_at"],
        }
        for row in pending
    ]
    _send(workspace, owner_id, "POST", "eve_device_events", {"on_conflict": "owner_id,id"}, payload)
    with workspace.database.connect() as connection:
        connection.execute("BEGIN IMMEDIATE")
        connection.executemany(
            "UPDATE device_events SET dirty = 0 WHERE id = ?",
            [(row["id"],) for row in pending],
        )


def _pull_events(workspace, owner_id):
    since = (date.today() - timedelta(days=14)).isoformat()
    rows = _send(
        workspace, owner_id,
        "GET",
        "eve_device_events",
        {
            "owner_id": f"eq.{owner_id}",
            "local_day": f"gte.{since}",
            "select": "id,kind,outcome,local_day,created_at",
            "order": "created_at.desc",
            "limit": "500",
        },
    )
    if not isinstance(rows, list) or not rows:
        return False
    changed = False
    with workspace.database.connect() as connection:
        connection.execute("BEGIN IMMEDIATE")
        profile = workspace._row(connection)
        if not profile or profile["workspace_sync_owner"] != owner_id or not workspace.workspace_sync_allowed(profile):
            return False
        deletion = connection.execute("SELECT through FROM device_history_deletions WHERE owner_id = ?", (owner_id,)).fetchone()
        for row in rows:
            if deletion and row["created_at"] <= deletion["through"]:
                continue
            cursor = connection.execute(
                """INSERT OR IGNORE INTO device_events
                (id, profile_id, kind, outcome, local_day, created_at, dirty)
                VALUES (?, 1, ?, ?, ?, ?, 0)""",
                (row["id"], row["kind"], row.get("outcome"), row["local_day"], row["created_at"]),
            )
            if cursor.rowcount:
                changed = True
    return changed


def _push_marks(workspace, owner_id):
    with workspace.database.connect() as connection:
        pending = list(
            connection.execute(
                "SELECT item_id, local_day, done, updated_at FROM device_marks WHERE profile_id = 1 AND dirty = 1 LIMIT 50"
            )
        )
    if not pending:
        return
    payload = [
        {
            "owner_id": owner_id,
            "item_id": row["item_id"],
            "local_day": row["local_day"],
            "done": bool(row["done"]),
            "updated_at": row["updated_at"] or utc_now(),
        }
        for row in pending
    ]
    _send(workspace, owner_id, "POST", "eve_device_marks", {"on_conflict": "owner_id,item_id,local_day"}, payload)
    with workspace.database.connect() as connection:
        connection.execute("BEGIN IMMEDIATE")
        connection.executemany(
            "UPDATE device_marks SET dirty = 0 WHERE profile_id = 1 AND item_id = ? AND local_day = ? AND updated_at = ?",
            [(row["item_id"], row["local_day"], row["updated_at"]) for row in pending],
        )


def _pull_marks(workspace, owner_id):
    since = (date.today() - timedelta(days=7)).isoformat()
    rows = _send(
        workspace, owner_id,
        "GET",
        "eve_device_marks",
        {
            "owner_id": f"eq.{owner_id}",
            "local_day": f"gte.{since}",
            "select": "item_id,local_day,done,updated_at",
            "limit": "200",
        },
    )
    if not isinstance(rows, list) or not rows:
        return False
    changed = False
    with workspace.database.connect() as connection:
        connection.execute("BEGIN IMMEDIATE")
        profile = workspace._row(connection)
        if not profile or profile["workspace_sync_owner"] != owner_id or not workspace.workspace_sync_allowed(profile):
            return False
        for row in rows:
            remote_updated = row.get("updated_at") or ""
            existing = connection.execute(
                "SELECT done, updated_at FROM device_marks WHERE profile_id = 1 AND item_id = ? AND local_day = ?",
                (row["item_id"], row["local_day"]),
            ).fetchone()
            if not existing or (remote_updated and remote_updated > (existing["updated_at"] or "")):
                connection.execute(
                    """INSERT INTO device_marks (profile_id, item_id, local_day, done, updated_at, dirty)
                    VALUES (1, ?, ?, ?, ?, 0)
                    ON CONFLICT(profile_id, item_id, local_day)
                    DO UPDATE SET done = excluded.done, updated_at = excluded.updated_at, dirty = 0""",
                    (row["item_id"], row["local_day"], int(bool(row.get("done"))), remote_updated),
                )
                changed = True
    return changed


def _sync_reviews(workspace, owner_id):
    keys = ("locale", "card_id", "local_day")
    fields = (*keys, "rating", "interval_days", "due_day", "created_at")
    scope = workspace.profile or "00000000-0000-0000-0000-000000000000"
    with workspace.database.connect() as connection:
        pending = list(connection.execute("SELECT * FROM device_card_reviews WHERE profile_id=1 AND dirty=1 LIMIT 50"))
    if pending:
        payload = [{"owner_id": owner_id, "profile_id": scope, **{key: row[key] for key in fields}} for row in pending]
        _send(workspace, owner_id, "POST", "eve_vocab_reviews",
              {"on_conflict": "owner_id,profile_id,locale,card_id,local_day"}, payload)
    remote = _send(workspace, owner_id, "GET", "eve_vocab_reviews", {
        "owner_id": f"eq.{owner_id}", "profile_id": f"eq.{scope}", "select": ",".join(fields),
        "order": "local_day.desc,locale,card_id", "limit": "1000",
    })
    if not isinstance(remote, list):
        return False
    with workspace.database.connect() as connection:
        connection.execute("BEGIN IMMEDIATE")
        profile = workspace._row(connection)
        if not workspace.sync_active() or not profile or profile["workspace_sync_owner"] != owner_id:
            return False
        connection.executemany("""UPDATE device_card_reviews SET dirty=0 WHERE profile_id=1
            AND locale=? AND card_id=? AND local_day=? AND created_at=?""",
            [tuple(row[key] for key in (*keys, "created_at")) for row in pending])
        cutoff = connection.execute("SELECT through FROM device_history_deletions WHERE owner_id=?", (owner_id,)).fetchone()
        count = connection.total_changes
        connection.executemany("""
            INSERT INTO device_card_reviews(profile_id,locale,card_id,local_day,rating,interval_days,due_day,created_at,dirty)
            VALUES (1,?,?,?,?,?,?,?,0)
            ON CONFLICT(profile_id,locale,card_id,local_day) DO UPDATE SET
                rating=excluded.rating,interval_days=excluded.interval_days,due_day=excluded.due_day,
                created_at=excluded.created_at
            WHERE device_card_reviews.dirty=0 AND device_card_reviews.rating='remembered' AND excluded.rating='again'
        """, [tuple(row[key] for key in fields) for row in remote if not cutoff or row["created_at"] > cutoff["through"]])
        return connection.total_changes != count


def synchronize(workspace):
    session = workspace.account.session
    if not session or not session.owner_id:
        return {"status": "off", "changed": False}
    owner_id = session.owner_id
    with workspace.database.connect() as connection:
        if not workspace.workspace_sync_allowed(workspace._row(connection)):
            return {"status": "off", "changed": False}
    try:
        deleted = _sync_history_deletion(workspace, owner_id)
        ws_changed = _pull_workspace(workspace, owner_id)
        wrote = _push_workspace(workspace, owner_id)
        if wrote is False:
            ws_changed = _pull_workspace(workspace, owner_id) or ws_changed
        _push_events(workspace, owner_id)
        ev_changed = _pull_events(workspace, owner_id)
        _push_marks(workspace, owner_id)
        mk_changed = _pull_marks(workspace, owner_id)
        reviews_changed = _sync_reviews(workspace, owner_id)
        with workspace.database.connect() as connection:
            row = workspace._row(connection)
            if not row or not workspace.workspace_sync_allowed(row):
                return {"status": "off", "changed": False}
            pending = row["sync_dirty"] or any(connection.execute(f"SELECT 1 FROM {table} WHERE dirty=1 LIMIT 1").fetchone()
                                              for table in ("device_events", "device_marks", "device_card_reviews"))
            status = "conflict" if row["sync_conflict"] else "pending" if pending else "synced"
            if status == "synced":
                connection.execute("UPDATE device_profile SET last_synced=? WHERE id=1", (utc_now(),))
    except ScenarioServiceError as exc:
        return {"status": {401: "signin", 403: "off"}.get(exc.status, "pending"), "changed": False}
    return {"status": status, "changed": bool(ws_changed or ev_changed or mk_changed or deleted or reviews_changed)}
