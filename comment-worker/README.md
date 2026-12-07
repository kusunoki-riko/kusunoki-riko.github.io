# 留言的 Cloudflare Worker

网页仍放在 GitHub Pages。留言存在 Cloudflare D1 里，不经过自己的电脑。

访客调用 `POST /api/comments`。昵称最多 20 字。昵称若与 `AUTHOR_TOKEN` 完全相同，这条会存成昵称「楠理子」的作者发言，密钥本身不写入数据库。不再读取 `Authorization`。

允许的来源：`https://kusunoki-riko.github.io`、`https://riko.kusunoki.cc`，以及本机的 `127.0.0.1` 和 `localhost`。

## 部署

在这个目录执行。登录用浏览器里已经打开的 Cloudflare 账号。

```bash
npx wrangler login
npx wrangler d1 create comments
```

把命令打印的 `database_id` 填进 `wrangler.toml`，替换那行占位文字。然后建表、放密钥、部署：

```bash
npx wrangler d1 execute comments --remote --file=schema.sql
npx wrangler secret put AUTHOR_TOKEN
npx wrangler deploy
```

`AUTHOR_TOKEN` 自己定一串长密码。它只存在 Cloudflare，不要写进仓库，也不要写进网页。

部署完成后，地址是 `https://kusunoki-comments.kusunoki-riko-7456.workers.dev`。网页里的 `COMMENT_API_PUBLIC` 指向它。

作者发言时，昵称一栏填密钥，不要放进网页文件：

```bash
curl -X POST https://kusunoki-comments.kusunoki-riko-7456.workers.dev/api/comments ^
  -H "Content-Type: application/json" ^
  -d "{\"page\":\"/readme.html\",\"nickname\":\"你的密钥\",\"content\":\"回复\"}"
```

存下来的昵称是「楠理子」。
