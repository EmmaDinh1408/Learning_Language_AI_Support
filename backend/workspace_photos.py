"""Keep Storage references in sync payloads and JPEG bytes available in SQLite."""

import base64
import hashlib
import re

from .scenario_account import ScenarioServiceError


DATA_PREFIX = "data:image/jpeg;base64,"
MAX_JPEG = 200_000
PHOTO_PATH = re.compile(r"[0-9a-f-]{36}/(?:[0-9a-f-]{36}/)?([0-9a-f]{64})[.]jpg")


def digest(image):
    if not 5 <= len(image) <= MAX_JPEG or not image.startswith(b"\xff\xd8\xff") or not image.endswith(b"\xff\xd9"):
        raise ScenarioServiceError(409, "Ảnh thẻ JPEG không hợp lệ.")
    return hashlib.sha256(image).hexdigest()


def encode_cards(cards, owner_id, enabled, upload):
    encoded = []
    uploaded = set()
    for card in cards:
        path = card.get("photoPath")
        if path and (not PHOTO_PATH.fullmatch(path) or not path.startswith(owner_id + "/")):
            card = {key: value for key, value in card.items() if key != "photoPath"}
        image_url = card.get("photo")
        if not enabled or not isinstance(image_url, str) or not image_url.startswith(DATA_PREFIX):
            encoded.append({key: value for key, value in card.items() if key != "photo"}
                           if card.get("photoPath") else card)
            continue
        try:
            image = base64.b64decode(image_url[len(DATA_PREFIX):], validate=True)
        except ValueError as exc:
            raise ScenarioServiceError(409, "Ảnh thẻ JPEG không hợp lệ.") from exc
        path = f"{owner_id}/{digest(image)}.jpg"
        if path not in uploaded and card.get("photoPath") != path:
            upload(path, image)
            uploaded.add(path)
        encoded.append({**card, "photoPath": path})
        encoded[-1].pop("photo")
    return encoded


def decode_cards(cards, local_cards, owner_id, download):
    cache = {card["photoPath"]: card["photo"] for card in local_cards if card.get("photoPath") and card.get("photo")}
    decoded = []
    for card in cards:
        path = card.get("photoPath")
        if path:
            match = PHOTO_PATH.fullmatch(path) if isinstance(path, str) else None
            if not match or not path.startswith(owner_id + "/"):
                raise ScenarioServiceError(409, "Đường dẫn ảnh thẻ không hợp lệ.")
            if path not in cache:
                image = download(path)
                if digest(image) != match[1]:
                    raise ScenarioServiceError(409, "Ảnh thẻ chưa khớp dữ liệu đồng bộ.")
                cache[path] = DATA_PREFIX + base64.b64encode(image).decode("ascii")
            card = {**card, "photo": cache[path]}
        decoded.append(card)
    return decoded
