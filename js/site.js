(function () {
  function escapeHtml(text) {
    return text
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function safeLinkHref(href) {
    if (!href || /[\s"'<>]/.test(href)) return "";
    if (/^[a-z][a-z0-9+.-]*:/i.test(href) && !/^https?:/i.test(href)) return "";
    return href;
  }

  function inline(text) {
    return escapeHtml(text)
      .replace(/\[([^\]\n]+)\]\(([^)\s]+)\)/g, function (_, label, href) {
        var safe = safeLinkHref(href);
        if (!safe) return label;
        var extra = /^https?:/i.test(safe) ? ' target="_blank" rel="noopener noreferrer"' : "";
        return '<a href="' + safe + '"' + extra + ">" + label + "</a>";
      })
      .replace(/\{([^{}|｜]+)[|｜]([^{}]+)\}/g, "<ruby>$1<rt>$2</rt></ruby>")
      .replace(/~~([^~]+)~~/g, "<del>$1</del>")
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");
  }

  function renderMarkdown(markdown) {
    var text = markdown.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").trim();
    if (!text) return "";

    return text.split("\n").map(function (line) {
      var trimmed = line.trim();
      if (!trimmed) return "";
      var heading = trimmed.match(/^(#{1,3})\s+(.+)$/);
      if (heading) {
        var tag = heading[1].length === 1 ? "h2" : "h3";
        return "<" + tag + ">" + inline(heading[2]) + "</" + tag + ">";
      }
      return "<p>" + inline(trimmed) + "</p>";
    }).join("\n");
  }

  function siblingMarkdown() {
    var name = location.pathname.split("/").pop() || "index.html";
    if (!/\.html?$/i.test(name)) name = "index.html";
    return name.replace(/\.html?$/i, ".md");
  }

  function initProgress() {
    var bar = document.querySelector(".reading-progress span");
    if (!bar) return function () {};

    var root = document.documentElement;

    function update() {
      var max = root.scrollHeight - window.innerHeight;
      var progress = max > 0 ? window.scrollY / max : 0;
      progress = Math.min(1, Math.max(0, progress));
      bar.style.width = (progress * 100).toFixed(2) + "%";
    }

    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return update;
  }

  function initChapter(updateProgress) {
    var slot = document.querySelector(".chapter-body");
    if (!slot) return;

    var src = slot.getAttribute("data-md") || siblingMarkdown();

    fetch(src)
      .then(function (response) {
        if (!response.ok) throw new Error("status " + response.status);
        return response.text();
      })
      .then(function (markdown) {
        slot.innerHTML = renderMarkdown(markdown);
        updateProgress();
      })
      .catch(function () {
        updateProgress();
      });
  }

  function initShelf() {
    var links = Array.prototype.map.call(
      document.querySelectorAll(".toc a[href]"),
      function (anchor) { return anchor.getAttribute("href"); }
    ).filter(Boolean);
    var note = document.querySelector("[data-chapter-count]");
    if (note) note.textContent = "共 " + links.length + " 章";

    var button = document.querySelector("[data-random]");
    if (!button || !links.length) return;
    button.addEventListener("click", function (event) {
      event.preventDefault();
      var pick = links[Math.floor(Math.random() * links.length)];
      location.href = pick;
    });
  }

  function articleTitle(anchor) {
    var title = anchor.querySelector("[data-title]") || anchor.querySelector("span");
    return (title ? title.textContent : anchor.textContent).replace(/\s+/g, " ").trim();
  }

  function safePageHref(href) {
    if (!href || /^(?:[a-z]+:|\/\/)/i.test(href)) return "";
    return href;
  }

  function fillPagerSlot(slot, href, title) {
    if (!slot) return;
    var label = slot.querySelector(".chapter-nav-label");
    var name = slot.querySelector("[data-prev-title], [data-next-title]");
    if (!href) {
      if (name) name.textContent = "没有了";
      return;
    }
    var link = document.createElement("a");
    link.setAttribute("href", href);
    if (label) link.appendChild(label);
    var caption = document.createElement("span");
    caption.textContent = title || href;
    link.appendChild(caption);
    slot.replaceWith(link);
  }

  function bindGroupToggle(button, list) {
    button.addEventListener("click", function () {
      var open = button.getAttribute("aria-expanded") !== "true";
      button.setAttribute("aria-expanded", open ? "true" : "false");
      list.hidden = !open;
    });
  }

  function initBlogTree() {
    var tree = document.querySelector("[data-blog-tree]");
    if (!tree) return;
    var rail = tree.closest(".blog-read");
    var railToggle = rail ? rail.querySelector(".blog-rail-toggle") : null;
    var body = tree.querySelector(".blog-tree-body");
    function setRailOpen(open) {
      railToggle.setAttribute("aria-expanded", open ? "true" : "false");
      railToggle.setAttribute("aria-label", open ? "收起导航" : "展开导航");
      var label = railToggle.querySelector(".kicker");
      if (label) label.textContent = open ? "收起导航" : "展开导航";
      body.hidden = !open;
      if (rail) {
        rail.classList.toggle("is-rail-open", open);
        rail.classList.toggle("is-rail-closed", !open);
      }
    }

    if (railToggle && body) {
      var narrow = window.matchMedia("(max-width: 1099px)").matches;
      setRailOpen(!narrow);
      railToggle.addEventListener("click", function () {
        setRailOpen(railToggle.getAttribute("aria-expanded") !== "true");
      });
    }
    Array.prototype.forEach.call(tree.querySelectorAll(".blog-tree-group"), function (group) {
      var button = group.querySelector(".blog-group-toggle");
      var list = group.querySelector(".blog-tree-list");
      if (button && list) bindGroupToggle(button, list);
    });

    var shelfUrl = new URL("../index.html", location.href);
    fetch(shelfUrl.href)
      .then(function (response) {
        if (!response.ok) throw new Error("status " + response.status);
        return response.text();
      })
      .then(function (html) {
        var doc = new DOMParser().parseFromString(html, "text/html");
        var works = Array.prototype.map.call(doc.querySelectorAll(".entry-list a[href]"), function (anchor) {
          var href = safePageHref(anchor.getAttribute("href"));
          if (!href) return null;
          var strong = anchor.querySelector("strong");
          return {
            title: (strong ? strong.textContent : anchor.textContent).replace(/\s+/g, " ").trim(),
            indexUrl: new URL(href, shelfUrl)
          };
        }).filter(Boolean);
        return Promise.all(works.map(function (work) {
          return fetch(work.indexUrl.href)
            .then(function (response) {
              if (!response.ok) throw new Error("status " + response.status);
              return response.text();
            })
            .then(function (pageHtml) {
              var page = new DOMParser().parseFromString(pageHtml, "text/html");
              work.chapters = Array.prototype.map.call(page.querySelectorAll(".toc a[href]"), function (anchor) {
                var href = safePageHref(anchor.getAttribute("href"));
                if (!href) return null;
                return { title: articleTitle(anchor), url: new URL(href, work.indexUrl) };
              }).filter(Boolean);
              return work;
            })
            .catch(function () {
              work.chapters = [];
              return work;
            });
        }));
      })
      .then(function (works) {
        var host = tree.querySelector(".blog-tree-groups");
        if (!host || !works.length) return;
        host.textContent = "";
        var hereWork = null;
        var hereIndex = -1;
        works.forEach(function (work) {
          var group = document.createElement("section");
          group.className = "blog-tree-group";
          var button = document.createElement("button");
          button.type = "button";
          button.className = "blog-group-toggle";
          button.setAttribute("aria-expanded", "true");
          var mark = document.createElement("span");
          mark.className = "blog-tree-mark";
          mark.setAttribute("aria-hidden", "true");
          var name = document.createElement("span");
          name.className = "blog-tree-title";
          name.textContent = work.title;
          button.appendChild(mark);
          button.appendChild(name);
          var list = document.createElement("ol");
          list.className = "blog-tree-list";
          work.chapters.forEach(function (chapter, index) {
            var item = document.createElement("li");
            var link = document.createElement("a");
            link.href = chapter.url.href;
            link.textContent = chapter.title;
            if (chapter.url.pathname === location.pathname) {
              link.setAttribute("aria-current", "page");
              hereWork = work;
              hereIndex = index;
            }
            item.appendChild(link);
            list.appendChild(item);
          });
          bindGroupToggle(button, list);
          group.appendChild(button);
          group.appendChild(list);
          host.appendChild(group);
        });
        var prev = hereWork && hereIndex > 0 ? hereWork.chapters[hereIndex - 1] : null;
        var next = hereWork && hereIndex >= 0 && hereIndex < hereWork.chapters.length - 1
          ? hereWork.chapters[hereIndex + 1]
          : null;
        fillPagerSlot(document.querySelector("[data-prev]"), prev ? prev.url.href : "", prev ? prev.title : "");
        fillPagerSlot(document.querySelector("[data-next]"), next ? next.url.href : "", next ? next.title : "");
      })
      .catch(function () {});
  }

  function hrefFromPage(url) {
    var target = url.pathname.split("/").filter(Boolean);
    var here = location.pathname.split("/").filter(Boolean);
    here.pop();
    var shared = 0;
    while (shared < here.length && shared < target.length && here[shared] === target[shared]) shared += 1;
    var parts = [];
    var up = here.length - shared;
    for (var i = 0; i < up; i += 1) parts.push("..");
    return (parts.concat(target.slice(shared)).join("/") || ".") + (url.hash || "");
  }

  function fetchShelfPosts(href) {
    var shelf = new URL(href, location.href);
    return fetch(shelf.href).then(function (response) {
      if (!response.ok) throw new Error("status " + response.status);
      return response.text();
    }).then(function (html) {
      var doc = new DOMParser().parseFromString(html, "text/html");
      function datedPost(node, href) {
        var time = node.querySelector("time[datetime]");
        if (!time) return null;
        var datetime = time.getAttribute("datetime") || "";
        if (!/^\d{4}-\d{2}-\d{2}$/.test(datetime)) return null;
        var titleNode = node.querySelector("[data-title]");
        var title = titleNode ? titleNode.textContent.replace(/\s+/g, " ").trim() : "";
        if (!title) {
          var img = node.querySelector("img");
          title = img ? (img.getAttribute("alt") || "").replace(/\s+/g, " ").trim() : "";
        }
        if (!title) return null;
        return {
          title: title,
          datetime: datetime,
          label: time.textContent.replace(/\s+/g, " ").trim() || datetime,
          href: href
        };
      }
      var posts = Array.prototype.map.call(doc.querySelectorAll(".toc a[href]"), function (anchor) {
        return datedPost(anchor, hrefFromPage(new URL(anchor.getAttribute("href"), shelf)));
      });
      Array.prototype.forEach.call(doc.querySelectorAll(".photo-grid figure[id]"), function (figure) {
        var target = new URL(shelf.href);
        target.hash = figure.id;
        var post = datedPost(figure, hrefFromPage(target));
        var img = figure.querySelector("img");
        if (post && img && img.getAttribute("src")) {
          post.image = hrefFromPage(new URL(img.getAttribute("src"), shelf));
          post.alt = img.getAttribute("alt") || post.title;
        }
        posts.push(post);
      });
      return posts.filter(Boolean);
    }).catch(function () {
      return [];
    });
  }

  function initLatest() {
    var list = document.querySelector("[data-latest]");
    if (!list) return;
    var empty = document.querySelector("[data-latest-empty]");
    var shelves = Array.prototype.map.call(
      document.querySelectorAll(".entry-list a[href]"),
      function (anchor) { return anchor.getAttribute("href"); }
    ).filter(Boolean);

    Promise.all(shelves.map(fetchShelfPosts)).then(function (groups) {
      var posts = [];
      groups.forEach(function (group) { posts = posts.concat(group); });
      posts.sort(function (a, b) {
        if (a.datetime === b.datetime) return 0;
        return a.datetime < b.datetime ? 1 : -1;
      });
      posts = posts.slice(0, 5);
      if (!posts.length) {
        if (empty) empty.hidden = false;
        return;
      }
      posts.forEach(function (post) {
        var item = document.createElement("li");
        var link = document.createElement("a");
        var time = document.createElement("time");
        link.href = post.href;
        time.dateTime = post.datetime;
        time.textContent = post.label;
        if (post.image) {
          var img = document.createElement("img");
          img.src = cdnUrl(post.image);
          img.alt = post.alt || "";
          link.appendChild(img);
        } else {
          var title = document.createElement("span");
          title.textContent = post.title;
          link.appendChild(title);
        }
        link.appendChild(time);
        item.appendChild(link);
        list.appendChild(item);
      });
    }).catch(function () {
      if (empty) empty.hidden = false;
    });
  }

  var imageCdn = "https://cdn.jsdelivr.net/gh/kusunoki-riko/kusunoki-riko.github.io@master";

  function cdnUrl(url) {
    if (!url || location.hostname !== "kusunoki-riko.github.io") return url;
    var absolute = new URL(url, location.href);
    if (absolute.hostname !== "kusunoki-riko.github.io") return url;
    if (!/\.(?:png|jpe?g|webp|gif|avif)$/i.test(absolute.pathname)) return url;
    return imageCdn + absolute.pathname;
  }

  function rewriteCssImages(rules) {
    Array.prototype.forEach.call(rules, function (rule) {
      if (rule.cssRules) rewriteCssImages(rule.cssRules);
      if (!rule.style || !rule.style.backgroundImage || rule.style.backgroundImage.indexOf("url(") === -1) return;
      rule.style.backgroundImage = rule.style.backgroundImage.replace(/url\((['"]?)([^'")]+)\1\)/g, function (_, quote, src) {
        return "url(\"" + cdnUrl(src) + "\")";
      });
    });
  }

  function cdnSrcset(srcset) {
    return srcset.split(",").map(function (entry) {
      var parts = entry.trim().split(/\s+/);
      if (!parts[0]) return entry;
      parts[0] = cdnUrl(parts[0]);
      return parts.join(" ");
    }).join(", ");
  }

  function initImageCdn() {
    if (location.hostname !== "kusunoki-riko.github.io") return;
    Array.prototype.forEach.call(document.images, function (img) {
      var srcset = img.getAttribute("srcset");
      if (srcset) img.setAttribute("srcset", cdnSrcset(srcset));
      var src = img.getAttribute("src");
      if (src) img.src = cdnUrl(src);
    });
    Array.prototype.forEach.call(document.querySelectorAll("picture source[srcset]"), function (source) {
      var srcset = source.getAttribute("srcset");
      if (srcset) source.setAttribute("srcset", cdnSrcset(srcset));
    });
    Array.prototype.forEach.call(document.styleSheets, function (sheet) {
      try {
        if (sheet.cssRules) rewriteCssImages(sheet.cssRules);
      } catch (error) {}
    });
  }

  function initLightbox() {
    var grid = document.querySelector(".photo-grid");
    if (!grid) return;
    var dialog = document.createElement("dialog");
    var close = document.createElement("button");
    var img = document.createElement("img");
    dialog.className = "photo-lightbox";
    close.type = "button";
    close.className = "photo-lightbox-close";
    close.setAttribute("aria-label", "关闭");
    close.textContent = "×";
    dialog.appendChild(img);
    dialog.appendChild(close);
    document.body.appendChild(dialog);

    grid.addEventListener("click", function (event) {
      var source = event.target.closest(".photo-grid img");
      if (!source) return;
      img.src = source.currentSrc || source.src;
      img.alt = source.alt || "";
      dialog.showModal();
    });

    close.addEventListener("click", function () {
      dialog.close();
    });
    dialog.addEventListener("click", function (event) {
      if (event.target === dialog) dialog.close();
    });
  }

  function isMobileDevice() {
    if (/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|HarmonyOS|Mobile/i.test(navigator.userAgent)) {
      return true;
    }
    return Boolean(window.matchMedia && window.matchMedia("(hover: none) and (pointer: coarse)").matches);
  }

  function fallbackCopyText(text) {
    var area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.top = "-9999px";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    area.setSelectionRange(0, area.value.length);
    var ok = false;
    try {
      ok = document.execCommand("copy");
    } catch (error) {
      ok = false;
    }
    area.remove();
    return ok;
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(function () {
        return true;
      }).catch(function () {
        return fallbackCopyText(text);
      });
    }
    return Promise.resolve(fallbackCopyText(text));
  }

  var toastNode = null;
  var toastTimer = 0;

  function showToast(message) {
    if (!toastNode) {
      toastNode = document.createElement("div");
      toastNode.className = "site-toast";
      toastNode.setAttribute("role", "status");
      toastNode.setAttribute("aria-live", "polite");
    }
    var host = document.querySelector("dialog[open]") || document.body;
    if (toastNode.parentNode !== host) host.appendChild(toastNode);
    toastNode.textContent = message;
    toastNode.classList.remove("is-visible");
    void toastNode.offsetWidth;
    toastNode.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toastNode.classList.remove("is-visible");
    }, 2400);
  }

  function initQqCard() {
    var link = document.querySelector("[data-qq]");
    if (!link) return;
    var qq = link.getAttribute("data-qq") || "";
    var qrPath = link.getAttribute("data-qq-qr") || "";
    var shortHref = link.getAttribute("href") || "";
    var dialog = null;

    function openQrDialog() {
      if (!dialog) {
        dialog = document.createElement("dialog");
        dialog.className = "qr-dialog";
        dialog.setAttribute("aria-labelledby", "qq-qr-title");

        var card = document.createElement("div");
        card.className = "qr-dialog-card";

        var close = document.createElement("button");
        close.type = "button";
        close.className = "photo-lightbox-close";
        close.setAttribute("aria-label", "关闭");
        close.textContent = "×";

        var kicker = document.createElement("p");
        kicker.className = "kicker";
        kicker.textContent = "QQ";

        var title = document.createElement("h3");
        title.id = "qq-qr-title";
        title.className = "qr-dialog-title";
        title.textContent = "扫码添加 QQ";

        var img = document.createElement("img");
        img.className = "qr-dialog-img";
        img.src = cdnUrl(qrPath);
        img.alt = "QQ 二维码";
        img.width = 240;
        img.height = 240;

        var note = document.createElement("p");
        note.className = "qr-dialog-note";
        note.textContent = "QQ 号：" + qq;

        var actions = document.createElement("div");
        actions.className = "qr-dialog-actions";

        var copyBtn = document.createElement("button");
        copyBtn.type = "button";
        copyBtn.className = "btn btn-primary";
        copyBtn.textContent = "复制 QQ 号";
        copyBtn.addEventListener("click", function () {
          copyText(qq).then(function (ok) {
            showToast(ok ? "已复制 QQ 号：" + qq : "请手动复制 QQ 号：" + qq);
          });
        });

        actions.appendChild(copyBtn);

        if (shortHref) {
          var openLink = document.createElement("a");
          openLink.className = "btn btn-ghost";
          openLink.href = shortHref;
          openLink.target = "_blank";
          openLink.rel = "noopener noreferrer";
          openLink.textContent = "打开短链";
          actions.appendChild(openLink);
        }

        card.appendChild(close);
        card.appendChild(kicker);
        card.appendChild(title);
        card.appendChild(img);
        card.appendChild(note);
        card.appendChild(actions);
        dialog.appendChild(card);
        document.body.appendChild(dialog);

        close.addEventListener("click", function () {
          dialog.close();
        });
        dialog.addEventListener("click", function (event) {
          if (event.target === dialog) dialog.close();
        });
      }
      dialog.showModal();
    }

    link.addEventListener("click", function (event) {
      if (isMobileDevice()) {
        copyText(qq).then(function (ok) {
          showToast(ok ? "已复制 QQ 号：" + qq : "QQ 号：" + qq);
        });
        return;
      }
      if (!qrPath) return;
      event.preventDefault();
      openQrDialog();
    });
  }

  var COMMENT_API_PUBLIC = "https://comment.kusunoki.cc";
  var COMMENT_NICK_KEY = "kusunoki-comment-nickname";

  function commentApiBase() {
    var host = location.hostname;
    if (host === "127.0.0.1" || host === "localhost") return "http://127.0.0.1:8787";
    return COMMENT_API_PUBLIC;
  }

  function commentText(value) {
    return typeof value === "string" ? value : "";
  }

  function formatCommentTime(iso) {
    var match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(commentText(iso));
    if (!match) return commentText(iso);
    return match[1] + "." + match[2] + "." + match[3] + " " + match[4] + ":" + match[5];
  }

  function initComments() {
    var root = document.querySelector("[data-comments]");
    if (!root) return;
    var page = location.pathname;
    if (page.charAt(page.length - 1) === "/") page += "index.html";
    if (!/\.html$/.test(page) || page.indexOf("..") !== -1) return;

    var kicker = document.createElement("p");
    var heading = document.createElement("h2");
    var list = document.createElement("ol");
    var empty = document.createElement("p");
    var slot = document.createElement("div");
    kicker.className = "kicker";
    kicker.textContent = "Notes";
    heading.id = "comments-title";
    heading.textContent = "留言";
    list.className = "comment-list";
    empty.className = "comments-note";
    empty.textContent = "还没有留言。";
    root.setAttribute("aria-labelledby", "comments-title");
    root.appendChild(kicker);
    root.appendChild(heading);
    root.appendChild(list);
    root.appendChild(empty);
    root.appendChild(slot);

    var comments = [];

    function draw() {
      list.textContent = "";
      comments.forEach(function (item) {
        var li = document.createElement("li");
        var meta = document.createElement("div");
        var name = document.createElement("strong");
        var time = document.createElement("time");
        var body = document.createElement("p");
        meta.className = "comment-meta";
        name.textContent = commentText(item.nickname) || "匿名";
        meta.appendChild(name);
        if (item.authorReply) {
          var badge = document.createElement("span");
          badge.className = "comment-author";
          badge.textContent = "作者";
          meta.appendChild(badge);
        }
        time.dateTime = commentText(item.time);
        time.textContent = formatCommentTime(item.time);
        meta.appendChild(time);
        body.textContent = commentText(item.content);
        li.appendChild(meta);
        li.appendChild(body);
        list.appendChild(li);
      });
      empty.hidden = comments.length > 0;
    }

    function showDown() {
      slot.textContent = "";
      var note = document.createElement("p");
      note.className = "comments-note";
      note.textContent = "此功能暂不可用哦";
      slot.appendChild(note);
    }

    function showForm() {
      var form = document.createElement("form");
      var name = document.createElement("input");
      var body = document.createElement("textarea");
      var row = document.createElement("div");
      var count = document.createElement("span");
      var button = document.createElement("button");
      var status = document.createElement("p");
      form.className = "comments-form";
      name.name = "nickname";
      name.maxLength = 80;
      name.required = true;
      name.placeholder = "昵称";
      name.setAttribute("aria-label", "昵称");
      try {
        var savedNick = localStorage.getItem(COMMENT_NICK_KEY);
        if (savedNick) name.value = savedNick;
      } catch (e) {}
      body.name = "content";
      body.maxLength = 300;
      body.required = true;
      body.placeholder = "纯文字，最多 300 字";
      body.setAttribute("aria-label", "留言");
      row.className = "comments-row";
      count.className = "comments-count";
      count.textContent = "0 / 300";
      button.className = "btn btn-primary";
      button.type = "submit";
      button.textContent = "写下";
      status.className = "comments-note";
      status.hidden = true;
      row.appendChild(count);
      row.appendChild(button);
      form.appendChild(name);
      form.appendChild(body);
      form.appendChild(row);
      form.appendChild(status);
      body.addEventListener("input", function () {
        count.textContent = body.value.length + " / 300";
      });
      form.addEventListener("submit", function (event) {
        event.preventDefault();
        status.hidden = true;
        button.disabled = true;
        fetch(commentApiBase() + "/api/comments", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            page: page,
            nickname: name.value,
            content: body.value
          })
        }).then(function (response) {
          return response.json().then(function (data) {
            if (!response.ok || !data.comment) throw new Error("save");
            return data.comment;
          });
        }).then(function (comment) {
          comments.push(comment);
          try {
            localStorage.setItem(COMMENT_NICK_KEY, name.value);
          } catch (e) {}
          body.value = "";
          count.textContent = "0 / 300";
          draw();
        }).catch(function () {
          status.textContent = "没能存上，再试一次。";
          status.hidden = false;
        }).then(function () {
          button.disabled = false;
        });
      });
      slot.textContent = "";
      slot.appendChild(form);
    }

    var base = commentApiBase();
    if (!base) {
      draw();
      showDown();
      return;
    }
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, 4000);
    fetch(base + "/api/comments?page=" + encodeURIComponent(page), {
      cache: "no-store",
      signal: controller.signal
    }).then(function (response) {
      if (!response.ok) throw new Error("down");
      return response.json();
    }).then(function (data) {
      comments = Array.isArray(data.comments) ? data.comments : [];
      draw();
      showForm();
    }).catch(function () {
      draw();
      showDown();
    }).then(function () {
      clearTimeout(timer);
    });
  }

  function init() {
    initImageCdn();
    var updateProgress = initProgress();
    initChapter(updateProgress);
    initShelf();
    initBlogTree();
    initLatest();
    initLightbox();
    initQqCard();
    initComments();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
