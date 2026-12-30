(function () {
  "use strict";

  var BASE_URL = "https://iqbalmuhammadiqbal8321-beep.github.io/tanya-anonim/";
  var API = "https://textdb.online";
  var BOX_PREFIX = "ta1_";
  var PHOTO_PREFIX = "ta1m_";
  var STORAGE_KEY = "tanya_anon_v2";
  var MAX_MESSAGES = 300;
  var ENC_PREFIX = "e1";
  var MAX_PHOTO_BYTES = 105000;

  var BAD_WORDS = ["anjing", "bangsat", "babi", "kontol", "memek", "ngentot", "tolol", "goblok", "brengsek"];

  var MODES = [
    {
      id: "anon", label: "Pesan Anonim", prompt: "Kirim saran, pujian, atau pertanyaan anonim",
      logo: "Tanya Anonim", logoClass: "plain",
      grad: "linear-gradient(135deg,#ff5f9e,#a855f7)", shareGrad: "linear-gradient(90deg,#ff5f9e,#ff8a4d)"
    },
    {
      id: "ship", label: "SHIP ME", prompt: "who would you ship me with?",
      logo: "SHIP ME", logoClass: "chip",
      grad: "linear-gradient(120deg,#0b1e4a,#0a48d8)", shareGrad: "linear-gradient(90deg,#0b1e4a,#0a48d8)"
    },
    {
      id: "tbh", label: "tbh", prompt: "If you could change anything about me, what would it be?",
      logo: "tbh", logoClass: "bubble",
      grad: "linear-gradient(120deg,#ff4d6d,#ff7ac2)", shareGrad: "linear-gradient(90deg,#ff4d6d,#ff7ac2)"
    },
    {
      id: "confess", label: "Confessions", prompt: "send me anonymous confessions",
      logo: "Confessions", logoClass: "bubble-white",
      grad: "linear-gradient(120deg,#2f80e7,#5b3df5)", shareGrad: "linear-gradient(90deg,#2f80e7,#5b3df5)"
    },
    {
      id: "3words", label: "3 WORDS", prompt: "describe me in 3 words, anonymously",
      logo: "3 WORDS", logoClass: "bold-outline",
      grad: "linear-gradient(120deg,#ff1f8f,#e0101a)", shareGrad: "linear-gradient(90deg,#ff1f8f,#e0101a)"
    },
    {
      id: "never", label: "Never Have I Ever", prompt: "send me a never have i ever, anonymously",
      logo: "NEVER HAVE I EVER", logoClass: "outline-purple",
      grad: "linear-gradient(120deg,#3b0a78,#8a12e1)", shareGrad: "linear-gradient(90deg,#3b0a78,#8a12e1)"
    }
  ];

  function modeById(id) {
    for (var i = 0; i < MODES.length; i++) if (MODES[i].id === id) return MODES[i];
    return MODES[0];
  }

  var state = load();
  var senderBoxId = null;
  var senderPubRaw = null;
  var senderMode = MODES[0];
  var currentModeId = state.modeId || "anon";
  var carouselIndex = 0;
  var photoBytes = null;
  var photoUrl = null;
  var syncingScroll = false;

  function load() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem("tanya_anon_v1");
      if (raw) {
        var s = JSON.parse(raw);
        return { profile: s.profile || null, meta: s.meta || {}, messages: s.messages || [], modeId: s.modeId || "anon" };
      }
    } catch (e) {}
    return { profile: null, meta: {}, messages: [], modeId: "anon" };
  }

  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) {}
  }

  function $(id) { return document.getElementById(id); }

  function show(id) {
    ["screen-onboarding", "screen-owner", "screen-compose"].forEach(function (s) {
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

  var subtle = window.crypto && window.crypto.subtle;

  function b64u(buf) {
    var bytes = new Uint8Array(buf), bin = "";
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function unb64u(str) {
    var s = str.replace(/-/g, "+").replace(/_/g, "/");
    while (s.length % 4) s += "=";
    var bin = atob(s), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  async function generateIdentity() {
    var kp = await subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveKey"]);
    var pubRaw = await subtle.exportKey("raw", kp.publicKey);
    var privJwk = await subtle.exportKey("jwk", kp.privateKey);
    return { pubRaw: b64u(pubRaw), privJwk: privJwk };
  }

  async function encryptBytes(pubRawB64, bytes) {
    var ownerPub = await subtle.importKey(
      "raw", unb64u(pubRawB64),
      { name: "ECDH", namedCurve: "P-256" }, false, []
    );
    var eph = await subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveKey"]);
    var aes = await subtle.deriveKey(
      { name: "ECDH", public: ownerPub }, eph.privateKey,
      { name: "AES-GCM", length: 256 }, false, ["encrypt"]
    );
    var iv = crypto.getRandomValues(new Uint8Array(12));
    var ct = await subtle.encrypt({ name: "AES-GCM", iv: iv }, aes, bytes);
    var ephPub = await subtle.exportKey("raw", eph.publicKey);
    return ENC_PREFIX + "." + b64u(ephPub) + "." + b64u(iv) + "." + b64u(ct);
  }

  async function encryptText(pubRaw, text) {
    return encryptBytes(pubRaw, new TextEncoder().encode(text));
  }

  async function decryptBytes(privJwk, payload) {
    var parts = String(payload || "").split(".");
    if (parts.length !== 4 || parts[0] !== ENC_PREFIX) throw new Error("Format pesan tidak dikenal.");
    var priv = await subtle.importKey(
      "jwk", privJwk,
      { name: "ECDH", namedCurve: "P-256" }, false, ["deriveKey"]
    );
    var ephPub = await subtle.importKey(
      "raw", unb64u(parts[1]),
      { name: "ECDH", namedCurve: "P-256" }, false, []
    );
    var aes = await subtle.deriveKey(
      { name: "ECDH", public: ephPub }, priv,
      { name: "AES-GCM", length: 256 }, false, ["decrypt"]
    );
    var pt = await subtle.decrypt({ name: "AES-GCM", iv: unb64u(parts[2]) }, aes, unb64u(parts[3]));
    return new Uint8Array(pt);
  }

  async function decryptText(privJwk, payload) {
    return new TextDecoder().decode(await decryptBytes(privJwk, payload));
  }

  function linkFor(boxId, pubRaw, modeId) {
    var link = BASE_URL + "#/u=" + boxId + "&k=" + pubRaw;
    if (modeId && modeId !== "anon") link += "&p=" + modeId;
    return link;
  }

  function boxKey(boxId) { return BOX_PREFIX + boxId; }

  async function fetchBox(boxId) {
    var res = await fetch(API + "/" + boxKey(boxId) + "?t=" + Date.now(), { cache: "no-store" });
    var text = await res.text();
    if (!text) return { v: 3, messages: [] };
    try {
      var data = JSON.parse(text);
      if (!data || !Array.isArray(data.messages)) return { v: 3, messages: [] };
      return data;
    } catch (e) {
      return { v: 3, messages: [] };
    }
  }

  async function postRecord(key, value) {
    var body = new URLSearchParams();
    body.set("key", key);
    body.set("value", value);
    var res = await fetch(API + "/update", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString()
    });
    var json = await res.json();
    if (!json || json.status !== 1) throw new Error("Gagal menyimpan data.");
  }

  async function saveBox(boxId, data) {
    await postRecord(boxKey(boxId), JSON.stringify(data));
  }

  async function fetchRecord(key) {
    var res = await fetch(API + "/" + key + "?t=" + Date.now(), { cache: "no-store" });
    return res.text();
  }

  function storedMessages(messages) {
    return messages.map(function (m) {
      var out = { id: m.id, ts: m.ts };
      if (m.m && m.m !== "anon") out.m = m.m;
      if (m.n) out.n = m.n;
      if (m.e) out.e = m.e;
      if (m.p) out.p = m.p;
      return out;
    });
  }

  function blobToBytes(blob) {
    return blob.arrayBuffer().then(function (buf) { return new Uint8Array(buf); });
  }

  async function compressImage(file) {
    var bitmap;
    if (window.createImageBitmap) bitmap = await createImageBitmap(file);
    else {
      bitmap = await new Promise(function (resolve, reject) {
        var img = new Image();
        img.onload = function () { resolve(img); };
        img.onerror = function () { reject(new Error("Gagal membaca foto.")); };
        img.src = URL.createObjectURL(file);
      });
    }
    var srcW = bitmap.width || bitmap.naturalWidth;
    var srcH = bitmap.height || bitmap.naturalHeight;
    var maxDim = 900, quality = 0.82;
    for (var attempt = 0; attempt < 10; attempt++) {
      var scale = Math.min(1, maxDim / Math.max(srcW, srcH));
      var w = Math.max(1, Math.round(srcW * scale));
      var h = Math.max(1, Math.round(srcH * scale));
      var canvas = document.createElement("canvas");
      canvas.width = w; canvas.height = h;
      var ctx = canvas.getContext("2d");
      ctx.drawImage(bitmap, 0, 0, w, h);
      var blob = await new Promise(function (resolve) { canvas.toBlob(resolve, "image/jpeg", quality); });
      if (!blob) throw new Error("Gagal memproses foto.");
      if (blob.size <= MAX_PHOTO_BYTES) return blobToBytes(blob);
      if (quality > 0.45) quality -= 0.12;
      else { maxDim = Math.round(maxDim * 0.75); quality = 0.68; }
    }
    throw new Error("Foto terlalu besar. Pilih foto lain.");
  }

  $("onboarding-form").addEventListener("submit", async function (e) {
    e.preventDefault();
    var name = $("in-name").value.trim();
    var username = $("in-username").value.trim().replace(/^@+/, "");
    if (!name || !username) return;
    if (!/^[a-zA-Z0-9._]{3,20}$/.test(username)) {
      alert("Nama pengguna harus 3-20 karakter: huruf, angka, titik, atau garis bawah.");
      return;
    }
    if (!subtle) {
      alert("Perangkat ini tidak mendukung enkripsi yang dibutuhkan.");
      return;
    }
    try {
      var id = await generateIdentity();
      state.profile = {
        name: name, username: username,
        boxId: randomId(), pubRaw: id.pubRaw, privJwk: id.privJwk
      };
      save();
      enterOwner();
    } catch (err) {
      alert("Gagal membuat kunci enkripsi: " + err.message);
    }
  });

  function enterOwner() {
    var p = state.profile;
    $("display-name").textContent = p.name;
    $("display-handle").textContent = "@" + p.username;
    $("avatar").textContent = p.name.charAt(0).toUpperCase();
    renderCarousel();
    renderSharePanel();
    updateCount();
    show("screen-owner");
    selectTab("play");
  }

  function selectTab(which) {
    $("view-play").classList.toggle("hidden", which !== "play");
    $("view-inbox").classList.toggle("hidden", which !== "inbox");
    $("tab-play").classList.toggle("active", which === "play");
    $("tab-inbox").classList.toggle("active", which === "inbox");
    if (which === "inbox") loadInbox();
  }
  $("tab-play").addEventListener("click", function () { selectTab("play"); });
  $("tab-inbox").addEventListener("click", function () { selectTab("inbox"); });

  function renderCarousel() {
    var wrap = $("card-carousel");
    wrap.innerHTML = "";
    var dots = $("card-dots");
    dots.innerHTML = "";
    MODES.forEach(function (m, i) {
      var card = document.createElement("div");
      card.className = "play-card" + (m.id === currentModeId ? " selected" : "");
      card.dataset.mode = m.id;
      var head = document.createElement("div");
      head.className = "play-head";
      head.style.background = m.grad;
      var avatar = document.createElement("div");
      avatar.className = "play-avatar";
      avatar.textContent = (state.profile.name || "?").charAt(0).toUpperCase();
      var logo = document.createElement("div");
      logo.className = "play-logo " + m.logoClass;
      logo.textContent = m.logo;
      head.appendChild(avatar);
      head.appendChild(logo);
      var body = document.createElement("div");
      body.className = "play-body";
      body.textContent = m.prompt;
      card.appendChild(head);
      card.appendChild(body);
      card.addEventListener("click", function () {
        currentModeId = m.id;
        state.modeId = m.id;
        save();
        carouselIndex = i;
        scrollToIndex(i, true);
        selectMode();
      });
      wrap.appendChild(card);

      var dot = document.createElement("span");
      dot.className = "dot" + (m.id === currentModeId ? " active" : "");
      dots.appendChild(dot);
    });
    carouselIndex = Math.max(0, MODES.map(function (m) { return m.id; }).indexOf(currentModeId));
    setTimeout(function () { scrollToIndex(carouselIndex, false); }, 60);
  }

  function scrollToIndex(i, smooth) {
    var wrap = $("card-carousel");
    var card = wrap.children[i];
    if (!card) return;
    var left = card.offsetLeft - (wrap.clientWidth - card.clientWidth) / 2;
    syncingScroll = true;
    wrap.scrollTo({ left: left, behavior: smooth ? "smooth" : "auto" });
    setTimeout(function () { syncingScroll = false; }, smooth ? 500 : 50);
  }

  var scrollTimer = null;
  $("card-carousel").addEventListener("scroll", function () {
    if (syncingScroll) return;
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(function () {
      var wrap = $("card-carousel");
      var center = wrap.scrollLeft + wrap.clientWidth / 2;
      var best = 0, bestDist = Infinity;
      for (var i = 0; i < wrap.children.length; i++) {
        var c = wrap.children[i];
        var mid = c.offsetLeft + c.clientWidth / 2;
        var d = Math.abs(mid - center);
        if (d < bestDist) { bestDist = d; best = i; }
      }
      if (best !== carouselIndex) {
        carouselIndex = best;
        currentModeId = MODES[best].id;
        state.modeId = currentModeId;
        save();
        selectMode();
      }
    }, 90);
  });

  function selectMode() {
    var cards = $("card-carousel").children;
    for (var i = 0; i < cards.length; i++) {
      cards[i].classList.toggle("selected", cards[i].dataset.mode === currentModeId);
    }
    var dots = $("card-dots").children;
    for (var j = 0; j < dots.length; j++) dots[j].className = "dot" + (j === carouselIndex ? " active" : "");
    renderSharePanel();
  }

  function renderSharePanel() {
    if (!state.profile) return;
    var m = modeById(currentModeId);
    $("share-link").textContent = linkFor(state.profile.boxId, state.profile.pubRaw, m.id);
    $("btn-share").style.background = m.shareGrad;
  }

  function shareText() {
    var m = modeById(currentModeId);
    return "Kirim aku pesan anonim ke Tanya Anonim (\"" + m.prompt + "\"): " +
      linkFor(state.profile.boxId, state.profile.pubRaw, m.id);
  }

  $("btn-copy").addEventListener("click", function () {
    copyText(linkFor(state.profile.boxId, state.profile.pubRaw, modeById(currentModeId).id));
  });

  $("btn-share").addEventListener("click", async function () {
    var text = shareText();
    if (navigator.share) {
      try { await navigator.share({ title: "Tanya Anonim", text: text }); return; } catch (e) {}
    }
    copyText(text);
  });

  document.querySelectorAll(".share-opt").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var link = linkFor(state.profile.boxId, state.profile.pubRaw, modeById(currentModeId).id);
      var text = shareText();
      var type = btn.dataset.share;
      var url = null;
      if (type === "copy") { copyText(link); return; }
      if (type === "wa") url = "https://wa.me/?text=" + encodeURIComponent(text);
      if (type === "tg") url = "https://t.me/share/url?url=" + encodeURIComponent(link) + "&text=" + encodeURIComponent(text);
      if (type === "fb") url = "https://www.facebook.com/sharer/sharer.php?u=" + encodeURIComponent(link);
      if (type === "x") url = "https://twitter.com/intent/tweet?text=" + encodeURIComponent(text);
      if (url) window.open(url, "_blank");
    });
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

  function applySenderMode(mode) {
    $("mode-prompt").textContent = mode.prompt;
    $("mode-logo").textContent = mode.logo;
    $("mode-logo").className = "mode-logo " + mode.logoClass;
    $("mode-card").querySelector(".mode-head").style.background = mode.grad;
    $("compose-heading").textContent = "Kirim pesan anonim";
  }

  function openSender(boxId, pubRaw, modeId) {
    senderBoxId = boxId;
    senderPubRaw = pubRaw;
    senderMode = modeById(modeId || "anon");
    applySenderMode(senderMode);
    $("in-message").value = "";
    $("char-count").textContent = "0/500";
    $("in-sender-name").value = "";
    clearPhoto();
    $("compose-toast").classList.add("hidden");
    $("compose-error").classList.add("hidden");
    $("btn-send-message").disabled = !(senderBoxId && senderPubRaw);
    $("btn-send-message").textContent = "Kirim";
    if (!(boxId && pubRaw)) {
      var err = $("compose-error");
      err.textContent = "Tautan ini tidak lengkap. Minta pemilik mengirim ulang tautannya.";
      err.classList.remove("hidden");
    }
    show("screen-compose");
  }

  $("in-message").addEventListener("input", function () {
    $("char-count").textContent = $("in-message").value.length + "/500";
  });

  function clearPhoto() {
    if (photoUrl) { try { URL.revokeObjectURL(photoUrl); } catch (e) {} }
    photoBytes = null;
    photoUrl = null;
    $("photo-preview").removeAttribute("src");
    $("photo-preview-wrap").classList.add("hidden");
    $("photo-name").textContent = "";
    $("in-photo").value = "";
  }

  $("in-photo").addEventListener("change", async function () {
    var file = $("in-photo").files && $("in-photo").files[0];
    if (!file) return;
    var err = $("compose-error");
    err.classList.add("hidden");
    $("photo-name").textContent = "Memproses foto...";
    try {
      var bytes = await compressImage(file);
      clearPhoto();
      photoBytes = bytes;
      photoUrl = URL.createObjectURL(new Blob([bytes], { type: "image/jpeg" }));
      $("photo-preview").src = photoUrl;
      $("photo-preview-wrap").classList.remove("hidden");
      $("photo-name").textContent = "Foto siap (" + Math.round(bytes.length / 1024) + " KB)";
    } catch (e) {
      clearPhoto();
      err.textContent = e.message || "Gagal memproses foto.";
      err.classList.remove("hidden");
    }
  });

  $("btn-remove-photo").addEventListener("click", clearPhoto);

  $("btn-send-message").addEventListener("click", async function () {
    var text = $("in-message").value.trim();
    var sname = ($("in-sender-name").value || "").trim().slice(0, 24);
    var hasPhoto = !!photoBytes;
    if ((!text && !hasPhoto) || !senderBoxId || !senderPubRaw) return;
    var btn = $("btn-send-message");
    var err = $("compose-error");
    err.classList.add("hidden");
    btn.disabled = true;
    btn.textContent = "Mengirim...";
    var photoKey = null;
    try {
      if (hasPhoto) {
        photoKey = PHOTO_PREFIX + randomId();
        var photoEnc = await encryptBytes(senderPubRaw, photoBytes);
        await postRecord(photoKey, photoEnc);
      }
      var encText = text ? await encryptText(senderPubRaw, text) : "";
      var encName = sname ? await encryptText(senderPubRaw, sname) : "";
      var box = await fetchBox(senderBoxId);
      var list = storedMessages(box.messages);
      var item = { id: randomId(), ts: Date.now(), m: senderMode.id };
      if (encName) item.n = encName;
      if (encText) item.e = encText;
      if (photoKey) item.p = photoKey;
      list.push(item);
      if (list.length > MAX_MESSAGES) list = list.slice(list.length - MAX_MESSAGES);
      await saveBox(senderBoxId, { v: 3, messages: list });
      $("in-message").value = "";
      $("char-count").textContent = "0/500";
      $("in-sender-name").value = "";
      clearPhoto();
      $("compose-toast").classList.remove("hidden");
      setTimeout(function () { $("compose-toast").classList.add("hidden"); }, 2200);
    } catch (e) {
      err.textContent = "Pesan gagal dikirim. Periksa koneksi internet lalu coba lagi.";
      err.classList.remove("hidden");
    } finally {
      btn.disabled = !(senderBoxId && senderPubRaw);
      btn.textContent = "Kirim";
    }
  });

  $("btn-refresh").addEventListener("click", function () { loadInbox(); });

  function updateCount() {
    $("count-badge").textContent = String((state.messages || []).length);
  }

  async function loadInbox() {
    if (!state.profile) return;
    var status = $("inbox-status");
    status.textContent = "Memuat pesan...";
    var box;
    try {
      box = await fetchBox(state.profile.boxId);
    } catch (e) {
      status.textContent = "Gagal memuat. Periksa koneksi internet, lalu tekan Muat ulang.";
      renderInbox();
      return;
    }
    var p = state.profile;
    var messages = await Promise.all(box.messages.map(async function (m) {
      var out = { id: m.id, ts: m.ts, m: m.m || "anon", e: m.e || "", n: m.n || "", p: m.p || "", t: "", senderName: "", photoUrl: "" };
      if (m.n && p && p.privJwk) {
        try { out.senderName = await decryptText(p.privJwk, m.n); }
        catch (err) { out.senderName = ""; }
      }
      if (m.e && p && p.privJwk) {
        try { out.t = await decryptText(p.privJwk, m.e); }
        catch (err) { out.bad = true; }
      }
      if (m.p && p && p.privJwk) {
        try {
          var enc = await fetchRecord(m.p);
          var bytes = await decryptBytes(p.privJwk, enc);
          out.photoUrl = URL.createObjectURL(new Blob([bytes], { type: "image/jpeg" }));
        } catch (err) { /* foto tidak bisa dibuka */ }
      }
      return out;
    }));
    state.messages = messages.sort(function (a, b) { return b.ts - a.ts; });
    save();
    updateCount();
    status.textContent = state.messages.length ? "Terakhir dimuat " + formatTime(Date.now()) : "";
    renderInbox();
  }

  function metaFor(id) {
    if (!state.meta[id]) state.meta[id] = { reply: "", hidden: false };
    return state.meta[id];
  }

  function renderInbox() {
    var list = $("inbox-list");
    var msgs = state.messages || [];
    updateCount();
    $("empty-state").classList.toggle("hidden", msgs.length > 0);
    list.innerHTML = "";

    msgs.forEach(function (m) {
      var meta = metaFor(m.id);
      var mode = modeById(m.m);
      var el = document.createElement("article");
      el.className = "msg";

      var top = document.createElement("div");
      top.className = "msg-top";
      var senderLabel = (m.senderName && m.senderName.trim()) ? m.senderName.trim() : "Anonim";
      top.innerHTML =
        '<div class="msg-bubble">' + (senderLabel === "Anonim" ? "🤫" : escapeHtml(senderLabel.charAt(0).toUpperCase())) + '</div>' +
        '<div><div style="color:#fff;font-weight:700;font-size:13px"><span class="msg-sender">' + escapeHtml(senderLabel) + '</span>' +
        '<span class="msg-chip">' + escapeHtml(mode.label) + '</span></div>' +
        '<div>' + escapeHtml(formatTime(m.ts)) + '</div></div>';
      el.appendChild(top);

      var hasVisible = false;
      if (m.p && m.photoUrl) {
        var img = document.createElement("img");
        img.className = "msg-photo" + (meta.hidden ? " blurred" : "");
        img.src = m.photoUrl;
        img.alt = "Foto dari pengirim";
        el.appendChild(img);
        hasVisible = true;
      }
      if (m.bad) {
        var bad = document.createElement("div");
        bad.className = "msg-text";
        bad.textContent = "Pesan tidak bisa dibuka di perangkat ini.";
        el.appendChild(bad);
      } else if (m.t) {
        var body = document.createElement("div");
        body.className = "msg-text" + (meta.hidden ? " blurred" : "");
        body.textContent = maskBadWords(m.t);
        el.appendChild(body);
        hasVisible = true;
      }

      if (!hasVisible) {
        list.appendChild(el);
        return;
      }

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
          var kept = storedMessages(box.messages).filter(function (x) { return x.id !== m.id; });
          await saveBox(state.profile.boxId, { v: 3, messages: kept });
          if (m.p) { try { await postRecord(m.p, ""); } catch (e) {} }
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

  function parseHash() {
    var h = location.hash || "";
    var u = /[#&/]u=([a-zA-Z0-9_-]{16,64})/.exec(h);
    var k = /[#&]k=([a-zA-Z0-9_-]{80,140})/.exec(h);
    var p = /[#&]p=([a-z0-9]{2,20})/.exec(h);
    return { boxId: u ? u[1] : null, pubRaw: k ? k[1] : null, modeId: p ? p[1] : "anon" };
  }

  (async function start() {
    var hash = parseHash();
    if (hash.boxId) {
      openSender(hash.boxId, hash.pubRaw, hash.modeId);
      return;
    }
    if (state.profile) {
      if (!state.profile.boxId) state.profile.boxId = randomId();
      if ((!state.profile.pubRaw || !state.profile.privJwk) && subtle) {
        try {
          var id = await generateIdentity();
          state.profile.pubRaw = id.pubRaw;
          state.profile.privJwk = id.privJwk;
          save();
        } catch (e) {}
      }
      enterOwner();
    } else {
      show("screen-onboarding");
    }
  })();
})();
