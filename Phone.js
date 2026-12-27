// ⚡ جوال فلاش — ملف واحد (سيرفر + موقع) | التشغيل: npm i express mongoose && node phone_2.js
const express = require("express"), mongoose = require("mongoose"), crypto = require("crypto");
// كل الإعدادات من متغيرات الاستضافة
const CONFIG = {
  MONGO_URI: process.env.MONGO_URI || "",
  FLASH_URL: process.env.FLASH_URL || "https://flash-gpeb.onrender.com",
  ALERT_CODE: process.env.ALERT_CODE || "", // فاضي = الإنذار مقفل
  PORT: process.env.PORT || 7800,
};
if (!CONFIG.MONGO_URI) { console.error("❌ ضيف المتغير MONGO_URI في الاستضافة"); process.exit(1); }
const app = express(); app.use(express.json({ limit: "600kb" }));
const col = n => mongoose.connection.db.collection("ph_" + n);
const wrap = f => (q, r) => f(q, r).catch(e => { console.error(e); r.status(500).json({ error: "خطأ بالسيرفر" }); });
const txt = (v, n) => String(v || "").trim().slice(0, n);
const rnd = d => crypto.randomInt(10 ** (d - 1), 10 ** d);

app.post("/api/register", wrap(async (q, r) => {
  const name = txt(q.body.name, 24); if (!name) return r.status(400).json({ error: "اكتب اسمك" });
  const u = { _id: String(rnd(6)), key: crypto.randomBytes(24).toString("hex"), name, civil: "10" + rnd(8), dark: String(rnd(6)), bal: 5000, tx: [{ t: "منحة المواطن", v: 5000 }] };
  await col("users").insertOne(u); r.json(u);
}));
async function auth(q, r, next) {
  try { q.me = await col("users").findOne({ key: String(q.get("x-key") || "") }); } catch (e) {}
  q.me ? next() : r.status(401).json({ error: "سجّل من جديد" });
}
app.get("/api/me", auth, (q, r) => r.json(q.me));
app.post("/api/name", auth, wrap(async (q, r) => {
  const name = txt(q.body.name, 24); if (!name) return r.status(400).json({ error: "اكتب اسم" });
  await col("users").updateOne({ _id: q.me._id }, { $set: { name } }); r.json({ ok: 1 });
}));
app.get("/api/users", auth, wrap(async (q, r) => r.json(await col("users").find({}, { projection: { name: 1, civil: 1 } }).limit(500).toArray())));

