const PAGE_RE = /^\/(?:readme\.html|(?:writing|links)\/[A-Za-z0-9_./-]+\.html)$/;
const NICK_LIMIT = 20;
const CONTENT_LIMIT = 300;

function validPage(page) {
  return typeof page === "string" && !page.includes("..") && PAGE_RE.test(page);
}

function cleanNickname(value) {
  if (typeof value !== "string") return null;
  const text = value.trim().replace(/\s+/g, " ");
  if (!text || text.length > NICK_LIMIT) return null;
  if ([...text].some((char) => char.charCodeAt(0) < 32)) return null;
  return text;
}

function resolveSpeaker(value, token) {
  if (typeof value !== "string") return null;
  const raw = value.trim();
  if (!raw || [...raw].some((char) => char.charCodeAt(0) < 32)) return null;
  if (token && raw === token) return { nickname: "楠理子", authorReply: true };
  const nickname = cleanNickname(raw);
  if (!nickname) return null;
  return { nickname, authorReply: false };
}

function cleanContent(value) {
  if (typeof value !== "string") return null;
  const text = value.replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
  if (!text || text.length > CONTENT_LIMIT) return null;
  for (const char of text) {
    if (char.charCodeAt(0) < 32 && char !== "\n") return null;
  }
  if ((text.match(/\n/g) || []).length > 8) return null;
  return text;
}

function originOk(origin) {
  if (!origin) return false;
  if (origin === "https://kusunoki-riko.github.io") return true;
  if (origin === "https://riko.kusunoki.cc") return true;
  if (origin.startsWith("http://127.0.0.1:")) return true;
  if (origin.startsWith("http://localhost:")) return true;
  return false;
}

function nowIso() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const pick = (type) => parts.find((part) => part.type === type).value;
  const hour = pick("hour") === "24" ? "00" : pick("hour");
  return `${pick("year")}-${pick("month")}-${pick("day")}T${hour}:${pick("minute")}:${pick("second")}+08:00`;
}

function toPublic(row) {
  return {
    id: row.id,
    page: row.page,
    nickname: row.nickname,
    authorReply: row.author_reply === 1,
    content: row.content,
    time: row.created_at,
  };
}

function json(request, status, payload) {
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  };
  const origin = request.headers.get("Origin");
  if (originOk(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers.Vary = "Origin";
  }
  return new Response(JSON.stringify(payload), { status, headers });
}

function preflight(request) {
  const headers = { "Content-Length": "0" };
  const origin = request.headers.get("Origin");
  if (originOk(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS";
    headers["Access-Control-Allow-Headers"] = "Content-Type";
    headers.Vary = "Origin";
  }
  return new Response(null, { status: 204, headers });
}

async function listComments(env, page) {
  const result = await env.DB.prepare(
    "SELECT id, page, nickname, content, created_at, author_reply FROM comments WHERE page = ? ORDER BY created_at"
  ).bind(page).all();
  return (result.results || []).map(toPublic);
}

async function insertComment(env, page, nickname, content, authorReply) {
  const comment = {
    id: crypto.randomUUID(),
    page,
    nickname,
    content,
    time: nowIso(),
    authorReply,
  };
  await env.DB.prepare(
    "INSERT INTO comments (id, page, nickname, content, created_at, author_reply) VALUES (?, ?, ?, ?, ?, ?)"
  ).bind(comment.id, page, nickname, content, comment.time, authorReply ? 1 : 0).run();
  return comment;
}

function pageFromUrl(url) {
  return url.searchParams.get("page") || "";
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") return preflight(request);
    const url = new URL(request.url);
    const path = url.pathname;

    if (request.method === "GET" && path === "/api/health") {
      return json(request, 200, { ok: true });
    }

    if (request.method === "GET" && (path === "/api/comments" || path === "/api/pending")) {
      const page = pageFromUrl(url);
      if (!validPage(page)) return json(request, 400, { ok: false, error: "页面不对" });
      const comments = await listComments(env, page);
      return json(request, 200, { ok: true, comments });
    }

    if (request.method === "POST" && path === "/api/comments") {
      let payload;
      try {
        payload = await request.json();
      } catch {
        return json(request, 400, { ok: false, error: "读不懂" });
      }
      const page = validPage(payload && payload.page) ? payload.page : null;
      const speaker = resolveSpeaker(payload && payload.nickname, env.AUTHOR_TOKEN || "");
      const content = cleanContent(payload && payload.content);
      if (!page || !speaker || !content) {
        return json(request, 400, { ok: false, error: "昵称 1 到 20 字，留言 1 到 300 字" });
      }
      const comment = await insertComment(env, page, speaker.nickname, content, speaker.authorReply);
      return json(request, 201, { ok: true, comment });
    }

    return json(request, 404, { ok: false, error: "没有这个接口" });
  },
};
