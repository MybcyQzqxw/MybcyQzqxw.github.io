(function () {
  // Supabase 项目配置（anon key 是公开密钥，安全性由数据库 RLS 策略保证，见 supabase/comments.sql）
  var SUPABASE_URL = "https://gdbmcjvybwimglylsvgr.supabase.co";
  var SUPABASE_ANON_KEY = "sb_publishable_XQk_Cq07uSujA-egAIRJpw_CC0FkFpQ";

  var TABLE = "comments";
  var NAME_MAX = 20;
  var CONTENT_MAX = 500;
  var COOLDOWN_MS = 30000;
  var COOLDOWN_KEY = "kr-comment-last";

  var modal = null;

  function configured() {
    return !!(SUPABASE_URL && SUPABASE_ANON_KEY);
  }

  function postPath() {
    try {
      return decodeURIComponent(location.pathname).replace(/index\.html$/, "");
    } catch (e) {
      return location.pathname;
    }
  }

  function api(query, options) {
    options = options || {};
    var headers = { apikey: SUPABASE_ANON_KEY, "Content-Type": "application/json" };
    // 旧版 anon key 是 JWT，需要 Authorization；新版 sb_publishable_ 密钥只能放在 apikey 里
    if (SUPABASE_ANON_KEY.indexOf("sb_") !== 0) headers.Authorization = "Bearer " + SUPABASE_ANON_KEY;
    options.headers = Object.assign(headers, options.headers);
    return fetch(SUPABASE_URL.replace(/\/$/, "") + "/rest/v1/" + TABLE + query, options);
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function formatTime(iso) {
    var d = new Date(iso);
    if (isNaN(d)) return "";
    var p = function (n) {
      return String(n).padStart(2, "0");
    };
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + " " + p(d.getHours()) + ":" + p(d.getMinutes());
  }

  function buildModal() {
    var root = el("div", "kr-modal");
    root.id = "kr-comment-modal";

    var bg = el("div", "kr-modal-bg");
    bg.addEventListener("click", closeModal);

    var content = el("div", "kr-modal-content");

    var header = el("div", "kr-modal-header");
    var icon = el("div", "kr-modal-icon");
    icon.innerHTML = '<i class="fa fa-comment"></i>';
    var title = el("div", "kr-modal-title", "评论");
    var close = el("button", "kr-modal-close");
    close.type = "button";
    close.innerHTML = '<i class="fa fa-times-circle"></i>';
    close.addEventListener("click", closeModal);
    header.append(icon, title, close);

    var body = el("div", "kr-modal-body");

    var form = el("form", "kr-comment-form");
    form.autocomplete = "off";

    var name = el("input", "kr-comment-name");
    name.type = "text";
    name.name = "name";
    name.maxLength = NAME_MAX;
    name.placeholder = "昵称（可留空，默认匿名）";

    var text = el("textarea", "kr-comment-content");
    text.name = "content";
    text.maxLength = CONTENT_MAX;
    text.rows = 4;
    text.placeholder = "写下你的评论…";

    // 蜜罐字段：真人不会填写，机器人通常会
    var trap = el("input", "kr-comment-trap");
    trap.type = "text";
    trap.name = "website";
    trap.tabIndex = -1;
    trap.setAttribute("aria-hidden", "true");

    var status = el("div", "kr-comment-status");
    var submit = el("button", "kr-comment-submit", "发表评论");
    submit.type = "submit";

    form.append(name, text, trap, status, submit);

    body.append(form);
    content.append(header, body);
    root.append(bg, content);
    document.body.appendChild(root);

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      submitComment(form, status, submit);
    });

    return root;
  }

  function setStatus(status, message, isError) {
    status.textContent = message || "";
    status.classList.toggle("error", !!isError);
  }

  function renderList(section, rows, failed) {
    var list = section.querySelector(".kr-comment-list");
    var count = section.querySelector(".kr-comments-count");
    list.textContent = "";
    count.textContent = failed ? "" : "（" + rows.length + "）";
    if (failed) {
      list.appendChild(el("div", "kr-comment-empty", "评论加载失败，请稍后再试"));
      return;
    }
    if (!rows.length) {
      list.appendChild(el("div", "kr-comment-empty", "还没有评论，来抢沙发吧"));
      return;
    }
    rows.forEach(function (row) {
      var item = el("div", "kr-comment-item");
      var meta = el("div", "kr-comment-meta");
      meta.append(el("span", "kr-comment-author", row.name || "匿名"), el("span", "kr-comment-time", formatTime(row.created_at)));
      item.append(meta, el("div", "kr-comment-text", row.content));
      list.appendChild(item);
    });
  }

  function loadComments() {
    var section = document.getElementById("kr-comments");
    if (!section) return;
    if (!configured()) {
      renderList(section, [], true);
      return;
    }
    var path = postPath();
    api("?select=name,content,created_at&order=created_at.desc&limit=100&post_path=eq." + encodeURIComponent(path))
      .then(function (res) {
        if (!res.ok) throw new Error(res.status);
        return res.json();
      })
      .then(function (rows) {
        // 请求期间可能已经切换到别的页面
        if (section.isConnected && postPath() === path) renderList(section, rows, false);
      })
      .catch(function () {
        if (section.isConnected) renderList(section, [], true);
      });
  }

  function submitComment(form, status, submit) {
    if (form.website.value) return;

    var name = form.name.value.trim() || "匿名";
    var content = form.content.value.trim();

    if (!content) {
      setStatus(status, "请输入评论内容", true);
      return;
    }
    if (!configured()) {
      setStatus(status, "评论服务尚未配置", true);
      return;
    }
    var last = Number(localStorage.getItem(COOLDOWN_KEY) || 0);
    if (Date.now() - last < COOLDOWN_MS) {
      setStatus(status, "发表太频繁了，请稍后再试", true);
      return;
    }

    submit.disabled = true;
    setStatus(status, "发表中…");
    api("", {
      method: "POST",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({ post_path: postPath(), name: name.slice(0, NAME_MAX), content: content.slice(0, CONTENT_MAX) }),
    })
      .then(function (res) {
        if (!res.ok) throw new Error(res.status);
        localStorage.setItem(COOLDOWN_KEY, String(Date.now()));
        form.content.value = "";
        setStatus(status, "发表成功，感谢你的评论！");
        loadComments();
      })
      .catch(function () {
        setStatus(status, "发表失败，请稍后再试", true);
      })
      .then(function () {
        submit.disabled = false;
      });
  }

  function openModal() {
    if (!modal || !modal.isConnected) modal = buildModal();
    setStatus(modal.querySelector(".kr-comment-status"), "");
    modal.classList.add("show");
    setTimeout(function () {
      modal.classList.add("active");
    }, 1);
  }

  function closeModal() {
    if (!modal) return;
    modal.classList.remove("active");
    setTimeout(function () {
      modal.classList.remove("show");
    }, 300);
  }

  function injectButton() {
    var actions = document.getElementById("post-actions");
    if (!actions || actions.querySelector("a.comment")) return;
    var btn = el("a", "comment");
    btn.href = "javascript:;";
    btn.innerHTML = '<i class="fa fa-comment"></i> 评论';
    btn.addEventListener("click", openModal);
    actions.appendChild(btn);
  }

  function injectSection() {
    var article = document.querySelector("article");
    if (!document.getElementById("post-actions") || !article || article.querySelector("#kr-comments")) return;
    var section = el("section", "kr-comments");
    section.id = "kr-comments";
    var title = el("h3", "kr-comments-title", "评论");
    title.appendChild(el("span", "kr-comments-count"));
    section.append(title, el("div", "kr-comment-list", ""));
    section.querySelector(".kr-comment-list").appendChild(el("div", "kr-comment-empty", "加载中…"));
    article.appendChild(section);
    loadComments();
  }

  function injectAll() {
    injectButton();
    injectSection();
  }

  // 站点使用 PJAX 切换页面，需要持续监听 DOM 变化
  new MutationObserver(injectAll).observe(document.documentElement, { childList: true, subtree: true });
  injectAll();

  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && modal && modal.classList.contains("active")) closeModal();
  });
})();