// القنوات: عامة + خاصة (dm بين شخصين، والدارك بكود)
const PUBLIC = ["x", "tiktok", "snap", "sos", "jahez", "haraj"];
function allowed(ch, me) {
  if (PUBLIC.includes(ch) || /^dark_\d{4,8}$/.test(ch)) return true;
  const m = /^dm_(\d+)_(\d+)$/.exec(ch); return !!m && (m[1] === me._id || m[2] === me._id);
}
app.get("/api/ch/:ch", auth, wrap(async (q, r) => {
  if (!allowed(q.params.ch, q.me)) return r.status(403).json({ error: "ممنوع" });
  r.json(await col("items").find({ ch: q.params.ch }).sort({ at: -1 }).limit(40).toArray());
}));
const last = new Map();
app.post("/api/ch/:ch", auth, wrap(async (q, r) => {
  const ch = q.params.ch, text = txt(q.body.text, 400), img = String(q.body.img || "");
  if (!allowed(ch, q.me)) return r.status(403).json({ error: "ممنوع" });
  if (img && !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(img)) return r.status(400).json({ error: "صورة غير صالحة" });
  if (!text && !img) return r.status(400).json({ error: "فاضي" });
  if (Date.now() - (last.get(q.me._id) || 0) < 1500) return r.status(429).json({ error: "شوي شوي" });
  last.set(q.me._id, Date.now());
  const dark = ch.startsWith("dark_");
  await col("items").insertOne({ ch, uid: dark ? "" : q.me._id, name: dark ? "مجهول #" + q.me.dark : q.me.name, text, img, likes: [], at: Date.now() });
  r.json({ ok: 1 });
}));
app.post("/api/like/:id", auth, wrap(async (q, r) => {
  if (mongoose.isValidObjectId(q.params.id)) await col("items").updateOne({ _id: new mongoose.Types.ObjectId(q.params.id), ch: { $in: PUBLIC } }, { $addToSet: { likes: q.me._id } });
  r.json({ ok: 1 });
}));
app.post("/api/transfer", auth, wrap(async (q, r) => {
  const v = Math.floor(Number(q.body.amount)), to = await col("users").findOne({ civil: txt(q.body.civil, 12) });
  if (!to || to._id === q.me._id || !(v > 0)) return r.status(400).json({ error: "تأكد من المدني والمبلغ" });
  const res = await col("users").updateOne({ _id: q.me._id, bal: { $gte: v } }, { $inc: { bal: -v }, $push: { tx: { t: "تحويل إلى " + to.name, v: -v } } });
  if (!res.modifiedCount) return r.status(400).json({ error: "رصيدك ما يكفي" });
  await col("users").updateOne({ _id: to._id }, { $inc: { bal: v }, $push: { tx: { t: "حوالة من " + q.me.name, v } } });
  r.json({ ok: 1 });
}));
// 🚨 الإنذار الأحمر
let alarm = { text: "", until: 0 };
app.get("/api/alarm", (q, r) => r.json(alarm.until > Date.now() ? alarm : { text: "" }));
app.post("/api/alarm", (q, r) => {
  if (!CONFIG.ALERT_CODE || q.body.code !== CONFIG.ALERT_CODE) return r.status(403).json({ error: "الكود غلط أو المتغير ALERT_CODE ناقص" });
  alarm = { text: txt(q.body.text, 120), until: Date.now() + 120000 }; r.json({ ok: 1 });
});

