# 把还没打标的留言写成网页能读的 JSON。
# 确认要公开到 GitHub 时再加 --push。推成功之后才打标。

import argparse
import json
import subprocess
import sys
from pathlib import Path

import db

REPO = Path(__file__).resolve().parent.parent


def json_path(page):
    relative = page.lstrip("/")
    if relative.endswith(".html"):
        relative = relative[:-5] + ".json"
    return REPO / "comments" / relative


def write_pages(pages):
    written = []
    for page in pages:
        path = json_path(page)
        path.parent.mkdir(parents=True, exist_ok=True)
        comments = db.all_for_page(page)
        path.write_text(
            json.dumps(comments, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
        written.append(path)
    return written


class GitError(RuntimeError):
    pass


def git(*args):
    result = subprocess.run(
        ["git", *args],
        cwd=REPO,
        check=False,
        capture_output=True,
        text=True,
        encoding="utf-8",
    )
    if result.returncode != 0:
        message = (result.stderr or result.stdout or "git 失败").strip()
        raise GitError(message)
    return result.stdout


def publish(do_push):
    pages = db.pages_with_unpushed()
    if not pages:
        print("没有待推送的留言。")
        return 0
    ids = db.unpushed_ids()
    written = write_pages(pages)
    if not do_push:
        print("已写入 JSON，还没提交，也还没打标。")
        for path in written:
            print(path)
        print("要马上公开：python comment-server/push.py --push")
        return 0
    git("add", "--", *[str(path.relative_to(REPO)).replace("\\", "/") for path in written])
    git("commit", "-m", "上传留言。")
    git("push", "origin", "HEAD")
    db.mark_pushed(ids)
    print("已推送并打标 %s 条。" % len(ids))
    return 0


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--push", action="store_true", help="提交并推送，成功后才打标")
    args = parser.parse_args()
    try:
        return publish(args.push)
    except GitError as exc:
        print(exc, file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
