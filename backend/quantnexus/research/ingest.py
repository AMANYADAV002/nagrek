"""Short concept records from user-supplied txt, md, or csv files.

A concept longer than MAX_CONCEPT_CHARS is rejected and not stored. This module
does not copy chapters or books. PDF is refused in this milestone.
"""

import csv
import hashlib
import io
from dataclasses import dataclass, field

MAX_CONCEPT_CHARS = 400
MAX_TITLE_CHARS = 120
MAX_SOURCE_CHARS = 200

_ALLOWED = {".txt", ".md", ".csv"}


@dataclass(frozen=True)
class ConceptRecord:
    title: str
    source: str
    concept: str
    tags: tuple[str, ...]
    origin_filename: str
    content_sha256: str


@dataclass
class IngestResult:
    stored: list[ConceptRecord] = field(default_factory=list)
    rejected: list[str] = field(default_factory=list)


def ingest_bytes(payload: bytes, filename: str) -> IngestResult:
    suffix = _suffix(filename)
    if suffix == ".pdf":
        return IngestResult(rejected=["PDF is not accepted in this milestone"])
    if suffix not in _ALLOWED:
        return IngestResult(rejected=[f"unsupported file type: {suffix or filename}"])
    try:
        text = payload.decode("utf-8-sig")
    except UnicodeDecodeError:
        return IngestResult(rejected=["file is not valid UTF-8"])
    return ingest_text(text, filename)


def ingest_text(text: str, filename: str) -> IngestResult:
    suffix = _suffix(filename)
    if suffix == ".pdf":
        return IngestResult(rejected=["PDF is not accepted in this milestone"])
    if suffix == ".csv":
        rows = _parse_csv(text)
    else:
        rows = _parse_blocks(text)
    result = IngestResult()
    seen: set[str] = set()
    for index, row in enumerate(rows, start=1):
        record, error = _validate(row, filename)
        if error:
            result.rejected.append(f"record {index}: {error}")
            continue
        assert record is not None
        if record.content_sha256 in seen:
            continue
        seen.add(record.content_sha256)
        result.stored.append(record)
    return result


def _parse_blocks(text: str) -> list[dict[str, str]]:
    chunks = [chunk.strip() for chunk in text.split("\n---\n")]
    rows: list[dict[str, str]] = []
    for chunk in chunks:
        if not chunk:
            continue
        row: dict[str, str] = {}
        for line in chunk.splitlines():
            if ":" not in line:
                row.setdefault("_extra", "")
                row["_extra"] += line + "\n"
                continue
            key, value = line.split(":", 1)
            row[key.strip().lower()] = value.strip()
        rows.append(row)
    return rows


def _parse_csv(text: str) -> list[dict[str, str]]:
    reader = csv.DictReader(io.StringIO(text))
    if reader.fieldnames is None:
        return []
    return [{(key or "").strip().lower(): (value or "").strip() for key, value in row.items()} for row in reader]


def _validate(row: dict[str, str], filename: str) -> tuple[ConceptRecord | None, str | None]:
    if row.get("_extra", "").strip():
        return None, "unstructured lines were not stored"
    title = row.get("title", "").strip()
    source = row.get("source", "").strip()
    concept = row.get("concept", "").strip()
    if not title or not source or not concept:
        return None, "title, source, and concept are required"
    if len(title) > MAX_TITLE_CHARS:
        return None, "title is too long"
    if len(source) > MAX_SOURCE_CHARS:
        return None, "source is too long"
    if len(concept) > MAX_CONCEPT_CHARS:
        return None, "concept exceeds the short-record limit and was not stored"
    tags = tuple(part.strip() for part in row.get("tags", "").split(",") if part.strip())
    digest = hashlib.sha256(f"{title}\n{source}\n{concept}".encode()).hexdigest()
    return (
        ConceptRecord(
            title=title,
            source=source,
            concept=concept,
            tags=tags,
            origin_filename=filename,
            content_sha256=digest,
        ),
        None,
    )


def _suffix(filename: str) -> str:
    dot = filename.rfind(".")
    if dot < 0:
        return ""
    return filename[dot:].lower()