// ===================== الواجهة =====================
function client() {
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
  let me = null, key = localStorage.getItem("k") || "", timer = null, stream = null, facing = "environment", seen = "", ac = null;
  const api = async (u, body) => {
    const r = await fetch("/api/" + u, { method: body ? "POST" : "GET", headers: { "Content-Type": "application/json", "x-key": key }, body: body && JSON.stringify(body) });
    const j = await r.json(); if (!r.ok) { toast(j.error); throw new Error(j.error); } return j;
  };
  const toast = m => { const t = $("#toast"); t.textContent = m; t.className = "on"; setTimeout(() => t.className = "", 2500); };
  const stop = () => { clearInterval(timer); if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; };
  const open = (title, html) => { stop(); $("#win").className = "on"; $("#title").textContent = title; $("#body").innerHTML = html; };
  const close = () => { stop(); $("#win").className = ""; };
  // الاستديو (محفوظ بجهازك)
  const db = () => new Promise((ok, no) => { const q = indexedDB.open("flashphone", 1); q.onupgradeneeded = () => q.result.createObjectStore("p", { autoIncrement: true }); q.onsuccess = () => ok(q.result); q.onerror = no; });
  const savePhoto = async d => (await db()).transaction("p", "readwrite").objectStore("p").add(d);
  const small = file => new Promise(ok => { const i = new Image(); i.onload = () => { const k = Math.min(1, 720 / Math.max(i.width, i.height)), c = document.createElement("canvas"); c.width = i.width * k; c.height = i.height * k; c.getContext("2d").drawImage(i, 0, 0, c.width, c.height); ok(c.toDataURL("image/jpeg", .7)); }; i.src = URL.createObjectURL(file); });

  async function feed(title, ch, withImg) {
    open(title, `<div class="bar"><input id="m" placeholder="اكتب هنا">${withImg ? '<label class="btn">🖼️<input id="f" type="file" accept="image/*" hidden></label>' : ""}<button id="s">إرسال</button></div><div id="list"></div>`);
    let old = "";
    const load = async () => {
      const a = await api("ch/" + ch), sig = JSON.stringify(a.map(x => [x._id, x.likes.length])); if (sig === old || !$("#list")) return; old = sig;
      $("#list").innerHTML = a.map(x => `<div class="card"><b>${esc(x.name)}</b><p>${esc(x.text)}</p>${x.img ? `<img src="${esc(x.img)}">` : ""}${ch.includes("_") ? "" : `<span data-like="${x._id}">❤️ ${x.likes.length}</span>`}</div>`).join("") || "<p class='dim'>ما فيه شي للحين</p>";
      document.querySelectorAll("[data-like]").forEach(e => e.onclick = async () => { await api("like/" + e.dataset.like, {}); load(); });
    };
    const send = async img => { await api("ch/" + ch, { text: $("#m").value, img }); $("#m").value = ""; load(); };
    $("#s").onclick = () => send();
    if (withImg) $("#f").onchange = async e => send(await small(e.target.files[0]));
    await load(); clearInterval(timer); timer = setInterval(load, 4000);
  }
  async function camera() {
    open("الكاميرا", `<video id="v" autoplay playsinline muted></video><div class="bar mid"><button id="g">🖼️</button><button id="shot"></button><button id="flip">🔄</button></div>`);
    const start = async () => {
      if (stream) stream.getTracks().forEach(t => t.stop());
      try {
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing }, audio: false });
        if (!$("#v")) return s.getTracks().forEach(t => t.stop());
        stream = s; $("#v").srcObject = s;
      } catch (e) { toast("اسمح للكاميرا وافتح الموقع برابط https"); }
    };
    $("#flip").onclick = () => { facing = facing === "user" ? "environment" : "user"; start(); };
    $("#g").onclick = photos;
    $("#shot").onclick = async () => { const v = $("#v"), c = document.createElement("canvas"); if (!v.videoWidth) return; c.width = v.videoWidth; c.height = v.videoHeight; c.getContext("2d").drawImage(v, 0, 0); await savePhoto(c.toDataURL("image/jpeg", .9)); toast("انحفظت بالاستديو ✅"); };
    start();
  }
  async function photos() {
    open("الصور", `<div class="grid3" id="ph"></div>`);
    const q = (await db()).transaction("p").objectStore("p").getAll();
    q.onsuccess = () => { if ($("#ph")) $("#ph").innerHTML = q.result.reverse().map(d => `<a href="${d}" download="flash.jpg"><img src="${d}"></a>`).join("") || "<p class='dim'>صوّر أول صورة</p>"; };
  }
  async function contacts() {
    const a = await api("users");
    open("الجهات", `<input id="q" placeholder="بحث"><div id="list"></div>`);
    const draw = () => { $("#list").innerHTML = a.filter(u => u._id !== me._id && u.name.includes($("#q").value)).map(u => `<div class="card row" data-u="${u._id}"><div><b>${esc(u.name)}</b><p class="dim">مدني: ${u.civil}</p></div>💬</div>`).join(""); document.querySelectorAll("[data-u]").forEach(e => e.onclick = () => feed("محادثة", "dm_" + [me._id, e.dataset.u].sort().join("_"), true)); };
    $("#q").oninput = draw; draw();
  }
  async function bank() {
    me = await api("me");
    open("بنك فلاش", `<div class="idc gold"><small>${esc(me.name)}</small><h1>$${me.bal.toLocaleString("en")}</h1><small>FL ${me._id}</small></div><input id="c" placeholder="مدني المستلم" inputmode="numeric"><input id="a" placeholder="المبلغ" inputmode="numeric"><button id="t" class="wide">تحويل</button>` + me.tx.slice(-20).reverse().map(x => `<div class="card row"><span>${esc(x.t)}</span><b>${x.v}$</b></div>`).join(""));
    $("#t").onclick = async () => { if (!confirm("تأكيد التحويل؟")) return; await api("transfer", { civil: $("#c").value, amount: $("#a").value }); bank(); };
  }
  function idCard() {
    open("الهوية", `<div class="idc"><small>⚡ فلاش — الهوية الرقمية</small><h1>${esc(me.name)}</h1><p>المدني: ${me.civil}</p></div><button id="sv" class="wide">حفظ البطاقة بالاستديو</button><button id="out" class="wide">تبديل الشخصية</button>`);
    $("#sv").onclick = async () => { const c = document.createElement("canvas"); c.width = 860; c.height = 540; const x = c.getContext("2d"); x.fillStyle = "#0a1628"; x.fillRect(0, 0, 860, 540); x.strokeStyle = "#e8b84a"; x.lineWidth = 8; x.strokeRect(20, 20, 820, 500); x.fillStyle = "#e8b84a"; x.direction = "rtl"; x.textAlign = "right"; x.font = "bold 44px sans-serif"; x.fillText("⚡ فلاش — الهوية الرقمية", 800, 110); x.fillStyle = "#fff"; x.font = "bold 70px sans-serif"; x.fillText(me.name, 800, 280); x.font = "40px sans-serif"; x.fillText("المدني: " + me.civil, 800, 390); await savePhoto(c.toDataURL("image/jpeg", .9)); toast("انحفظت ✅"); };
    $("#out").onclick = () => { if (confirm("بتفقد دخولك لهذي الشخصية، متأكد؟")) { localStorage.removeItem("k"); location.reload(); } };
  }
  function dial() {
    open("الهاتف", `<h1 id="n"></h1><div class="grid3 keys">${"123456789*0#".split("").map(k => `<button>${k}</button>`).join("")}</div><button id="call" class="wide">📞 اتصال</button>`);
    document.querySelectorAll(".keys button").forEach(b => b.onclick = () => $("#n").textContent += b.textContent);
    $("#call").onclick = () => toast("جاري الاتصال بـ " + $("#n").textContent + " (تمثيلي)");
  }
  function sos() { feed("طوارئ 911 — اكتب بلاغك وموقعك", "sos"); }
  function dark() {
    open("الدارك شات", `<div class="card">كودك المجهول <h1>#${me.dark}</h1></div><input id="c" placeholder="كود الروم (4 إلى 8 أرقام)" inputmode="numeric"><button id="go" class="wide">دخول</button>`);
    $("#go").onclick = () => /^\d{4,8}$/.test($("#c").value) ? feed("روم " + $("#c").value, "dark_" + $("#c").value) : toast("كود غير صحيح");
  }
  function alertAdmin() {
    open("إطلاق إنذار", `<input id="c" type="password" placeholder="كود الإنذار"><input id="t" placeholder="نص الإنذار"><button id="go" class="wide">🚨 أطلق (دقيقتين)</button>`);
    $("#go").onclick = async () => { await api("alarm", { code: $("#c").value, text: $("#t").value }); toast("انطلق الإنذار"); };
  }
  // ===== تطبيقات إضافية =====
  const pref = (k, d) => localStorage.getItem("p_" + k) || d;
  const WALLS = { "أزرق": "radial-gradient(circle at 20% 80%,#1d5c8f,transparent 55%),#0a1628", "ذهبي": "linear-gradient(160deg,#4a3808,#0a0804)", "بنفسجي": "linear-gradient(160deg,#3b1670,#08050f)", "أحمر": "linear-gradient(160deg,#5c0f16,#0b0405)", "أسود": "#000" };
  const apply = () => { $("#phone").style.background = WALLS[pref("wall", "أزرق")]; document.documentElement.style.setProperty("--a", pref("accent", "#e8b84a")); $("#widgets").style.display = pref("wg", "1") === "1" ? "" : "none"; };
  function settings() {
    open("الإعدادات", `<div class="card">اسم الشخصية<input id="nm" value="${esc(me.name)}" maxlength="24"><button id="sn" class="wide">حفظ الاسم</button></div><div class="card">الخلفية<div class="grid3">${Object.keys(WALLS).map(w => `<button data-w="${w}">${w}</button>`).join("")}</div></div><div class="card row">لون الأطراف<input type="color" id="ac" value="${pref("accent", "#e8b84a")}" style="width:70px;height:44px"></div><button class="wide" id="wg">إظهار/إخفاء الودجت</button><button class="wide" id="snd">صوت الإنذار: ${pref("snd", "1") === "1" ? "شغال" : "مقفل"}</button><button class="wide" id="clr">مسح الاستديو</button><button class="wide" id="lk">قفل الجوال</button><div class="card dim">جوال فلاش • الإصدار 2</div>`);
    const set = (k, v) => { localStorage.setItem("p_" + k, v); apply(); };
    $("#sn").onclick = async () => { await api("name", { name: $("#nm").value }); me = await api("me"); toast("تم ✅"); };
    document.querySelectorAll("[data-w]").forEach(b => b.onclick = () => set("wall", b.dataset.w));
    $("#ac").oninput = e => set("accent", e.target.value);
    $("#wg").onclick = () => set("wg", pref("wg", "1") === "1" ? "0" : "1");
    $("#snd").onclick = () => { set("snd", pref("snd", "1") === "1" ? "0" : "1"); settings(); };
    $("#clr").onclick = async () => { if (!confirm("تمسح كل الصور؟")) return; (await db()).transaction("p", "readwrite").objectStore("p").clear(); toast("انمسحت"); };
    $("#lk").onclick = () => location.reload();
  }
  function calc() {
    open("الحاسبة", `<h1 id="n"></h1><div class="grid3 keys">${"789456123.0C+-×÷=⌫".split("").map(k => `<button>${k}</button>`).join("")}</div>`);
    document.querySelectorAll(".keys button").forEach(b => b.onclick = () => {
      const k = b.textContent, n = $("#n");
      if (k === "C") n.textContent = ""; else if (k === "⌫") n.textContent = n.textContent.slice(0, -1);
      else if (k === "=") { const e = n.textContent.replace(/×/g, "*").replace(/÷/g, "/"); try { if (/^[\d.+\-*\/]+$/.test(e)) n.textContent = String(+Function("return " + e.replace(/-/g, "- "))().toFixed(6)); } catch (x) { toast("معادلة غلط"); } }
      else n.textContent += k;
    });
  }
  function notes() {
    open("الملاحظات", `<textarea id="nt" placeholder="اكتب ملاحظاتك، تنحفظ تلقائي"></textarea>`);
    $("#nt").value = pref("notes", ""); $("#nt").oninput = e => localStorage.setItem("p_notes", e.target.value);
  }
  function watch() {
    open("ساعة الإيقاف", `<h1 id="n">0.0</h1><button id="go" class="wide">ابدأ / وقف</button><button id="z" class="wide">تصفير</button>`);
    let ms = 0, on = false, at = 0;
    const show = () => $("#n").textContent = ((ms + (on ? Date.now() - at : 0)) / 1000).toFixed(1);
    $("#go").onclick = () => { if (on) ms += Date.now() - at; else at = Date.now(); on = !on; show(); };
    $("#z").onclick = () => { ms = 0; on = false; show(); };
    timer = setInterval(show, 100);
  }
  function paint() {
    open("الرسام", `<canvas id="cv" width="360" height="460"></canvas><div class="bar mid"><input type="color" id="pc" value="#e8b84a" style="width:60px;height:44px"><button id="cl">مسح</button><button id="sv">حفظ بالاستديو</button></div>`);
    const c = $("#cv"), x = c.getContext("2d"); let down = false;
    const wipe = () => { x.fillStyle = "#111"; x.fillRect(0, 0, c.width, c.height); };
    const pos = e => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) * c.width / r.width, (e.clientY - r.top) * c.height / r.height]; };
    wipe();
    c.onpointerdown = e => { down = true; x.beginPath(); x.moveTo(...pos(e)); };
    c.onpointermove = e => { if (!down) return; x.strokeStyle = $("#pc").value; x.lineWidth = 5; x.lineCap = "round"; x.lineTo(...pos(e)); x.stroke(); };
    c.onpointerup = c.onpointerleave = () => down = false;
    $("#cl").onclick = wipe; $("#sv").onclick = async () => { await savePhoto(c.toDataURL("image/jpeg", .9)); toast("انحفظت ✅"); };
  }
  function snake() {
    open("الثعبان", `<h3 id="sc">0</h3><canvas id="cv" width="300" height="300"></canvas><div class="grid3 keys" dir="ltr"><span></span><button data-d="0,-1">▲</button><span></span><button data-d="-1,0">◀</button><button data-d="0,1">▼</button><button data-d="1,0">▶</button></div>`);
    const x = $("#cv").getContext("2d"); let s = [[7, 7]], d = [1, 0], moved = d, f = [11, 7];
    document.querySelectorAll("[data-d]").forEach(b => b.onclick = () => { const n = b.dataset.d.split(",").map(Number); if (n[0] !== -moved[0] || n[1] !== -moved[1]) d = n; });
    timer = setInterval(() => {
      const h = [s[0][0] + d[0], s[0][1] + d[1]]; moved = d;
      if (h[0] < 0 || h[0] > 14 || h[1] < 0 || h[1] > 14 || s.some(p => p + "" === h + "")) { clearInterval(timer); return toast("خسرت! نقاطك " + (s.length - 1)); }
      s.unshift(h);
      if (h + "" === f + "") { do f = [Math.random() * 15 | 0, Math.random() * 15 | 0]; while (s.some(p => p + "" === f + "")); } else s.pop();
      x.fillStyle = "#111"; x.fillRect(0, 0, 300, 300); x.fillStyle = "#d33"; x.fillRect(f[0] * 20, f[1] * 20, 18, 18); x.fillStyle = "#3d6"; s.forEach(p => x.fillRect(p[0] * 20, p[1] * 20, 18, 18)); $("#sc").textContent = s.length - 1;
    }, 180);
  }
  function recorder() {
    open("المسجل", `<button id="go" class="wide">🎙️ ابدأ التسجيل</button><div id="list"></div>`);
    let rec = null;
    $("#go").onclick = async () => {
      if (rec && rec.state === "recording") { rec.stop(); stream.getTracks().forEach(t => t.stop()); $("#go").textContent = "🎙️ ابدأ التسجيل"; return; }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true }); const parts = []; rec = new MediaRecorder(stream);
        rec.ondataavailable = e => parts.push(e.data);
        rec.onstop = () => { if ($("#list")) $("#list").insertAdjacentHTML("afterbegin", `<audio controls src="${URL.createObjectURL(new Blob(parts, { type: rec.mimeType }))}"></audio>`); };
        rec.start(); $("#go").textContent = "⏹️ وقف";
      } catch (e) { toast("اسمح للمايك"); }
    };
  }
  const APPS = [
    ["الإعدادات", "⚙️", "#555", settings], ["حراج", "🏷️", "#175", () => feed("حراج — اعرض سلعتك", "haraj", true)], ["الثعبان", "🐍", "#063", snake], ["الرسام", "🎨", "#a3a", paint], ["المسجل", "🎙️", "#933", recorder], ["الحاسبة", "🧮", "#e80", calc], ["الملاحظات", "📝", "#b92", notes], ["الإيقاف", "⏱️", "#333", watch],
    ["فلاش", "⚡", "#e8b84a", () => location.href = window.FLASH_URL], ["الكاميرا", "📷", "#aab", camera], ["الصور", "🌄", "#e66", photos], ["الطوارئ", "🚨", "#d22", sos],
    ["سناب", "👻", "#fd0", () => feed("سناب", "snap", true)], ["تيك توك", "🎵", "#111", () => feed("تيك توك", "tiktok", true)], ["إكس", "𝕏", "#000", () => feed("إكس", "x", true)], ["الدارك شات", "🕶️", "#426", dark],
    ["جاهز", "🛵", "#c23", () => feed("جاهز — اكتب طلبك", "jahez")], ["الجهات", "👤", "#37c", contacts], ["الإنذار", "📢", "#822", alertAdmin],
  ];
  const DOCK = [["الهاتف", "📞", "#2b5", dial], ["الرسائل", "💬", "#2b5", contacts], ["الهوية", "🪪", "#123", idCard], ["البنك", "🏛️", "#145", bank]];
  function home() {
    const d = new Date();
    $("#widgets").innerHTML = `<div class="wg"><b>لوس سانتوس</b><h1>27°</h1>☀️ مشمس</div><div class="wg"><b>${d.toLocaleDateString("ar-SA-u-ca-gregory", { weekday: "long" })}</b><h1>${d.getDate()}</h1>${d.toLocaleDateString("ar-SA-u-ca-gregory", { month: "long" })}</div>`;
    [["#apps", APPS], ["#dock", DOCK]].forEach(([s, list]) => { $(s).innerHTML = list.map(a => `<div class="app"><i style="background:${a[2]}">${a[1]}</i><span>${a[0]}</span></div>`).join(""); [...$(s).children].forEach((e, i) => e.onclick = () => Promise.resolve(list[i][3]()).catch(() => {})); });
  }
  async function unlock() {
    ac = ac || new (window.AudioContext || window.webkitAudioContext)();
    try { if (key) me = await api("me"); } catch (e) {}
    if (!me) { const name = prompt("اسم شخصيتك"); if (!name) return; me = await api("register", { name }); key = me.key; localStorage.setItem("k", key); }
    $("#lock").remove(); home(); apply();
  }
  let hold; const fp = $("#fp");
  fp.onpointerdown = () => { fp.classList.add("scan"); hold = setTimeout(unlock, 900); };
  fp.onpointerup = fp.onpointerleave = () => { fp.classList.remove("scan"); clearTimeout(hold); };
  $("#close").onclick = close; $("#homebar").onclick = close;
  setInterval(() => $("#clock").textContent = new Date().toTimeString().slice(0, 5), 1000);
  setInterval(async () => {
    try {
      const a = await (await fetch("/api/alarm")).json(), el = $("#alarm"); el.textContent = a.text ? "🚨 " + a.text + " 🚨" : ""; el.className = a.text ? "on" : "";
      if (a.text && a.text + a.until !== seen && ac && pref("snd", "1") === "1") { seen = a.text + a.until; for (let i = 0; i < 6; i++) { const o = ac.createOscillator(); o.type = "square"; o.frequency.value = i % 2 ? 600 : 900; o.connect(ac.destination); o.start(ac.currentTime + i * .35); o.stop(ac.currentTime + i * .35 + .3); } }
    } catch (e) {}
  }, 4000);
}

