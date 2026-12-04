# 只听本机。外面要进来，走反向穿透指到这个端口。

import json
import re
import sys
import threading
import time
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import db
import push

HOST = "127.0.0.1"
PORT = 8787
PUSH_HOUR = 21
PUSH_MINUTE = 0
PAGE_RE = re.compile(r"^/(?:readme\.html|(?:writing|links)/[A-Za-z0-9_./-]+\.html)$")
LOCK = threading.Lock()


def valid_page(page):
    return isinstance(page, str) and ".." not in page and PAGE_RE.match(page) is not None


def clean_nickname(value):
    if not isinstance(value, str):
        return None
    text = " ".join(value.split())
    if not text or len(text) > db.NICK_LIMIT:
        return None
    if any(ord(char) < 32 for char in text):
        return None
    return text


def clean_content(value):
    if not isinstance(value, str):
        return None
    text = value.replace("\r\n", "\n").replace("\r", "\n").strip()
    if not text or len(text) > db.CONTENT_LIMIT:
        return None
    for char in text:
        if ord(char) < 32 and char != "\n":
            return None
    if text.count("\n") > 8:
        return None
    return text


def origin_ok(origin):
    if not origin:
        return False
    if origin in ("https://kusunoki-riko.github.io",):
        return True
    if origin.startswith("http://127.0.0.1:") or origin.startswith("http://localhost:"):
        return True
    return False


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *args):
        sys.stderr.write("%s - %s\n" % (self.address_string(), fmt % args))

    def end_json(self, status, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        origin = self.headers.get("Origin")
        if origin_ok(origin):
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        origin = self.headers.get("Origin")
        self.send_response(204)
        self.send_header("Content-Length", "0")
        if origin_ok(origin):
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type")
            self.send_header("Vary", "Origin")
        self.end_headers()

    def do_GET(self):
        path = self.path.split("?", 1)[0]
        if path == "/api/health":
            self.end_json(200, {"ok": True})
            return
        if path == "/api/pending":
            query = self.path.split("?", 1)[1] if "?" in self.path else ""
            page = ""
            for part in query.split("&"):
                if part.startswith("page="):
                    from urllib.parse import unquote
                    page = unquote(part[5:])
            if not valid_page(page):
                self.end_json(400, {"ok": False, "error": "页面不对"})
                return
            with LOCK:
                comments = db.pending(page)
            self.end_json(200, {"ok": True, "comments": comments})
            return
        self.end_json(404, {"ok": False, "error": "没有这个接口"})

    def do_POST(self):
        if self.path.split("?", 1)[0] != "/api/comments":
            self.end_json(404, {"ok": False, "error": "没有这个接口"})
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            length = 0
        if length <= 0 or length > 8192:
            self.end_json(400, {"ok": False, "error": "内容太长"})
            return
        try:
            payload = json.loads(self.rfile.read(length).decode("utf-8"))
        except (UnicodeError, json.JSONDecodeError):
            self.end_json(400, {"ok": False, "error": "读不懂"})
            return
        page = payload.get("page") if isinstance(payload, dict) else None
        nickname = clean_nickname(payload.get("nickname") if isinstance(payload, dict) else None)
        content = clean_content(payload.get("content") if isinstance(payload, dict) else None)
        if not valid_page(page) or nickname is None or content is None:
            self.end_json(400, {"ok": False, "error": "昵称 1 到 20 字，留言 1 到 300 字"})
            return
        with LOCK:
            comment = db.insert(page, nickname, content, author_reply=False)
        self.end_json(201, {"ok": True, "comment": comment})


def push_due(now, done_on):
    if done_on == now.date():
        return False
    return (now.hour, now.minute) >= (PUSH_HOUR, PUSH_MINUTE)


def push_loop():
    done_on = None
    while True:
        now = datetime.now(db.SHANGHAI)
        if push_due(now, done_on):
            try:
                if push.publish(True) == 0:
                    done_on = now.date()
                    time.sleep(30)
                    continue
            except Exception as exc:
                print("今天的留言没推上去：%s" % exc, file=sys.stderr)
            time.sleep(15 * 60)
            continue
        time.sleep(30)


def main():
    db.connect().close()
    threading.Thread(target=push_loop, name="comment-push", daemon=True).start()
    server = ThreadingHTTPServer((HOST, PORT), Handler)
    print("留言服务在 http://%s:%s" % (HOST, PORT), flush=True)
    print("服务开着时，每天 %02d:%02d 推送还没打标的留言。" % (PUSH_HOUR, PUSH_MINUTE), flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
