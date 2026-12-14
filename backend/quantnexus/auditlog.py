"""Append-only audit trail. Secret-like fields are redacted before hashing."""

import hashlib
import json
from datetime import datetime, timezone

_SECRET_PARTS = ("password", "secret", "token", "credential", "api_key", "authorization")


def redact(value):
    if isinstance(value, dict):
        cleaned = {}
        for key, item in value.items():
            if any(part in str(key).lower() for part in _SECRET_PARTS):
                cleaned[key] = "[redacted]"
            else:
                cleaned[key] = redact(item)
        return cleaned
    if isinstance(value, list):
        return [redact(item) for item in value]
    return value


class AuditLog:
    def __init__(self) -> None:
        self.events: list[dict] = []
        self._previous = "GENESIS"

    def append(self, action: str, entity_type: str, entity_id: str, payload: dict) -> dict:
        clean = redact(payload)
        body = json.dumps(clean, sort_keys=True, default=str, separators=(",", ":"))
        digest = hashlib.sha256(f"{self._previous}{body}".encode()).hexdigest()
        event = {
            "event_time": datetime.now(timezone.utc).isoformat(),
            "action": action,
            "entity_type": entity_type,
            "entity_id": entity_id,
            "payload": clean,
            "prev_hash": self._previous,
            "event_hash": digest,
        }
        self.events.append(event)
        self._previous = digest
        return event
