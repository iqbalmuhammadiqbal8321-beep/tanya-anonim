(function () {
  "use strict";

  // URL publik aplikasi web (GitHub Pages) untuk tautan yang dibagikan.
  var BASE_URL = "https://iqbalmuhammadiqbal8321-beep.github.io/tanya-anonim/";
  // Penyimpanan daring sederhana tanpa akun.
  var API = "https://textdb.online";
  var BOX_PREFIX = "ta1_";
  var STORAGE_KEY = "tanya_anon_v2";
  var MAX_MESSAGES = 300;

  // Kata kasar yang disamarkan di kotak masuk.
  var BAD_WORDS = ["anjing", "bangsat", "babi", "kontol", "memek", "ngentot", "tolol", "goblok", "brengsek"];

  var state = load();
  var senderBoxId = null;

  function load() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem("tanya_anon_v1");
      if (raw) {
        var s = JSON.parse(raw);
        return { profile: s.profile || null, meta: s.meta || {}, messages: s.messages || [] };
      }
    } catch (e) {}
    return { profile: null, meta: {}, messages: [] };
  }

  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) {}
  }

  function $(id) { return document.getElementById(id); }

  function show(id) {
    ["screen-onboarding", "screen-inbox", "screen-compose"].forEach(function (s) {
      $(s).classList.toggle("hidden", s !== id);
    });
  }

  function escapeHtml(text) {
    return String(text).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function maskBadWords(text) {
    var out = text;
    BAD_WORDS.forEach(function (w) {
      var re = new RegExp(w, "gi");
      out = out.replace(re, function (m) { return m[0] + "*".repeat(m.length - 1); });
    });
    return out;
  }

  function formatTime(ts) {
    var d = new Date(ts);
    var now = new Date();
    var time = d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
    if (d.toDateString() === now.toDateString()) return time;
    return d.toLocaleDateString("id-ID", { day: "numeric", month: "short" }) + " " + time;
  }

  function randomId() {
    var bytes = new Uint8Array(16);
    if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(bytes);
    else for (var i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    return Array.prototype.map.call(bytes, function (b) { return ("0" + b.toString(16)).slice(-2); }).join("");
  }

  function linkFor(boxId) {
    return BASE_URL + "#/u=" + boxId;
  }

  /* ---------- Penyimpanan daring ---------- */
  function boxKey(boxId) { return BOX_PREFIX + boxId; }

  async function fetchBox(boxId) {
    var res = await fetch(API + "/" + boxKey(boxId) + "?t=" + Date.now(), { cache: "no-store" });
    var text = await res.text();
    if (!text) return { v: 1, messages: [] };
    try {
      var data = JSON.parse(text);
      if (!data || !Array.isArray(data.messages)) return { v: 1, messages: [] };
      return data;
    } catch (e) {
      return { v: 1, messages: [] };
    }
  }

  async function saveBox(boxId, data) {
    var body = new URLSearchParams();
    body.set("key", boxKey(boxId));
    body.set("value", JSON.stringify(data));
    var res = await fetch(API + "/update", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString()
    });
    var json = await res.json();
    if (!json || json.status !== 1) throw new Error("Gagal menyimpan pesan.");
  }

  /* ---------- Onboarding ---------- */
  $("onboarding-form").addEventListener("submit", function (e) {
    e.preventDefault();
    var name = $("in-name").value.trim();
    var username = $("in-username").value.trim().replace(/^@+/, "");
    if (!name || !username) return;
    if (!/^[a-zA-Z0-9._]{3,20}$/.test(username)) {
      alert("Nama pengguna harus 3-20 karakter: huruf, angka, titik, atau garis bawah.");
      return;
    }
    state.profile = { name: name, username: username, boxId: randomId() };
    save();
    enterInbox();
  });

  function enterInbox() {
    var p = state.profile;
    $("display-name").textContent = p.name;
    $("display-handle").textContent = "@" + p.username;
    $("avatar").textContent = p.name.charAt(0).toUpperCase();
    $("share-link").textContent = linkFor(p.boxId);
    show("screen-inbox");
    loadInbox();
  }

  /* ---------- Share ---------- */
  $("btn-share").addEventListener("click", async function () {
    var text = "Kirim aku saran anonim di Tanya Anonim: " + linkFor(state.profile.boxId);
    if (navigator.share) {
      try { await navigator.share({ title: "Tanya Anonim", text: text }); return; } catch (e) {}
    }
    copyText(text);
  });

  $("btn-copy").addEventListener("click", function () {
    copyText(linkFor(state.profile.boxId));
  });

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        alert("Tautan disalin.");
      }, function () { prompt("Salin teks ini:", text); });
    } else {
      prompt("Salin teks ini:", text);
    }
  }

  /* ---------- Compose: mode pengirim milik sendiri ---------- */
  $("btn-open-compose").addEventListener("click", function () {
    openSender(state.profile.boxId, true);
  });

  function openSender(boxId, isOwner) {
    senderBoxId = boxId;
    $("compose-heading").textContent = isOwner ? "Mode pengirim" : "Kirim pesan anonim";
    $("compose-title").textContent = isOwner ? "Kirim pesan anonim ke dirimu sendiri" : "Kirim pesan anonim";
    $("compose-sub").textContent = "Namamu tidak akan ditampilkan.";
    $("btn-back-inbox").classList.toggle("hidden", !isOwner);
    $("in-message").value = "";
    $("char-count").textContent = "0/500";
    $("compose-toast").classList.add("hidden");
    $("compose-error").classList.add("hidden");
    $("btn-send-message").disabled = false;
    $("btn-send-message").textContent = "Kirim";
    show("screen-compose");
  }

  $("btn-back-inbox").addEventListener("click", function () {
    senderBoxId = null;
    enterInbox();
  });

  $("in-message").addEventListener("input", function () {
    $("char-count").textContent = $("in-message").value.length + "/500";
  });

  $("btn-send-message").addEventListener("click", async function () {
    var text = $("in-message").value.trim();
    if (!text || !senderBoxId) return;
    var btn = $("btn-send-message");
    var err = $("compose-error");
    err.classList.add("hidden");
    btn.disabled = true;
    btn.textContent = "Mengirim...";
    try {
      var box = await fetchBox(senderBoxId);
      box.messages.push({ id: randomId(), t: text, ts: Date.now() });
      if (box.messages.length > MAX_MESSAGES) {
        box.messages = box.messages.slice(box.messages.length - MAX_MESSAGES);
      }
      await saveBox(senderBoxId, box);
      $("in-message").value = "";
      $("char-count").textContent = "0/500";
      $("compose-toast").classList.remove("hidden");
      setTimeout(function () { $("compose-toast").classList.add("hidden"); }, 2200);
    } catch (e) {
      err.textContent = "Pesan gagal dikirim. Periksa koneksi internet lalu coba lagi.";
      err.classList.remove("hidden");
    } finally {
      btn.disabled = false;
      btn.textContent = "Kirim";
    }
  });

  /* ---------- Inbox ---------- */
  $("btn-refresh").addEventListener("click", function () { loadInbox(); });

  async function loadInbox() {
    if (!state.profile) return;
    var status = $("inbox-status");
    status.textContent = "Memuat pesan...";
    try {
      var box = await fetchBox(state.profile.boxId);
      state.messages = box.messages.slice().sort(function (a, b) { return b.ts - a.ts; });
      save();
      status.textContent = state.messages.length ? "Terakhir dimuat " + formatTime(Date.now()) : "";
    } catch (e) {
      status.textContent = "Gagal memuat. Periksa koneksi internet, lalu tekan Muat ulang.";
    }
    renderInbox();
  }

  function metaFor(id) {
    if (!state.meta[id]) state.meta[id] = { reply: "", hidden: false };
    return state.meta[id];
  }

  function renderInbox() {
    var list = $("inbox-list");
    var msgs = state.messages || [];
    $("count-badge").textContent = String(msgs.length);
    $("empty-state").classList.toggle("hidden", msgs.length > 0);
    list.innerHTML = "";

    msgs.forEach(function (m) {
      var meta = metaFor(m.id);
      var el = document.createElement("article");
      el.className = "msg";

      var top = document.createElement("div");
      top.className = "msg-top";
      top.innerHTML =
        '<div class="msg-bubble">🤫</div>' +
        '<div><div style="color:#fff;font-weight:700;font-size:13px">Anonim</div>' +
        '<div>' + escapeHtml(formatTime(m.ts)) + '</div></div>';
      el.appendChild(top);

      var body = document.createElement("div");
      body.className = "msg-text" + (meta.hidden ? " blurred" : "");
      body.textContent = maskBadWords(m.t);
      el.appendChild(body);

      if (meta.reply) {
        var rep = document.createElement("div");
        rep.className = "msg-reply";
        rep.innerHTML = '<strong>Balasanmu:</strong> ' + escapeHtml(meta.reply);
        el.appendChild(rep);
      }

      var replyRow = document.createElement("div");
      replyRow.className = "reply-row";
      var input = document.createElement("input");
      input.placeholder = "Tulis balasan...";
      input.value = meta.reply || "";
      var sendBtn = document.createElement("button");
      sendBtn.className = "btn ghost small-btn";
      sendBtn.textContent = "Balas";
      sendBtn.addEventListener("click", function () {
        meta.reply = input.value.trim();
        save();
        renderInbox();
      });
      replyRow.appendChild(input);
      replyRow.appendChild(sendBtn);
      el.appendChild(replyRow);

      var actions = document.createElement("div");
      actions.className = "msg-actions";

      var hideBtn = document.createElement("button");
      hideBtn.className = "btn ghost small-btn";
      hideBtn.textContent = meta.hidden ? "Tampilkan" : "Sembunyikan";
      hideBtn.addEventListener("click", function () {
        meta.hidden = !meta.hidden;
        save();
        renderInbox();
      });
      actions.appendChild(hideBtn);

      var delBtn = document.createElement("button");
      delBtn.className = "btn danger small-btn";
      delBtn.textContent = "Hapus";
      delBtn.addEventListener("click", async function () {
        if (!confirm("Hapus pesan ini?")) return;
        delBtn.disabled = true;
        delBtn.textContent = "Menghapus...";
        try {
          var box = await fetchBox(state.profile.boxId);
          box.messages = box.messages.filter(function (x) { return x.id !== m.id; });
          await saveBox(state.profile.boxId, box);
          state.messages = state.messages.filter(function (x) { return x.id !== m.id; });
          delete state.meta[m.id];
          save();
        } catch (e) {
          alert("Gagal menghapus. Periksa koneksi internet lalu coba lagi.");
        }
        renderInbox();
      });
      actions.appendChild(delBtn);

      el.appendChild(actions);
      list.appendChild(el);
    });
  }

  /* ---------- Start ---------- */
  function senderFromHash() {
    var m = /#\/u=([a-zA-Z0-9_-]{16,64})/.exec(location.hash || "");
    return m ? m[1] : null;
  }

  var hashBox = senderFromHash();
  if (hashBox) {
    openSender(hashBox, false);
  } else if (state.profile) {
    if (!state.profile.boxId) state.profile.boxId = randomId();
    enterInbox();
  } else {
    show("screen-onboarding");
  }
})();
