# 本机留言队列。页面上的人不能把「作者回复」写成真。

import sqlite3
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DB_PATH = ROOT / "data" / "comments.sqlite"
SHANGHAI = timezone(timedelta(hours=8))
NICK_LIMIT = 20
CONTENT_LIMIT = 300
OVERLAP_MINUTES = 20


def now_iso():
    return datetime.now(SHANGHAI).isoformat(timespec="seconds")


def connect():
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS comments (
          id TEXT PRIMARY KEY,
          page TEXT NOT NULL,
          nickname TEXT NOT NULL,
          content TEXT NOT NULL,
          created_at TEXT NOT NULL,
          author_reply INTEGER NOT NULL DEFAULT 0,
          pushed INTEGER NOT NULL DEFAULT 0,
          pushed_at TEXT
        )
        """
    )
    conn.execute(
        "CREATE INDEX IF NOT EXISTS comments_page ON comments(page, created_at)"
    )
    return conn


def to_public(row):
    return {
        "id": row["id"],
        "page": row["page"],
        "nickname": row["nickname"],
        "authorReply": bool(row["author_reply"]),
        "content": row["content"],
        "time": row["created_at"],
    }


def insert(page, nickname, content, author_reply=False):
    comment_id = str(uuid.uuid4())
    created_at = now_iso()
    with connect() as conn:
        conn.execute(
            """
            INSERT INTO comments
              (id, page, nickname, content, created_at, author_reply, pushed)
            VALUES (?, ?, ?, ?, ?, ?, 0)
            """,
            (comment_id, page, nickname, content, created_at, 1 if author_reply else 0),
        )
    return {
        "id": comment_id,
        "page": page,
        "nickname": nickname,
        "authorReply": bool(author_reply),
        "content": content,
        "time": created_at,
    }


def pending(page):
    cutoff = (datetime.now(SHANGHAI) - timedelta(minutes=OVERLAP_MINUTES)).isoformat(
        timespec="seconds"
    )
    with connect() as conn:
        rows = conn.execute(
            """
            SELECT * FROM comments
            WHERE page = ?
              AND (pushed = 0 OR pushed_at >= ?)
            ORDER BY created_at
            """,
            (page, cutoff),
        ).fetchall()
    return [to_public(row) for row in rows]


def pages_with_unpushed():
    with connect() as conn:
        rows = conn.execute(
            "SELECT DISTINCT page FROM comments WHERE pushed = 0 ORDER BY page"
        ).fetchall()
    return [row["page"] for row in rows]


def all_for_page(page):
    with connect() as conn:
        rows = conn.execute(
            "SELECT * FROM comments WHERE page = ? ORDER BY created_at",
            (page,),
        ).fetchall()
    return [to_public(row) for row in rows]


def mark_pushed(comment_ids):
    if not comment_ids:
        return
    stamped = now_iso()
    with connect() as conn:
        conn.executemany(
            "UPDATE comments SET pushed = 1, pushed_at = ? WHERE id = ? AND pushed = 0",
            [(stamped, comment_id) for comment_id in comment_ids],
        )


def unpushed_ids():
    with connect() as conn:
        rows = conn.execute("SELECT id FROM comments WHERE pushed = 0").fetchall()
    return [row["id"] for row in rows]


def has_unpushed_before(moment_iso):
    with connect() as conn:
        row = conn.execute(
            "SELECT 1 FROM comments WHERE pushed = 0 AND created_at <= ? LIMIT 1",
            (moment_iso,),
        ).fetchone()
    return row is not None