const CSS = `*{box-sizing:border-box;margin:0;font-family:system-ui;-webkit-user-select:none;user-select:none}input{user-select:text;-webkit-user-select:text}
body{background:#05080f;color:#fff;display:flex;justify-content:center;height:100dvh;overflow:hidden}
#phone{position:relative;width:min(100%,400px);height:100%;overflow:hidden;border:3px solid var(--a,#e8b84a);border-radius:42px;background:radial-gradient(circle at 20% 80%,#1d5c8f,transparent 55%),#0a1628;display:flex;flex-direction:column}
header{display:flex;justify-content:space-between;padding:12px 24px;direction:ltr;font-weight:700}
#alarm{display:none}#alarm.on{display:block;background:#d40000;text-align:center;padding:12px;font-weight:800;animation:blink .7s infinite alternate;z-index:9}@keyframes blink{to{background:#500}}
#widgets{display:grid;grid-template-columns:1fr 1fr;gap:12px;padding:10px 16px}.wg{background:#ffffff1c;border:1px solid #ffffff33;border-radius:24px;padding:14px}
#apps,#dock{display:grid;grid-template-columns:repeat(4,1fr);gap:14px;padding:14px}#apps{flex:1;align-content:start;overflow:auto}#dock{background:#ffffff1f;margin:0 12px;border-radius:30px}
.app{text-align:center;font-size:12px;cursor:pointer}.app i{display:grid;place-items:center;width:60px;height:60px;margin:0 auto 5px;border-radius:17px;font-style:normal;font-size:30px;box-shadow:inset 0 1px #ffffff77,0 6px 14px #0007}#dock span{display:none}
footer{text-align:center;color:var(--a,#e8b84a);font-size:12px;padding:8px}#homebar{height:5px;width:130px;background:#fff;border-radius:9px;margin:0 auto 8px;position:relative;z-index:6}
#win{display:none;position:absolute;inset:100px 0 22px;background:#07070a;flex-direction:column;z-index:5}#win.on{display:flex}#alarm.on~#win{top:146px}
#nav{display:flex;justify-content:space-between;padding:12px 16px;border-bottom:1px solid #222}#close{color:#e8b84a}#body{flex:1;overflow:auto;padding:12px}
input,button,.btn{background:#1c1c22;color:#fff;border:1px solid #333;border-radius:14px;padding:12px;font-size:16px}input{width:100%;margin-bottom:8px}.bar{display:flex;gap:6px;align-items:start}.wide{width:100%;margin-bottom:8px;border-color:#e8b84a}
.card{background:#16161c;border-radius:16px;padding:12px;margin-bottom:8px;overflow-wrap:anywhere}.card img{width:100%;border-radius:12px}.row{display:flex;justify-content:space-between;align-items:center}.dim{color:#888}
.idc{border:2px solid var(--a,#e8b84a);border-radius:18px;padding:20px;margin-bottom:10px;background:linear-gradient(135deg,#0a1628,#1b3a5c)}.gold{background:linear-gradient(135deg,#2a2008,#6b5215)}
video{width:100%;height:calc(100% - 90px);object-fit:cover;border-radius:18px}.mid{justify-content:space-around;align-items:center;padding-top:10px}#shot{width:70px;height:70px;border-radius:50%;background:#fff;border:5px solid var(--a,#e8b84a)}
.grid3{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}.grid3 img{width:100%;aspect-ratio:1;object-fit:cover}.keys button{font-size:26px}#n{min-height:44px;text-align:center;direction:ltr}
#sim{background:#8b2723;color:#ffe3e0;text-align:center;font-size:12px;font-weight:700;padding:7px 10px}
textarea{width:100%;height:100%;background:#16161c;color:#fff;border:0;border-radius:14px;padding:12px;font-size:16px}canvas{display:block;width:100%;max-width:340px;margin:0 auto 8px;border-radius:14px;touch-action:none}audio{width:100%;margin-bottom:8px}#n{font-size:36px}
#lock{position:absolute;inset:0;z-index:20;background:#05080f;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:30px}#lock h1{color:var(--a,#e8b84a);font-size:46px}
#fp{font-size:60px;width:110px;height:110px;display:grid;place-items:center;border-radius:50%;border:3px solid var(--a,#e8b84a);touch-action:none;-webkit-touch-callout:none}#fp.scan{box-shadow:0 0 45px var(--a,#e8b84a);transition:box-shadow .9s}
#toast{position:absolute;top:60px;left:20px;right:20px;z-index:30;background:var(--a,#e8b84a);color:#000;padding:10px;border-radius:12px;text-align:center;display:none}#toast.on{display:block}`;

app.get("/", (q, r) => r.send(`<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>جوال فلاش</title><style>${CSS}</style></head><body><div id="phone">
<header><span id="clock"></span><span>⚡ FLASH 5G</span></header><div id="sim">⚠️ تنبيه: هذا الموقع مخصص للمحاكاة واللعب فقط، ولا يمت للواقع بصلة.</div><div id="alarm"></div><div id="widgets"></div><div id="apps"></div><div id="dock"></div><footer>⚡ جميع الحقوق محفوظة لفلاش</footer><div id="homebar"></div>
<div id="win"><div id="nav"><b id="title"></b><span id="close">إغلاق</span></div><div id="body"></div></div>
<div id="lock"><h1>⚡ فلاش</h1><div id="fp">👆</div><p>ثبّت إصبعك لفتح الجوال</p></div><div id="toast"></div></div>
<script>window.FLASH_URL=${JSON.stringify(CONFIG.FLASH_URL)};(${client.toString()})()</script></body></html>`));

mongoose.connect(CONFIG.MONGO_URI).then(() => app.listen(CONFIG.PORT, () => console.log("⚡ جوال فلاش شغال على " + CONFIG.PORT)))
  .catch(e => { console.error("❌ المونقو:", e.message); process.exit(1); });
