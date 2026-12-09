"""Replicate device workspace (profile, settings, cards, schedule, marks, events) across devices via Supabase."""

import json
from datetime import date, timedelta
from urllib.parse import urlencode

from .chat_store import utc_now
from .scenario_account import ScenarioServiceError
from .workspace_photos import decode_cards, encode_cards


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
    return bool(count)


def _push_workspace(workspace, owner_id):
    with workspace.database.connect() as connection:
        row = workspace._row(connection)
        if not row or not row["sync_dirty"]:
            return
        local_stamp = row["updated_at"]
        stamp = local_stamp or utc_now()
        payload = {
            "owner_id": owner_id,
            "child_name": row["name"],
            "settings": json.loads(row["settings"]),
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
    _send(workspace, owner_id, "POST", "eve_device_workspace", {"on_conflict": "owner_id"}, payload)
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
            """UPDATE device_profile SET sync_dirty = 0, updated_at = ?, cards = ?
            WHERE id = 1 AND updated_at = ? AND workspace_sync_owner = ?""",
            (stamp, json.dumps(local_cards), local_stamp, owner_id),
        )


def _pull_workspace(workspace, owner_id):
    rows = _send(
        workspace, owner_id,
        "GET",
        "eve_device_workspace",
        {
            "owner_id": f"eq.{owner_id}",
            "select": "child_name,settings,cards,schedule,updated_at",
            "limit": "1",
        },
    )
    if not isinstance(rows, list) or not rows:
        return False
    remote = rows[0]
    remote_updated = remote.get("updated_at") or ""
    with workspace.database.connect() as connection:
        row = workspace._row(connection)
        if not row or not workspace.workspace_sync_allowed(row) or remote_updated <= (row["updated_at"] or ""):
            return False
        local_cards = json.loads(row["cards"])
    photo_scope = f"{owner_id}/{workspace.profile}" if workspace.profile else owner_id
    cards = decode_cards(remote.get("cards") or [], local_cards, photo_scope,
                         lambda path: _photo(workspace, owner_id, "GET", path))
    with workspace.database.connect() as connection:
        connection.execute("BEGIN IMMEDIATE")
        row = workspace._row(connection)
        if not row or row["workspace_sync_owner"] != owner_id or not workspace.workspace_sync_allowed(row):
            return False
        local_updated = row["updated_at"] or ""
        if remote_updated and remote_updated > local_updated:
            child_name = (remote.get("child_name") or row["name"]).strip()[:30] or row["name"]
            connection.execute(
                """UPDATE device_profile
                SET name = ?, settings = ?, cards = ?, schedule = ?,
                    ai = 0, updated_at = ?, sync_dirty = 0
                WHERE id = 1""",
                (
                    child_name,
                    json.dumps(remote.get("settings") or json.loads(row["settings"])),
                    json.dumps(cards),
                    json.dumps(remote.get("schedule") or []),
                    remote_updated,
                ),
            )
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
        _push_workspace(workspace, owner_id)
        _push_events(workspace, owner_id)
        ev_changed = _pull_events(workspace, owner_id)
        _push_marks(workspace, owner_id)
        mk_changed = _pull_marks(workspace, owner_id)
    except ScenarioServiceError as exc:
        return {"status": {401: "signin", 403: "off"}.get(exc.status, "pending"), "changed": False}
    return {"status": "synced", "changed": bool(ws_changed or ev_changed or mk_changed or deleted)}
