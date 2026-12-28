// ⚡ جوال فلاش — ملف واحد (سيرفر + موقع) | التشغيل: npm i express mongoose && node phone.js
// ⚠️ ملاحظة لأي مطور أو ذكاء اصطناعي: ممنوع prompt() و confirm() و alert(). استخدم form() و ask() المصممة داخل الموقع.
const express = require("express"), mongoose = require("mongoose"), crypto = require("crypto");
// كل الإعدادات من متغيرات الاستضافة
const CONFIG = {
  MONGO_URI: process.env.MONGO_URI || "",
  FLASH_URL: "/go/flash",
  ALERT_CODE: process.env.ALERT_CODE || "", // فاضي = الإنذار مقفل
  TURN_URL: process.env.TURN_URL || "", TURN_USER: process.env.TURN_USER || "", TURN_PASS: process.env.TURN_PASS || "",
  PORT: process.env.PORT || 7800,
};
if (!CONFIG.MONGO_URI) { console.error("❌ ضيف المتغير MONGO_URI في الاستضافة"); process.exit(1); }
// ===== تشغيل فلاش والبنك من نفس الملف =====
const http = require("http"), fs = require("fs"), path = require("path"), webpush = require("web-push"), { spawn } = require("child_process");
// المنافذ الداخلية ما تتعارض مع منفذ الاستضافة
const [FLASH_PORT, BANK_PORT] = [7801, 7802, 7803].filter(p => p !== Number(CONFIG.PORT)), FLASH_IN = "http://127.0.0.1:" + FLASH_PORT, BANK_IN = "http://127.0.0.1:" + BANK_PORT;
const kids = new Set();
function child(file, env) {
  if (!fs.existsSync(path.join(__dirname, file))) return console.error("❌ الملف ناقص: " + file);
  const p = spawn(process.execPath, [file], { cwd: __dirname, stdio: "inherit", env: { ...process.env, ...env } });
  kids.add(p);
  p.on("exit", c => { kids.delete(p); console.error("⚠️ وقف " + file + " (" + c + ")، إعادة تشغيل بعد 10 ثواني"); setTimeout(() => child(file, env), 10000); });
}
["SIGINT", "SIGTERM"].forEach(sig => process.on(sig, () => { kids.forEach(p => p.kill()); process.exit(0); }));
function startKids() {
  const e = process.env, site = e.PUBLIC_URL ? { SITE_URL: e.PUBLIC_URL.replace(/\/+$/, "") + "/go/flash" } : {};
  child("flash.js", { PORT: String(FLASH_PORT), BANK_URL: BANK_IN, MONGO_URI: e.FLASH_MONGO_URI || e.MONGO_URI, ...site });
  child("bank.js", { PORT: String(BANK_PORT), FLASH_URL: FLASH_IN, SELF_URL: BANK_IN, KEEP_FLASH_ALIVE: "false", MONGO_URI: e.BANK_MONGO_URI || e.MONGO_URI });
}
// ننتظر فلاش لين يقوم (بعد نوم الاستضافة أو إعادة التشغيل) بدل ما نرجّع خطأ
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ping = () => new Promise(done => {
  const q = http.get(FLASH_IN + "/healthz", { timeout: 3000 }, r => { r.resume(); done(true); });
  q.on("timeout", () => q.destroy()); q.on("error", () => done(false));
});
async function waitFlash(ms = 60000) {
  const end = Date.now() + ms;
  while (!(await ping())) { if (Date.now() > end) return false; await sleep(1000); }
  return true;
}
// نمنع الاستضافة من النوم: زيارة للرابط العام كل 10 دقايق
const SELF = (process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || "").replace(/\/+$/, "");
if (SELF) setInterval(() => fetch(SELF + "/ph-awake").catch(() => {}), 10 * 60 * 1000);
const inner = t => t.split(FLASH_IN).join("").split(BANK_IN).join("");
const HOME_BTN = '<script>if(/(^|; )back=1/.test(document.cookie)){var t=setInterval(function(){fetch("/ph-me").then(function(r){return r.json()}).then(function(j){if(j.in){clearInterval(t);location.replace("/go/phone")}}).catch(function(){})},2000)}</script><style>.mobile-menu{padding-bottom:calc(96px + env(safe-area-inset-bottom))!important;overflow-y:auto!important}body{padding-bottom:calc(80px + env(safe-area-inset-bottom))!important}</style><a href="/go/phone" style="position:fixed;left:12px;bottom:12px;z-index:2147483647;background:#111;color:#e8b84a;border:1px solid #e8b84a;border-radius:30px;padding:10px 16px;text-decoration:none;font-weight:700">📱 الجوال</a>';
const app = express(); const BANK_OPEN = `<!DOCTYPE html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body style="background:#05080f;color:#e8b84a;font-family:system-ui;text-align:center;padding-top:40vh"><h2 id="m">🏛️ جاري فتح بنك فلاش...</h2><script>fetch("/api/bank/sso").then(function(r){return r.json().then(function(j){if(j.url)return location.replace(j.url);document.getElementById("m").innerHTML=(r.status===401?"سجّل دخولك في فلاش مرة وحدة":"تعذر فتح البنك")+'<br><br><a style="color:#fff" href="/go/flash">فتح فلاش</a><br><br><a style="color:#fff" href="/go/phone">الرجوع للجوال</a>'})}).catch(function(){document.getElementById("m").textContent="تعذر الاتصال، حدّث الصفحة"})</script>`;
app.get("/ph-awake", (q, r) => r.send("ok"));
app.use(async (req, res, next) => {
  if (req.url.split("?")[0] === "/go/bank") { res.setHeader("Set-Cookie", "fl=1; Path=/; SameSite=Lax"); return res.send(BANK_OPEN); }
  const u = req.url, go = /^\/go\/(flashlogin|flash|phone)(\/.*)?$/.exec(u.split("?")[0]);
  if (go) { res.setHeader("Set-Cookie", ["fl=" + (go[1] === "phone" ? 0 : 1) + "; Path=/; SameSite=Lax", "back=" + (go[1] === "flashlogin" ? 1 : 0) + "; Path=/; SameSite=Lax"]); return res.redirect("/" + String(go[2] || "").replace(/^[\/\\]+/, "")); }
  const toFlash = /^\/(auth|verify)\//.test(u) || /(^|;\s*)fl=1/.test(req.headers.cookie || "");
  if (!toFlash || u.startsWith("/ph/")) return next();
  await waitFlash();
  const p = http.request({ host: "127.0.0.1", port: FLASH_PORT, path: u, method: req.method, headers: { ...req.headers, "accept-encoding": "identity" } }, r => {
    const h = { ...r.headers }; if (h.location) h.location = inner(h.location) || "/";
    if (!/text\/html/.test(h["content-type"] || "")) { res.writeHead(r.statusCode, h); return r.pipe(res); }
    const parts = []; r.on("data", d => parts.push(d));
    r.on("end", () => {
      let b = inner(Buffer.concat(parts).toString()); if (u.startsWith("/bank")) b = b.split('href="/"').join('href="/go/phone"'); const i = b.lastIndexOf("</body>"); if (i > 0) b = b.slice(0, i) + HOME_BTN + b.slice(i);
      delete h["content-length"]; delete h["transfer-encoding"]; delete h.etag; res.writeHead(r.statusCode, h); res.end(b);
    });
  });
  p.on("error", () => { res.setHeader("Set-Cookie", "fl=0; Path=/"); res.status(502).send("فلاش يشتغل الحين، حدّث بعد شوي"); });
  req.pipe(p);
});
app.use(express.json({ limit: "3mb" }));
const col = n => mongoose.connection.db.collection("ph_" + n);
const wrap2 = f => (q, r, n) => f(q, r, n).catch(e => { console.error(e); r.status(500).json({ error: "خطأ بالسيرفر" }); });
const live = new Map(); // الأجهزة المتصلة
const push = (uid, ev) => { for (const [res, id] of live) if (!uid || uid === id) res.write(JSON.stringify(ev) + "\n"); };
const wrap = f => (q, r) => f(q, r).catch(e => { console.error(e); r.status(500).json({ error: "خطأ بالسيرفر" }); });
const txt = (v, n) => String(v || "").trim().slice(0, n);
const rnd = d => crypto.randomInt(10 ** (d - 1), 10 ** d);

app.use("/api", wrap2(async (q, r, next) => {
  if (q.method !== "POST" || q.path === "/admin") return next();
  const c = await col("cfg").findOne({ _id: "apps" }) || {};
  if (!c.maint) return next();
  const u = await col("users").findOne({ key: String(q.get("x-key") || "") });
  u && await isBoss(q) ? next() : r.status(503).json({ error: "🛠️ " + c.maint });
}));
app.post("/api/flashlogin", wrap(async (q, r) => {
  if (q.get("x-ph") !== "1") return r.status(403).json({ error: "ممنوع" });
  const f = await flashMe(q);
  if (!f) return r.status(503).json({ error: "فلاش يشتغل الحين، جرب بعد شوي" });
  if (!f.in) return r.status(401).json({ error: "سجّل دخولك في فلاش" });
  let u = await col("users").findOne({ fuid: f.uid });
  if (u) { await col("users").updateOne({ _id: u._id }, { $set: { name: txt(f.name, 24), rank: f.rank, unit: f.unit } }); u.name = txt(f.name, 24); }
  else {
    if (((await col("cfg").findOne({ _id: "apps" })) || {}).noreg) return r.status(403).json({ error: "التسجيل مقفل حالياً" });
    u = { _id: String(rnd(6)), fuid: f.uid, key: crypto.randomBytes(24).toString("hex"), name: txt(f.name, 24), rank: f.rank, unit: f.unit, civil: "10" + rnd(8), dark: String(rnd(6)), bal: 5000, tx: [{ t: "منحة المواطن", v: 5000 }] };
    await col("users").insertOne(u);
  }
  if (u.banned) return r.status(403).json({ error: "حسابك موقوف من الإدارة" });
  r.json({ key: u.key });
}));
async function auth(q, r, next) {
  try { q.me = await col("users").findOne({ key: String(q.get("x-key") || "") }); } catch (e) {}
  if (q.me && q.me.banned) return r.status(403).json({ error: "حسابك موقوف من الإدارة" });
  q.me && q.me.fuid ? next() : r.status(401).json({ error: "سجّل من جديد" });
}
// حساب الجوال = حساب فلاش (من نفس جلسة فلاش بهذا الجهاز)
const flashCache = new Map();
async function flashMe(q) { // نعيد المحاولة إذا فلاش لسا يقوم
  await waitFlash();
  for (let i = 0; ; i++) {
    const v = await askFlash(q);
    if (v || i >= 4) return v;
    await sleep(2000);
  }
}
function askFlash(q) { // يرجع undefined إذا فلاش ما رد
  const cookie = q.headers.cookie || "", hit = flashCache.get(cookie);
  if (!cookie) return Promise.resolve({ in: false });
  if (hit && Date.now() - hit.at < 15000) return Promise.resolve(hit.v);
  return new Promise(done => {
    const req = http.get(FLASH_IN + "/ph-me", { headers: { cookie, host: q.headers.host, "x-forwarded-proto": "https" }, timeout: 4000 }, res => {
      let b = ""; res.on("data", d => b += d);
      res.on("end", () => { let v; try { const j = JSON.parse(b); if (typeof j.in === "boolean") v = j; } catch (e) {} if (v) { if (flashCache.size > 500) flashCache.clear(); flashCache.set(cookie, { v, at: Date.now() }); } done(v); });
    });
    req.on("timeout", () => req.destroy()); req.on("error", () => done(undefined));
  });
}
const isBoss = async q => !!(await flashMe(q) || {}).boss;
app.get("/api/live", auth, (q, r) => {
  r.writeHead(200, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no" });
  r.write("\n"); live.set(r, q.me._id);
  const t = setInterval(() => r.write("\n"), 20000);
  r.on("close", () => { clearInterval(t); live.delete(r); });
});
app.get("/api/me", auth, wrap(async (q, r) => {
  const f = await flashMe(q);
  if (f && (!f.in || f.uid !== q.me.fuid)) return r.status(401).json({ error: "سجّل دخولك في فلاش" });
  if (f && (f.unit !== q.me.unit || f.rank !== q.me.rank)) { Object.assign(q.me, { unit: f.unit, rank: f.rank }); await col("users").updateOne({ _id: q.me._id }, { $set: { unit: f.unit, rank: f.rank } }); }
  const admin = !!(f && f.boss); r.json({ ...q.me, admin, hidePanel: !admin });
}));
app.post("/api/name", auth, wrap(async (q, r) => {
  const name = txt(q.body.name, 24); if (!name) return r.status(400).json({ error: "اكتب اسم" });
  await col("users").updateOne({ _id: q.me._id }, { $set: { name } }); r.json({ ok: 1 });
}));
// ===== يوتيوب (بحث) =====
const ytCache = new Map();
app.get("/api/yt", auth, wrap(async (q, r) => {
  const s = txt(q.query.q, 80).toLowerCase(), key = process.env.YT_KEY;
  if (!key) return r.status(503).json({ error: "البحث مو مفعل، الصق رابط المقطع" });
  if (!s) return r.json([]);
  const hit = ytCache.get(s); if (hit && Date.now() - hit.at < 86400000) return r.json(hit.v);
  const res = await fetch("https://www.googleapis.com/youtube/v3/search?" + new URLSearchParams({ part: "snippet", type: "video", videoEmbeddable: "true", safeSearch: "strict", maxResults: "15", q: s, key }));
  if (!res.ok) return r.status(503).json({ error: "خلص حد البحث اليوم أو المفتاح غلط، الصق الرابط" });
  const v = ((await res.json()).items || []).map(i => ({ id: i.id.videoId, t: i.snippet.title, c: i.snippet.channelTitle, img: i.snippet.thumbnails.medium.url }));
  if (ytCache.size > 300) ytCache.clear(); ytCache.set(s, { v, at: Date.now() }); r.json(v);
}));
// ===== الأصوات (يرفعها كبار المسؤولين) =====
app.get("/api/songs", auth, wrap(async (q, r) => r.json(await col("songs").find({}, { projection: { data: 0 } }).sort({ at: -1 }).toArray())));
app.post("/api/song", auth, async (q, r, n) => (await isBoss(q)) ? n() : r.status(403).json({ error: "لكبار المسؤولين فقط" }),
  express.raw({ type: "application/octet-stream", limit: "12mb" }), wrap(async (q, r) => {
  if (!Buffer.isBuffer(q.body) || !q.body.length) return r.status(400).json({ error: "ملف فاضي" });
  await col("songs").insertOne({ _id: String(rnd(8)), name: txt(q.query.name, 60) || "أغنية", data: q.body, at: Date.now() }); r.json({ ok: 1 });
}));
app.post("/api/songdel", auth, wrap(async (q, r) => {
  if (!(await isBoss(q))) return r.status(403).json({ error: "لكبار المسؤولين فقط" });
  await col("songs").deleteOne({ _id: String(q.body.id) }); r.json({ ok: 1 });
}));
app.get("/song/:id", wrap(async (q, r) => {
  const x = await col("songs").findOne({ _id: String(q.params.id) }); if (!x) return r.sendStatus(404);
  const b = Buffer.from(x.data.buffer), m = /bytes=(\d*)-(\d*)/.exec(q.headers.range || "");
  r.set({ "Content-Type": "audio/mpeg", "Accept-Ranges": "bytes" });
  if (!m) return r.send(b);
  const start = m[1] ? +m[1] : Math.max(0, b.length - +m[2]), end = Math.min(m[1] && m[2] ? +m[2] : b.length - 1, b.length - 1);
  if (start > end) return r.status(416).end();
  r.status(206).set("Content-Range", `bytes ${start}-${end}/${b.length}`).send(b.subarray(start, end + 1));
}));
const PLANS = [1, 2, 3, 6, 12].map(m => ({ m, price: m * 15 }));
const addMonths = (t, m) => { const d = new Date(t), day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + m); d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); return d.getTime(); };
const buying = new Set();
app.get("/api/sim", auth, (q, r) => r.json({ until: q.me.sim || 0, plans: PLANS }));
app.post("/api/sim", auth, wrap(async (q, r) => {
  const plan = PLANS.find(p => p.m === +q.body.m); if (!plan) return r.status(400).json({ error: "باقة غير معروفة" });
  if (buying.has(q.me._id)) return r.status(429).json({ error: "عملية الشراء شغالة" });
  buying.add(q.me._id);
  try {
    const res = await fetch(BANK_IN + "/api/internal/sim-charge", { method: "POST", headers: { "Content-Type": "application/json", "x-internal-key": String(process.env.INTERNAL_API_KEY || "").trim() }, body: JSON.stringify({ discord: q.me.fuid, amount: plan.price, note: "شريحة MOI - " + plan.m + " شهر" }), signal: AbortSignal.timeout(15000) }).catch(() => null);
    const j = res && await res.json().catch(() => null);
    if (!j || !j.success) return r.status(400).json({ error: (j && j.msg) || "بنك فلاش ما رد، تأكد من رصيدك قبل تعيد المحاولة" });
    const me = await col("users").findOne({ _id: q.me._id }), until = addMonths(Math.max(Date.now(), me.sim || 0), plan.m);
    await col("users").updateOne({ _id: q.me._id }, { $set: { sim: until } }); r.json({ until });
  } finally { buying.delete(q.me._id); }
}));
app.get("/ivr.mp3", (q, r) => r.sendFile(path.join(__dirname, "ivr.mp3"), e => e && !r.headersSent && r.sendStatus(404)));
app.get("/api/users", auth, wrap(async (q, r) => r.json(await col("users").find({}, { projection: { name: 1, civil: 1 } }).limit(500).toArray())));

// القنوات: عامة + خاصة (dm بين شخصين، والدارك بكود)
const PUBLIC = ["x", "tiktok", "snap", "sos", "jahez", "haraj", "ops", "bulletin", "report"];
function allowed(ch, me) {
  if (PUBLIC.includes(ch) || /^dark_\d{4,8}$/.test(ch)) return true;
  const m = /^dm_(\d+)_(\d+)$/.exec(ch); return !!m && (m[1] === me._id || m[2] === me._id);
}
const APPCH = { snap: "سناب", tiktok: "تيك توك", x: "إكس", jahez: "جاهز", haraj: "حراج", ops: "العمليات", bulletin: "التعاميم", report: "البلاغات" };
const getCfg = async () => ({ sold: [], locked: [], ...(await col("cfg").findOne({ _id: "apps" })) });
app.get("/api/cfg", auth, wrap(async (q, r) => r.json(await getCfg())));
let fails = 0; setInterval(() => fails = 0, 60000);
app.post("/api/admin", wrap(async (q, r) => {
  const { code, act, id, v } = q.body;
  const actor = await col("users").findOne({ key: String(q.get("x-key") || ""), banned: { $ne: true } });
  if (!actor || !(await isBoss(q))) return r.status(403).json({ error: "لكبار المسؤولين في فلاش فقط" });
  if (act === "apps" || act === "ctl") return r.json(await getCfg());
  if (act === "logs") return r.json(await col("logs").find().sort({ at: -1 }).limit(100).toArray());
  const setCfg = o => col("cfg").updateOne({ _id: "apps" }, { $set: o }, { upsert: true });
  if (!["users", "msgs", "posts", "calls", "stats", "rec"].includes(act)) {
    const me = await col("users").findOne({ key: String(q.get("x-key") || "") });
    await col("logs").insertOne({ by: me ? me.name : "بالكود", act, id: String(id || ""), v: String(v ?? "").slice(0, 80), at: Date.now() });
  }
  const crypt = () => crypto.randomBytes(24).toString("hex");
  if (act === "kick") await col("users").updateOne({ _id: String(id) }, { $set: { key: crypt() } }); // يطلع من كل أجهزته
  if (act === "kickall") for (const u of await col("users").find().toArray()) if (u.key !== String(q.get("x-key"))) await col("users").updateOne({ _id: u._id }, { $set: { key: crypt() } });
  if (act === "setpin" && /^(\d{4}|0)$/.test(String(v))) await col("users").updateOne({ _id: String(id) }, { $set: { pinCmd: { v: v === "0" ? "" : String(v), at: Date.now() } } });
  if (act === "civil" && /^\d{10}$/.test(String(v)) && !(await col("users").findOne({ civil: String(v) }))) await col("users").updateOne({ _id: String(id) }, { $set: { civil: String(v) } });
  if (act === "maint") await setCfg({ maint: txt(v, 120) });
  if (act === "stats") return r.json({ users: await col("users").countDocuments({ fuid: { $exists: true } }), banned: await col("users").countDocuments({ banned: true }), msgs: await col("items").countDocuments({ ch: /^(dm|dark)_/ }), posts: await col("items").countDocuments({ ch: { $in: PUBLIC } }), calls: await col("calls").countDocuments(), live: calls.size, online: new Set(live.values()).size });
  if (act === "sgift") { const n = Math.max(0, Math.floor(+v) || 0); await col("users").updateMany({ unit: String(id) }, { $inc: { bal: n }, $push: { tx: { t: "منحة القطاع", v: n } } }); }
  if (act === "noreg") await setCfg({ noreg: !!v });
  if (act === "notice") await setCfg({ notice: { text: txt(v, 160), to: String(id || ""), at: Date.now() } });
  if (act === "notice") {
    const to = String(id || ""), filter = !to ? {} : to.startsWith("u:") ? { unit: to.slice(2) } : { _id: to };
    for (const u of await col("users").find(filter).toArray()) realPush(u._id, "⚡ إدارة فلاش", txt(v, 160)).catch(() => {});
  }
  if (act === "rename" && txt(v, 24)) await col("users").updateOne({ _id: String(id) }, { $set: { name: txt(v, 24) } });
  if (act === "deluser") { const i = String(id); await col("users").deleteOne({ _id: i }); await col("faces").deleteOne({ _id: i }); await col("items").deleteMany({ uid: i }); }
  if (act === "wipe" && PUBLIC.includes(id)) await col("items").deleteMany({ ch: id });
  if (act === "gift") await col("users").updateMany({}, { $inc: { bal: Math.max(0, Math.floor(+v) || 0) }, $push: { tx: { t: "منحة من الإدارة", v: Math.max(0, Math.floor(+v) || 0) } } });
  if ((act === "sold" || act === "locked") && typeof id === "string") await col("cfg").updateOne({ _id: "apps" }, { [v ? "$addToSet" : "$pull"]: { [act]: id } }, { upsert: true });
  if (act === "users") return r.json(await col("users").find({}, { projection: { name: 1, civil: 1, bal: 1, banned: 1, pinCmd: 1, rank: 1, unit: 1 } }).limit(500).toArray());
  if (act === "bal") await col("users").updateOne({ _id: String(id) }, { $set: { bal: Math.max(0, Math.floor(+v) || 0) } });
  if (act === "ban") await col("users").updateOne({ _id: String(id) }, { $set: { banned: !!v } });
  if (act === "msgs" || act === "posts") {
    const names = new Map((await col("users").find({}, { projection: { name: 1 } }).toArray()).map(u => [u._id, u.name]));
    const a = await col("items").find({ ch: act === "msgs" ? /^(dm|dark)_/ : { $in: PUBLIC } }, { projection: { likes: 0 } }).sort({ at: -1 }).limit(100).toArray();
    return r.json(a.map(x => ({ ...x, img: x.img ? 1 : 0, pair: x.ch.startsWith("dm_") ? x.ch.split("_").slice(1).map(i => names.get(i) || i).join(" ↔ ") : x.ch })));
  }
  if (act === "del" && mongoose.isValidObjectId(id)) await col("items").deleteOne({ _id: new mongoose.Types.ObjectId(id) });
  if (act === "calls") return r.json({ live: [...calls.values()].map(c => ({ from: c.name, to: c.toName, on: !!c.answer })), log: await col("calls").find({}, { projection: { rec: 0 } }).sort({ at: -1 }).limit(60).toArray() });
  if (act === "rec") return r.json((await col("calls").findOne({ _id: String(id) })) || {});
  if (act === "alarm") alarm = { text: txt(v, 120), until: Date.now() + 120000 };
  push(null, { t: "sync" });
  r.json({ ok: 1 });
}));
app.post("/api/rec", auth, wrap(async (q, r) => {
  const data = String(q.body.data || "");
  if (/^data:audio\/[\w.+-]+(;codecs=[\w.]+)?;base64,/.test(data)) await col("calls").updateOne({ _id: String(q.body.id), by: q.me._id }, { $set: { rec: data, hasRec: true } });
  r.json({ ok: 1 });
}));
app.get("/api/ch/:ch", auth, wrap(async (q, r) => {
  if (!allowed(q.params.ch, q.me)) return r.status(403).json({ error: "ممنوع" });
  r.json(await col("items").find({ ch: q.params.ch }).sort({ at: -1 }).limit(40).toArray());
}));
const last = new Map();
app.post("/api/ch/:ch", auth, wrap(async (q, r) => {
  const ch = q.params.ch, text = txt(q.body.text, 400), img = String(q.body.img || "");
  if (!allowed(ch, q.me)) return r.status(403).json({ error: "ممنوع" });
  if (APPCH[ch] && (await getCfg()).locked.includes(APPCH[ch])) return r.status(403).json({ error: "التطبيق مقفل من الإدارة" });
  if (img && !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(img)) return r.status(400).json({ error: "صورة غير صالحة" });
  if (!text && !img) return r.status(400).json({ error: "فاضي" });
  if (Date.now() - (last.get(q.me._id) || 0) < 1500) return r.status(429).json({ error: "شوي شوي" });
  last.set(q.me._id, Date.now());
  const dark = ch.startsWith("dark_");
  await col("items").insertOne({ ch, uid: dark ? "" : q.me._id, name: dark ? "مجهول #" + q.me.dark : q.me.name, text, img, likes: [], at: Date.now() });
  const dmTo = ch.startsWith("dm_") ? ch.split("_").slice(1).find(i => i !== q.me._id) : null;
  if (dmTo) { realPush(dmTo, "💬 " + q.me.name, text || "📷 صورة").catch(() => {}); push(dmTo, { t: "msg", ch, name: q.me.name, text: text || "📷 صورة" }); push(q.me._id, { t: "msg", ch }); } else push(null, { t: "msg", ch });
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
  push(to._id, { t: "money", text: "وصلتك حوالة " + v + "$ من " + q.me.name });
  r.json({ ok: 1 });
}));
// 🚨 الإنذار الأحمر
let alarm = { text: "", until: 0 };
app.get("/api/alarm", (q, r) => r.json(alarm.until > Date.now() ? alarm : { text: "" }));
app.post("/api/alarm", (q, r) => {
  if (!CONFIG.ALERT_CODE || q.body.code !== CONFIG.ALERT_CODE) return r.status(403).json({ error: "الكود غلط أو المتغير ALERT_CODE ناقص" });
  alarm = { text: txt(q.body.text, 120), until: Date.now() + 120000 }; r.json({ ok: 1 });
});

const calls = new Map(); // المستلم => المكالمة
app.post("/api/call", auth, wrap(async (q, r) => {
  const { to, offer, answer, end } = q.body, me = q.me._id;
  if (offer) {
    const u = await col("users").findOne({ _id: String(to) }); if (!u) return r.status(404).json({ error: "ما لقيناه" });
    const old = calls.get(u._id); if (old && old.from !== me && Date.now() - old.at < 45000) return r.status(409).json({ error: "الخط مشغول" });
    if (!(q.me.sim > Date.now())) return r.status(402).json({ error: "ما عندك شريحة، فعّلها من تطبيق شريحة MOI" });
    const cid = crypto.randomUUID();
    calls.set(u._id, { cid, from: me, name: q.me.name, toName: u.name, offer, at: Date.now() });
    await col("calls").insertOne({ _id: cid, by: me, from: q.me.name, to: u.name, at: Date.now() });
    push(u._id, { t: "call" }); realPush(u._id, "📞 مكالمة واردة", q.me.name).catch(() => {}); return r.json({ id: cid });
  }
  const id = calls.has(me) ? me : String(to), c = calls.get(id);
  if (c && (c.from === me || id === me)) {
    if (answer && id === me) { c.answer = answer; await col("calls").updateOne({ _id: c.cid }, { $set: { answered: true } }); }
    if (end) { calls.delete(id); await col("calls").updateOne({ _id: c.cid }, { $set: { end: Date.now() } }); }
    push(id, { t: "call" }); push(c.from, { t: "call" });
  }
  r.json({ ok: 1 });
}));
app.get("/api/call", auth, (q, r) => {
  for (const [k, c] of calls) if (Date.now() - c.at > (c.answer ? 36e5 : 45000)) calls.delete(k);
  r.json({ in: calls.get(q.me._id) || null, out: [...calls.values()].find(c => c.from === q.me._id) || null });
});
let vapid = null;
async function initPush() {
  let v = await col("cfg").findOne({ _id: "vapid" });
  if (!v) { v = { _id: "vapid", ...webpush.generateVAPIDKeys() }; await col("cfg").insertOne(v); }
  vapid = v; webpush.setVapidDetails("mailto:admin@flash.local", v.publicKey, v.privateKey);
}
async function realPush(uid, title, body) {
  const u = await col("users").findOne({ _id: uid }); if (!vapid || !u || !u.sub) return;
  webpush.sendNotification(u.sub, JSON.stringify({ title, body })).catch(e => { if (e.statusCode === 404 || e.statusCode === 410) col("users").updateOne({ _id: uid }, { $unset: { sub: 1 } }); });
}
app.get("/ph/key", (q, r) => r.json({ key: vapid && vapid.publicKey }));
app.post("/api/push", auth, wrap(async (q, r) => {
  const sub = q.body.sub; if (!sub || !/^https:\/\/[\w.-]*(push\.apple\.com|googleapis\.com|mozilla\.com|windows\.com)\//.test(sub.endpoint)) return r.status(400).json({ error: "اشتراك غير صالح" });
  await col("users").updateOne({ _id: q.me._id }, { $set: { sub } }); r.json({ ok: 1 });
}));
app.get("/ph/sw.js", (q, r) => r.type("js").send(`self.addEventListener("push", e => { const d = e.data.json(); e.waitUntil(self.registration.showNotification(d.title, { body: d.body })); });
self.addEventListener("notificationclick", e => { e.notification.close(); e.waitUntil(clients.openWindow("/go/phone")); });`));
const ICON = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 150 150"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#60a5fa"/><stop offset="1" stop-color="#1d4ed8"/></linearGradient></defs><rect width="150" height="150" fill="#0a1020"/><rect x="42" y="18" width="66" height="114" rx="14" fill="none" stroke="#e5e7eb" stroke-width="6"/><path fill="url(#g)" transform="translate(45,45) scale(.6)" d="M58 8L26 55H46L40 92L74 42H54L64 8Z"/><rect x="62" y="25" width="26" height="6" rx="3" fill="#e5e7eb"/></svg>`;
let iconPng = null;
app.get("/ph/icon.png", wrap(async (q, r) => { iconPng = iconPng || await require("sharp")(Buffer.from(ICON)).png().toBuffer(); r.type("png").send(iconPng); }));
app.get("/ph/app.json", (q, r) => r.json({ id: "/go/phone", name: "جوال فلاش", short_name: "جوال فلاش", start_url: "/go/phone", scope: "/", display: "standalone", background_color: "#05080f", theme_color: "#05080f", icons: [{ src: "/ph/icon.png", sizes: "512x512", type: "image/png" }] }));
// رقم النسخة يتغير تلقائياً إذا تعدل أي ملف
const VERSION = ["phone.js", "flash.js", "bank.js"].reduce((h, f) => { try { h.update(fs.readFileSync(path.join(__dirname, f))); } catch (e) {} return h; }, crypto.createHash("sha1")).digest("hex").slice(0, 12);
app.get("/ph/version", (q, r) => r.set("Cache-Control", "no-store").json({ v: VERSION }));
// ===================== الواجهة =====================
function client() {
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
  let cur = null, listening = false, polling = false, ct = null, me = null, key = localStorage.getItem("k") || "", timer = null, stream = null, facing = "environment", seen = "", ac = null;
  const api = async (u, body) => {
    const r = await fetch("/api/" + u, { method: body ? "POST" : "GET", headers: { "Content-Type": "application/json", "x-key": key }, body: body && JSON.stringify(body) });
    const j = await r.json(); if (r.status === 401 && key) { localStorage.removeItem("k"); location.reload(); }
    if (!r.ok) { toast(j.error); throw new Error(j.error); } return j;
  };
  const toast = m => { const t = $("#toast"); t.textContent = m; t.className = "on"; setTimeout(() => t.className = "", 2500); };
  const t12 = d => (d.getHours() % 12 || 12) + ":" + String(d.getMinutes()).padStart(2, "0") + (d.getHours() < 12 ? " ص" : " م");
  // طقس الرياض الحقيقي
  let wx = { t: "--", d: "" };
  const loadWeather = async () => {
    try {
      const c = (await (await fetch("https://api.open-meteo.com/v1/forecast?latitude=24.7136&longitude=46.6753&current=temperature_2m,weather_code")).json()).current, k = c.weather_code;
      wx = { t: Math.round(c.temperature_2m), d: k === 0 ? "☀️ صحو" : k < 4 ? "⛅ غائم جزئياً" : k < 50 ? "🌫️ ضباب" : k < 80 ? "🌧️ أمطار" : "⛈️ عواصف" };
      if ($("#wt")) { $("#wt").textContent = wx.t + "°"; $("#wd").textContent = wx.d; }
    } catch (e) {}
  };
  loadWeather(); setInterval(loadWeather, 900000);
  const stop = () => { cur = null; clearInterval(timer); if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; };
  const open = (title, html) => { stop(); $("#win").className = "on"; $("#title").textContent = title; $("#win").dataset.app = title; $("#body").innerHTML = html; };
  const close = () => { stop(); if ($("#yp")) $("#yp").innerHTML = ""; $("#win").className = ""; };
  const form = (title, fields, okText) => new Promise(done => {
    const m = $("#modal");
    m.innerHTML = `<form><h3>${esc(title)}</h3>${(fields || []).map((f, i) => `<input name="f${i}" type="${f[1] || "text"}" placeholder="${esc(f[0])}" maxlength="120" required ${f[1] === "password" ? 'inputmode="numeric"' : ""}>`).join("")}<button class="wide">${okText || "تم"}</button><button type="button" class="wide" id="no">إلغاء</button></form>`;
    m.className = "on";
    const end = v => { m.className = ""; done(v); };
    m.firstChild.onsubmit = e => { e.preventDefault(); end([...e.target.querySelectorAll("input")].map(x => x.value)); };
    $("#no").onclick = () => end(null);
  });
  const ask = m => form(m, [], "تأكيد");
  // الاستديو (محفوظ بجهازك)
  const db = () => new Promise((ok, no) => { const q = indexedDB.open("flashphone", 1); q.onupgradeneeded = () => q.result.createObjectStore("p", { autoIncrement: true }); q.onsuccess = () => ok(q.result); q.onerror = no; });
  const savePhoto = async d => (await db()).transaction("p", "readwrite").objectStore("p").add(d);
  const small = file => new Promise(ok => { const i = new Image(); i.onload = () => { const k = Math.min(1, 720 / Math.max(i.width, i.height)), c = document.createElement("canvas"); c.width = i.width * k; c.height = i.height * k; c.getContext("2d").drawImage(i, 0, 0, c.width, c.height); ok(c.toDataURL("image/jpeg", .7)); }; i.src = URL.createObjectURL(file); });

  async function feed(title, ch, withImg) {
    const kind = /^(dm|dark)_/.test(ch) ? "chat" : ch;
    open(title, `<div id="list" class="${kind}"></div><div class="composer">${withImg ? '<label class="btn">＋<input id="f" type="file" accept="image/*" hidden></label>' : ""}<input id="m" placeholder="${kind === "chat" ? "رسالة" : "اكتب هنا"}"><button id="s">➤</button></div>`);
    let old = "";
    const load = async () => {
      const a = await api("ch/" + ch), sig = JSON.stringify(a.map(x => [x._id, x.likes.length])); if (sig === old || !$("#list")) return; old = sig;
      if (kind === "chat") a.reverse();
      $("#list").innerHTML = a.map(x => `<div class="post ${x.uid === me._id || x.name === "مجهول #" + me.dark ? "mine" : ""}"><div class="who"><i class="av">${esc(x.name[0])}</i><b>${esc(x.name)}</b><small>${t12(new Date(x.at))}</small></div>${x.img ? `<img src="${esc(x.img)}">` : ""}${x.text ? `<p>${esc(x.text)}</p>` : ""}${kind === "chat" ? "" : `<span class="like" data-like="${x._id}">♥ ${x.likes.length}</span>`}</div>`).join("") || "<p class='dim'>ما فيه شي للحين</p>";
      document.querySelectorAll("[data-like]").forEach(e => e.onclick = async () => { await api("like/" + e.dataset.like, {}); load(); });
      if (kind === "chat") $("#body").scrollTop = 1e9;
    };
    const send = async img => { await api("ch/" + ch, { text: $("#m").value, img }); $("#m").value = ""; load(); };
    $("#s").onclick = () => send();
    if (withImg) $("#f").onchange = async e => send(await small(e.target.files[0]));
    cur = { ch, load }; await load(); clearInterval(timer); timer = setInterval(load, 8000);
  }
  function mirrorFree(v, c, cam) {
    const x = c.getContext("2d");
    const draw = () => {
      if (!c.isConnected || v.srcObject !== cam || !cam.active) return;
      if (v.videoWidth) { if (c.width !== v.videoWidth) { c.width = v.videoWidth; c.height = v.videoHeight; } x.drawImage(v, 0, 0); }
      requestAnimationFrame(draw);
    };
    v.play().catch(() => {}); draw();
  }
  async function camera(onShot) {
    open("الكاميرا", `<video id="v" class="raw" autoplay playsinline muted></video><canvas id="vc"></canvas><div class="bar mid"><button id="g">🖼️</button><button id="shot"></button><button id="flip">🔄</button></div>`);
    const start = async () => {
      if (stream) stream.getTracks().forEach(t => t.stop());
      try {
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing }, audio: false });
        if (!$("#v")) return s.getTracks().forEach(t => t.stop());
        stream = s; $("#v").srcObject = s; mirrorFree($("#v"), $("#vc"), s);
      } catch (e) { toast("اسمح للكاميرا وافتح الموقع برابط https"); }
    };
    $("#flip").onclick = () => { facing = facing === "user" ? "environment" : "user"; start(); };
    $("#g").onclick = photos;
    $("#shot").onclick = async () => { const v = $("#v"), c = document.createElement("canvas"); if (!v.videoWidth) return; c.width = v.videoWidth; c.height = v.videoHeight; c.getContext("2d").drawImage(v, 0, 0); if (onShot) { const k = Math.min(1, 720 / Math.max(c.width, c.height)), t = document.createElement("canvas"); t.width = c.width * k; t.height = c.height * k; t.getContext("2d").drawImage(c, 0, 0, t.width, t.height); return onShot(t.toDataURL("image/jpeg", .7)); } await savePhoto(c.toDataURL("image/jpeg", .9)); toast("انحفظت بالاستديو ✅"); };
    start();
  }
  async function photos() {
    open("الصور", `<div class="grid3" id="ph"></div>`);
    const q = (await db()).transaction("p").objectStore("p").getAll();
    q.onsuccess = () => { if ($("#ph")) $("#ph").innerHTML = q.result.reverse().map(d => `<img src="${d}">`).join("") || "<p class='dim'>صوّر أول صورة</p>"; document.querySelectorAll("#ph img").forEach(i => i.onclick = () => { const v = $("#story"); v.innerHTML = `<b>✕ إغلاق</b><img src="${i.src}"><a href="${i.src}" download="flash.jpg">⬇ تنزيل</a>`; v.className = "on"; v.firstChild.onclick = () => v.className = ""; v.onclick = null; }); };
  }
  async function contacts() {
    const a = await api("users");
    open("الجهات", `<input id="q" placeholder="بحث"><div id="list"></div>`);
    const draw = () => { $("#list").innerHTML = a.filter(u => u._id !== me._id && u.name.includes($("#q").value)).map(u => `<div class="card row" data-u="${u._id}"><div><b>${esc(u.name)}</b><p class="dim">الرقم العسكري: ${u.civil}</p></div>💬</div>`).join(""); document.querySelectorAll("[data-u]").forEach(e => e.onclick = () => feed("محادثة", "dm_" + [me._id, e.dataset.u].sort().join("_"), true)); };
    $("#q").oninput = draw; draw();
  }
  async function bank() {
    me = { ...me, ...(await api("me")) };
    open("بنك فلاش", `<div class="vcard"><small>بنك فلاش</small><i class="chip"></i><h1>$${me.bal.toLocaleString("en")}</h1><div class="row"><span>${esc(me.name)}</span><span dir="ltr">FL •• ${me._id}</span></div></div><div class="acts"><button id="t">↗<small>تحويل</small></button><button id="cp">⧉<small>نسخ المدني</small></button><button id="rf">⟳<small>تحديث</small></button></div><h3>العمليات</h3>` + me.tx.slice(-30).reverse().map(x => `<div class="row item"><i class="dot ${x.v > 0 ? "in" : "out"}">${x.v > 0 ? "↓" : "↑"}</i><b>${esc(x.t)}</b><span class="${x.v > 0 ? "in" : "out"}" dir="ltr">${x.v > 0 ? "+" : ""}${x.v}$</span></div>`).join(""));
    $("#t").onclick = async () => { const f = await form("حوالة جديدة", [["مدني المستلم"], ["المبلغ", "number"]], "تحويل"); if (f) { await api("transfer", { civil: f[0], amount: f[1] }); toast("تم التحويل ✅"); bank(); } };
    $("#cp").onclick = () => navigator.clipboard.writeText(me.civil).then(() => toast("انتسخ " + me.civil));
    $("#rf").onclick = bank;
  }
  function jahez() {
    const MENU = [["🍔", "برجر فلاش", 25], ["🍕", "بيتزا", 40], ["🌯", "شاورما", 12], ["🍗", "بروستد", 30], ["☕", "قهوة", 15], ["🥤", "مشروب", 6]], cart = {};
    open("جاهز", `<div class="hero">وش تشتهي اليوم؟</div><div class="menu">${MENU.map((m, i) => `<button data-m="${i}"><span>${m[0]}</span><b>${m[1]}</b><small>${m[2]}$</small></button>`).join("")}</div><button id="od" class="wide">السلة فاضية</button><button id="all" class="wide">طلبات الحي</button>`);
    const items = () => Object.keys(cart).map(i => MENU[i][1] + " ×" + cart[i]).join("، "), sum = () => Object.keys(cart).reduce((t, i) => t + MENU[i][2] * cart[i], 0);
    document.querySelectorAll("[data-m]").forEach(b => b.onclick = () => { cart[b.dataset.m] = (cart[b.dataset.m] || 0) + 1; $("#od").textContent = "اطلب (" + sum() + "$) — " + items(); });
    $("#od").onclick = async () => { if (!sum()) return; const f = await form("وين نوصل الطلب؟", [["الموقع"]], "اطلب"); if (!f) return; await api("ch/jahez", { text: "طلب: " + items() + " | " + sum() + "$ | " + f[0] }); feed("طلبات الحي", "jahez"); };
    $("#all").onclick = () => feed("طلبات الحي", "jahez");
  }
  function idCard() {
    open("الهوية", `<div class="idc"><small>⚡ فلاش — الهوية الرقمية</small><h1>${esc(me.name)}</h1><p>الالرقم العسكري: ${me.civil}</p></div><button id="sv" class="wide">حفظ البطاقة بالاستديو</button><button id="out" class="wide">تبديل الحساب من فلاش</button>`);
    $("#sv").onclick = async () => { const c = document.createElement("canvas"); c.width = 860; c.height = 540; const x = c.getContext("2d"); x.fillStyle = "#0a1628"; x.fillRect(0, 0, 860, 540); x.strokeStyle = "#e8b84a"; x.lineWidth = 8; x.strokeRect(20, 20, 820, 500); x.fillStyle = "#e8b84a"; x.direction = "rtl"; x.textAlign = "right"; x.font = "bold 44px sans-serif"; x.fillText("⚡ فلاش — الهوية الرقمية", 800, 110); x.fillStyle = "#fff"; x.font = "bold 70px sans-serif"; x.fillText(me.name, 800, 280); x.font = "40px sans-serif"; x.fillText("الرقم العسكري: " + me.civil, 800, 390); await savePhoto(c.toDataURL("image/jpeg", .9)); toast("انحفظت ✅"); };
    $("#out").onclick = () => location.href = "/go/flash";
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
  const WALLS = { "أزرق": "radial-gradient(120% 60% at 0% 75%,#5ec8d8,transparent 60%),radial-gradient(120% 70% at 100% 100%,#2b6fd6,transparent 60%),radial-gradient(90% 50% at 90% 20%,#7a4fd0,transparent 60%),#081a3a", "ذهبي": "linear-gradient(160deg,#4a3808,#0a0804)", "بنفسجي": "linear-gradient(160deg,#3b1670,#08050f)", "أحمر": "linear-gradient(160deg,#5c0f16,#0b0405)", "أسود": "#000" };
  const apply = () => { $("#phone").style.background = pref("wimg", "") ? `url(${pref("wimg", "")}) center/cover` : WALLS[pref("wall", "أزرق")]; document.documentElement.style.setProperty("--fs", pref("fs", "1")); document.documentElement.style.setProperty("--a", pref("accent", "#e8b84a")); $("#widgets").style.display = pref("wg", "1") === "1" ? "" : "none"; };
  const on = (k, d) => pref(k, d) === "1", put = (k, v) => { try { localStorage.setItem("p_" + k, v); } catch (e) { toast("الذاكرة ممتلئة"); } apply(); };
  const row = (id, ic, c, t, v) => `<button class="sr" id="${id}"><i style="background:${c}">${ic}</i><span>${t}</span><small>${v || ""}</small><em>‹</em></button>`;
  const tog = (id, t, v) => `<button class="sr" id="${id}"><span>${t}</span><u class="${v ? "on" : ""}"></u></button>`;
  const box = h => `<div class="sg">${h}</div>`;
  const tap = (id, f) => { const el = $("#" + id); if (el) el.onclick = f; };
  function page(title, html) {
    open("الإعدادات", `<button id="bk">› رجوع</button><h2>${title}</h2>${html}`);
    tap("bk", settings);
  }
  function settings() {
    open("الإعدادات", `<input id="ss" placeholder="🔎 بحث"><div id="sm">${box(`<button class="sr" id="me"><i class="av">${esc(me.name[0])}</i><span><b>${esc(me.name)}</b><br><small>حسابي العسكري</small></span><em>‹</em></button>`)}${box(tog("air", "✈️ وضع الطيران", on("air", "0")) + row("nt", "🔔", "#ff3b30", "الإشعارات") + row("snp", "🔊", "#ff2d55", "الأصوات", on("mute", "0") ? "صامت" : ""))}${box(row("wl", "🖼️", "#32ade6", "الخلفية") + row("ds", "☀️", "#0a84ff", "الشاشة والعرض"))}${box(row("se", "🔒", "#34c759", "الوجه ورمز الدخول") + row("pv", "✋", "#5856d6", "الخصوصية"))}${box(row("ap", "🧩", "#8e8e93", "التطبيقات والتخزين") + row("ab", "ℹ️", "#636366", "حول الجوال"))}</div>`);
    $("#ss").oninput = e => document.querySelectorAll("#sm .sr").forEach(r => r.style.display = r.textContent.includes(e.target.value) ? "" : "none");
    tap("me", accountPage); tap("nt", notePage); tap("snp", soundPage); tap("wl", wallPage); tap("ds", showPage); tap("se", secPage); tap("pv", privPage); tap("ap", appsPage); tap("ab", aboutPage);
    tap("air", () => { put("air", on("air", "0") ? "0" : "1"); settings(); });
  }
  const info = (t, v) => `<div class="sr"><span>${t}</span><small>${esc(v)}</small></div>`;
  function accountPage() {
    page("حسابي العسكري", `<div class="mid"><i class="av big">${esc(me.name[0])}</i></div>` + box(info("الاسم", me.name) + info("الرتبة", me.rank || "عسكري") + info("القطاع", me.unit || "غير محدد") + info("الرقم العسكري", me.civil) + info("الرصيد", me.bal + "$")));
  }
  function notePage() {
    page("الإشعارات", box(row("np", "🔔", "#ff3b30", "تفعيل إشعارات جهازك") + tog("mn", "تنبيه الرسائل داخل الجوال", on("msgn", "1"))));
    tap("np", enablePush); tap("mn", () => { put("msgn", on("msgn", "1") ? "0" : "1"); notePage(); });
  }
  function soundPage() {
    page("الأصوات", box(tog("sm1", "الوضع الصامت", on("mute", "0")) + tog("snd", "صوت الإنذار", on("snd", "1"))) + box(`<label class="sl">مستوى الصوت<input type="range" id="vl" min="0" max="100" value="${vol * 100}"></label>`));
    tap("sm1", () => { put("mute", on("mute", "0") ? "0" : "1"); player.muted = on("mute", "0"); soundPage(); });
    tap("snd", () => { put("snd", on("snd", "1") ? "0" : "1"); soundPage(); });
    $("#vl").oninput = e => { vol = e.target.value / 100; player.volume = vol; };
  }
  function wallPage() {
    page("الخلفية", `<div class="walls">${Object.keys(WALLS).map(w => `<button data-w="${w}" style="background:${WALLS[w]}">${w}</button>`).join("")}</div>` + box(`<label class="sl">صورة من جهازك<input type="file" id="wf" accept="image/*"></label>`));
    document.querySelectorAll("[data-w]").forEach(x => x.onclick = () => { localStorage.removeItem("p_wimg"); put("wall", x.dataset.w); toast("تم ✅"); });
    $("#wf").onchange = e => {
      const f = e.target.files[0]; if (!f) return;
      const img = new Image(); img.onload = () => { const c = document.createElement("canvas"), k = Math.min(1, 1200 / Math.max(img.width, img.height)); c.width = img.width * k; c.height = img.height * k; c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); put("wimg", c.toDataURL("image/jpeg", .75)); URL.revokeObjectURL(img.src); toast("تم ✅"); };
      img.src = URL.createObjectURL(f);
    };
  }
  function showPage() {
    page("الشاشة والعرض", box(`<label class="sl">السطوع<input type="range" id="br" min="35" max="100" value="${pref("bri", "100")}"></label><label class="sl">حجم الخط<input type="range" id="fz" min="0.85" max="1.25" step="0.05" value="${pref("fs", "1")}"></label><label class="sl">لون الأطراف<input type="color" id="ac" value="${pref("accent", "#e8b84a")}"></label>`) + box(tog("wg", "إظهار الودجت", on("wg", "1"))));
    $("#br").oninput = e => { put("bri", e.target.value); $("#phone").style.filter = `brightness(${e.target.value}%)`; };
    $("#fz").oninput = e => put("fs", e.target.value);
    $("#ac").oninput = e => put("accent", e.target.value);
    tap("wg", () => { put("wg", on("wg", "1") ? "0" : "1"); showPage(); });
  }
  function secPage() {
    page("الوجه ورمز الدخول", box(row("pc", "🔢", "#34c759", pref("pin", "") ? "تغيير أو حذف الرمز" : "إضافة رمز دخول") + row("face", "🙂", "#30b0c7", pref("facev", "") ? "إلغاء بصمة الوجه" : "تفعيل بصمة الوجه") + row("lk", "🔒", "#8e8e93", "قفل الجوال الآن")));
    tap("lk", lock);
    $("#pc").onclick = async () => {
      if (pref("pin", "") && await pinPad("الرمز الحالي") !== pref("pin", "")) return toast("الرمز غلط");
      const n = await pinPad("رمز جديد"); if (!n) return;
      if (await pinPad("أعد كتابة الرمز") !== n) return toast("الرمزين مو متطابقين");
      set("pin", n); secPage();
    };
    $("#face").onclick = async () => {
      if (!pref("pin", "")) return toast("أضف رمز دخول أول");
      if (await pinPad("أدخل الرمز") !== pref("pin", "")) return toast("الرمز غلط");
      if (pref("facev", "")) { localStorage.removeItem("p_facev"); return secPage(); }
      if (!await ask("🔒 صورتك ما تنحفظ ولا تنرسل. تنحفظ بصمة رقمية لوجهك في جهازك بس. تفعّلها؟")) return;
      const d = await scan(2); if (!d) return;
      set("facev", JSON.stringify(d)); toast("تسجل وجهك ✅"); secPage();
    };
  }
  function privPage() {
    page("الخصوصية", box(row("mc", "🎤", "#ff9500", "إذن المايك") + row("cmr", "📷", "#3f3f46", "إذن الكاميرا")) + `<p class="dim">المكالمات تتسجل، والرسائل تشوفها إدارة اللعبة.</p>`);
    const perm = async c => { try { (await navigator.mediaDevices.getUserMedia(c)).getTracks().forEach(t => t.stop()); toast("مسموح ✅"); } catch (e) { toast("مقفل، فعّله من إعدادات Safari"); } };
    tap("mc", () => perm({ audio: true })); tap("cmr", () => perm({ video: true }));
  }
  function appsPage() {
    const list = got().filter(n => EXTRA.some(a => a[0] === n));
    page("التطبيقات والتخزين", box(list.map((n, i) => `<button class="sr" data-rm="${i}"><span>${esc(label(n))}</span><small class="red">حذف</small></button>`).join("") || info("ما حملت تطبيقات", "")) + box(row("clr", "🗑️", "#ff3b30", "مسح الاستديو")));
    document.querySelectorAll("[data-rm]").forEach(x => x.onclick = async () => { const n = list[x.dataset.rm]; if (!(await unlocked(n)) || !(await ask("تحذف " + label(n) + "؟"))) return; save("apps", got().filter(y => y !== n)); home(); appsPage(); });
    tap("clr", async () => { if (!await ask("تمسح كل الصور؟")) return; (await db()).transaction("p", "readwrite").objectStore("p").clear(); toast("انمسحت"); });
  }
  function aboutPage() {
    page("حول الجوال", box(info("الاسم", "جوال فلاش") + info("الإصدار", window.VER) + info("رقم الجهاز", me._id)) + box(row("rl", "🔄", "#0a84ff", "تحديث الصفحة")));
    tap("rl", () => location.reload());
  }
  function calc() {
    open("الحاسبة", `<h1 id="n"></h1><div class="grid3 keys">${"C⌫÷×789-456+123=0.".split("").map(k => `<button class="${"÷×-+=".includes(k) ? "op" : ""}">${k}</button>`).join("")}</div>`);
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
  const others = async () => (await api("users")).filter(u => u._id !== me._id);
  const dm = id => "dm_" + [me._id, id].sort().join("_");
  async function snap(tab) {
    tab = tab || "cam";
    const nav = () => { $("#win").dataset.app = "سناب " + tab; $("#body").insertAdjacentHTML("beforeend", `<div class="snav">${[["chat", "💬", "الدردشة"], ["cam", "📸", "الكاميرا"], ["story", "👥", "القصص"]].map(t => `<button data-t="${t[0]}" class="${t[0] === tab ? "on" : ""}">${t[1]}<small>${t[2]}</small></button>`).join("")}</div>`); document.querySelectorAll("[data-t]").forEach(b => b.onclick = () => snap(b.dataset.t)); };
    const chat = (id, name) => { feed(name, dm(id), true); $("#win").dataset.app = "سناب محادثة"; };
    const stories = async () => (await api("ch/snap")).filter(x => x.img && Date.now() - x.at < 864e5);
    const view = x => { const v = $("#story"); v.innerHTML = `<div class="prog"></div><b>${esc(x.name)}</b><img src="${esc(x.img)}">`; v.className = "on"; const t = setTimeout(() => v.className = "", 5000); v.onclick = () => { v.className = ""; clearTimeout(t); }; };
    if (tab === "cam") {
      await camera(img => {
        open("سناب", `<div class="snapview"><img src="${img}"><input id="cap" placeholder="أضف تعليق..." maxlength="40"></div><div class="row"><button id="st" class="wide">➕ قصتي</button><button id="fr" class="wide">إرسال إلى ➤</button></div>`);
        const bake = () => new Promise(ok => { const t = $("#cap").value, i = new Image(); i.onload = () => { if (!t) return ok(img); const c = document.createElement("canvas"); c.width = i.width; c.height = i.height; const x = c.getContext("2d"); x.drawImage(i, 0, 0); x.fillStyle = "#0009"; x.fillRect(0, c.height * .6, c.width, c.height * .1); x.fillStyle = "#fff"; x.textAlign = "center"; x.font = c.width / 18 + "px sans-serif"; x.fillText(t, c.width / 2, c.height * .665, c.width - 20); ok(c.toDataURL("image/jpeg", .7)); }; i.src = img; });
        $("#st").onclick = async () => { await api("ch/snap", { img: await bake() }); snap("story"); };
        $("#fr").onclick = async () => { const pic = await bake(), a = await others(); open("إرسال إلى", a.map(u => `<div class="srow" data-u="${u._id}"><i class="bit">👻</i><b>${esc(u.name)}</b></div>`).join("")); document.querySelectorAll("[data-u]").forEach(e => e.onclick = async () => { await api("ch/" + dm(e.dataset.u), { img: pic }); chat(e.dataset.u, e.querySelector("b").textContent); }); };
      });
      return nav();
    }
    const st = await stories(), a = tab === "chat" ? await others() : [];
    if (tab === "story") open("القصص", `<div class="sgrid">${st.map((x, i) => `<div data-i="${i}" style="background-image:url(${esc(x.img)})"><b>${esc(x.name)}</b></div>`).join("")}</div>${st.length ? "" : "<p class='dim'>ما فيه قصص، صوّر أول وحدة 📸</p>"}`);
    else open("الدردشة", `<div class="rings">${st.map((x, i) => `<div data-i="${i}"><i style="background-image:url(${esc(x.img)})"></i><small>${esc(x.name)}</small></div>`).join("")}</div>${a.map(u => `<div class="srow" data-u="${u._id}"><i class="bit">👻</i><div><b>${esc(u.name)}</b><small>💬 اضغط للدردشة</small></div><span>📷</span></div>`).join("")}`);
    document.querySelectorAll("[data-i]").forEach(e => e.onclick = () => view(st[e.dataset.i]));
    document.querySelectorAll("[data-u]").forEach(e => e.onclick = () => chat(e.dataset.u, e.querySelector("b").textContent));
    nav();
  }
  let busy = false, cid = "", tape = null, vol = 0.5, pc = null, mic = null, ringing = false, peer = "";
  const beep = (f, len) => { if (!ac || pref("mute", "0") === "1") return; const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = f; g.gain.value = vol * .5; o.connect(g); g.connect(ac.destination); o.start(); o.stop(ac.currentTime + len); };
  const hang = tell => { clearInterval(ct); ct = null; if (tape && tape.state !== "inactive") tape.stop(); tape = null; if (tell) api("call", { to: peer, end: 1 }).catch(() => {}); if (pc) pc.close(); if (mic) mic.getTracks().forEach(t => t.stop()); pc = mic = null; ringing = false; $("#call").className = ""; };
  const callUI = (name, state, answer) => {
    const c = $("#call"), btn = (id, ic, label, cls) => `<span><button id="${id}" class="${cls || ""}">${ic}</button><small>${label}</small></span>`;
    c.innerHTML = `<div class="chead"><i class="av big">${esc(name[0])}</i><h1>${esc(name)}</h1><p id="cs">${state}</p><small>🔴 المكالمة مسجلة ومتاحة للإدارة</small></div><p id="digits"></p><audio id="au" autoplay playsinline></audio>${answer ? "" : `<div class="cgrid">${btn("cmute", "🎙️", "كتم")}${btn("cpad", "⌨️", "لوحة الأرقام")}${btn("cmsg", "💬", "رسالة")}</div>`}<div class="cend">${btn("end", "📞", answer ? "رفض" : "إنهاء", "red")}${answer ? btn("yes", "📞", "قبول", "green") : ""}</div>`;
    c.className = "on"; $("#end").onclick = () => hang(true);
    if (answer) return;
    $("#cmute").onclick = e => { if (!mic) return; const t = mic.getAudioTracks()[0]; t.enabled = !t.enabled; e.currentTarget.classList.toggle("act", !t.enabled); };
    $("#cpad").onclick = () => { const d = $("#digits"); if (d.firstChild) return d.innerHTML = ""; d.innerHTML = "123456789*0#".split("").map(k => `<button>${k}</button>`).join(""); d.querySelectorAll("button").forEach((b, i) => b.onclick = () => beep(600 + i * 40, .12)); };
    $("#cmsg").onclick = () => { $("#call").classList.add("mini"); feed(name, dm(peer), true); };
    c.onclick = e => { if (c.classList.contains("mini") && e.target.tagName !== "BUTTON") c.classList.remove("mini"); };
  };
  async function makePeer() {
    pc = new RTCPeerConnection({ iceServers: window.ICE });
    pc.onconnectionstatechange = () => { if (!pc) return; if (pc.connectionState === "connected" && !ct) { const at = Date.now(); ct = setInterval(() => { const n = (Date.now() - at) / 1000 | 0; if ($("#cs")) $("#cs").textContent = String(n / 60 | 0).padStart(2, "0") + ":" + String(n % 60).padStart(2, "0"); }, 500); } if (pc.connectionState === "failed") { toast("الشبكة منعت الاتصال (تحتاج TURN)"); hang(true); } };
    mic.getTracks().forEach(t => pc.addTrack(t, mic));
    pc.ontrack = e => { $("#au").srcObject = e.streams[0]; $("#au").play().catch(() => {});
      if (!cid || tape) return;
      try {
        ac = ac || new (window.AudioContext || window.webkitAudioContext)(); ac.resume(); const d = ac.createMediaStreamDestination(), parts = [], id = cid; [mic, e.streams[0]].forEach(m => ac.createMediaStreamSource(m).connect(d));
        tape = new MediaRecorder(d.stream, { audioBitsPerSecond: 16000 }); const t = tape;
        t.ondataavailable = x => parts.push(x.data);
        t.onstop = () => { const f = new FileReader(); f.onload = () => api("rec", { id, data: "data:" + ((t.mimeType || "audio/mp4").split(";")[0]) + ";base64," + f.result.slice(f.result.indexOf("base64,") + 7) }).catch(() => toast("ما انحفظ تسجيل المكالمة")); f.readAsDataURL(new Blob(parts, { type: t.mimeType })); };
        t.start(1000); setTimeout(() => t.state !== "inactive" && t.stop(), 300000);
      } catch (x) {}
    };
  }
  const ready = async d => { await pc.setLocalDescription(d); await new Promise(ok => { if (pc.iceGatheringState === "complete") return ok(); pc.onicegatheringstatechange = () => pc.iceGatheringState === "complete" && ok(); setTimeout(ok, 2500); }); return pc.localDescription; };
  const getMic = async () => { try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); ac.resume(); } catch (e) {} try { mic = await navigator.mediaDevices.getUserMedia({ audio: true }); return true; } catch (e) { toast("المايك مقفل: من إعدادات Safari اسمح للمايك لهذا الموقع"); return false; } };
  async function call(u) {
    if (pref("air", "0") === "1") return toast("✈️ وضع الطيران شغال");
    if (pc || busy || ringing) return; busy = true; cid = "";
    if (await getMic()) {
      peer = u._id; callUI(u.name, "جاري الاتصال...");
      try { await makePeer(); const offer = await ready(await pc.createOffer()); cid = (await api("call", { to: peer, offer })).id; } catch (e) { hang(); toast("ما قدرنا نبدأ المكالمة"); }
    }
    busy = false;
  }
  async function phoneApp() {
    const list = await others();
    open("الاتصالات", `<input id="cq" placeholder="🔎 ابحث بالاسم"><div class="card row cl" id="sup"><b>🎧 إدارة الدعم الفني</b>📞</div>${list.map((u, i) => `<div class="card row cl" data-u="${i}"><b>${esc(u.name)}</b>📞</div>`).join("")}<button class="wide" id="kp">لوحة الأرقام</button>`);
    $("#sup").onclick = support;
    document.querySelectorAll("[data-u]").forEach(e => e.onclick = () => call(list[e.dataset.u]));
    $("#cq").oninput = e => document.querySelectorAll(".cl").forEach(el => el.style.display = el.textContent.includes(e.target.value.trim()) ? "" : "none");
    $("#kp").onclick = dial;
  }
  const poll = async () => {
    if (!me || polling) return; polling = true;
    try {
      const was = busy, c = await api("call");
      if (c.in && !c.in.answer && !pc && !ringing && !ivr && pref("air", "0") !== "1") { ringing = true; peer = c.in.from; const offer = c.in.offer; callUI(c.in.name, "مكالمة واردة", true); $("#yes").onclick = async () => { try { busy = true; cid = ""; if (!await getMic()) { busy = false; return; } ringing = false; callUI(c.in.name, "جاري التوصيل..."); await makePeer(); await pc.setRemoteDescription(offer); await api("call", { answer: await ready(await pc.createAnswer()) }); } catch (e) { hang(true); } busy = false; }; }
      else if (c.out && c.out.answer && pc && !pc.remoteDescription) { await pc.setRemoteDescription(c.out.answer); $("#cs").textContent = "جاري التوصيل..."; }
      else if (!ivr && (pc || ringing) && !was && !busy && !c.in && !c.out) hang();
      if (ringing) beep(880, .6);
    } catch (e) {}
    polling = false;
  };
  setInterval(poll, 2000);
  const alerts = []; const notify = (title, text, go) => { alerts.unshift({ title, text, go, at: new Date() }); alerts.splice(30); const b = $("#notif"); b.innerHTML = `<b>${esc(title)}</b><p>${esc(text)}</p>`; b.className = "on"; beep(1000, .2); clearTimeout(b.t); b.t = setTimeout(() => b.className = "", 5000); b.onclick = () => { b.className = ""; if (go && $("#lock").className === "off") go(); }; };
  const onEvent = e => {
    if (e.t === "call") return poll();
    if (e.t === "sync") return sync();
    if (e.t === "money") return notify("🏛️ بنك فلاش", e.text, bank);
    if (cur && cur.ch === e.ch && $("#lock").className === "off") return cur.load().catch(() => {});
    if (e.name && pref("msgn", "1") === "1") { const locked = $("#lock").className !== "off"; notify("💬 " + e.name, locked ? "رسالة جديدة" : e.text, () => feed(e.name, e.ch, true)); }
  };
  // ===== السحب: من اليسار لوحة التحكم، من النص واليمين الإشعارات =====
  const pane = document.createElement("div"); pane.id = "pane"; $("#phone").appendChild(pane);
  const dim = () => $("#phone").style.filter = `brightness(${pref("bri", "100")}%)`; dim();
  const hide = () => pane.className = "";
  function showNotes() {
    pane.innerHTML = `<h2>الإشعارات</h2>${alerts.map((n, i) => `<div class="nt" data-i="${i}"><b>${esc(n.title)}</b><p>${esc(n.text)}</p><small>${t12(n.at)}</small></div>`).join("") || "<p class='nt'>ما فيه إشعارات</p>"}<button id="ncl">مسح الكل</button><button id="px">إغلاق</button>`;
    pane.className = "on";
    pane.querySelectorAll("[data-i]").forEach(e => e.onclick = () => { const n = alerts[e.dataset.i]; hide(); if (n.go) n.go(); });
    $("#ncl").onclick = () => { alerts.length = 0; showNotes(); }; $("#px").onclick = hide;
  }
  function control() {
    const muted = pref("mute", "0") === "1";
    const tile = (id, ic, t, on) => `<button id="${id}" class="${on ? "on" : ""}"><i>${ic}</i>${t}</button>`;
    pane.innerHTML = `<h2>لوحة التحكم</h2><div class="cc">${tile("cm", muted ? "🔕" : "🔔", muted ? "صامت" : "الصوت شغال", muted)}${tile("cl", "🔒", "قفل")}${tile("cp", player.paused ? "▶️" : "⏸️", "الأصوات", !player.paused)}${tile("cc1", "📷", "الكاميرا")}${tile("cc2", "🧮", "الحاسبة")}${tile("cc3", "⚙️", "الإعدادات")}</div><label>☀️ السطوع<input type="range" id="br" min="35" max="100" value="${pref("bri", "100")}"></label><label>🔊 الصوت<input type="range" id="vl" min="0" max="100" value="${vol * 100}"></label><button id="px">إغلاق</button>`;
    pane.className = "on";
    $("#cm").onclick = () => { localStorage.setItem("p_mute", muted ? "0" : "1"); player.muted = !muted; control(); };
    $("#cl").onclick = () => { hide(); close(); lock(); };
    $("#cp").onclick = async () => { if (player.paused) { if (now < 0) { songs = await api("songs"); playSong(0); } else await player.play(); } else player.pause(); control(); };
    $("#cc1").onclick = () => { hide(); camera(); }; $("#cc2").onclick = () => { hide(); calc(); }; $("#cc3").onclick = () => { hide(); settings(); };
    $("#br").oninput = e => { localStorage.setItem("p_bri", e.target.value); dim(); };
    $("#vl").oninput = e => { vol = e.target.value / 100; player.volume = vol; };
    $("#px").onclick = hide;
  }
  let sw = null;
  document.addEventListener("touchstart", e => {
    const t = e.touches[0], b = $("#phone").getBoundingClientRect();
    sw = e.touches.length === 1 && me && $("#lock").className === "off" && !pane.className && t.clientY - b.top < 90 ? { x: t.clientX, y: t.clientY, left: t.clientX - b.left < b.width / 3 } : null;
  }, { passive: true });
  document.addEventListener("touchmove", e => {
    if (e.touches.length > 1) return e.preventDefault();
    if (!sw) return;
    e.preventDefault();
    const t = e.touches[0];
    if (t.clientY - sw.y > 60 && Math.abs(t.clientX - sw.x) < 100) { sw.left ? control() : showNotes(); sw = null; }
  }, { passive: false });
  // ===== منع التكبير والنسخ =====
  ["gesturestart", "gesturechange", "dblclick", "contextmenu", "copy", "cut", "selectstart", "dragstart"].forEach(n => document.addEventListener(n, e => { if (!/^(INPUT|TEXTAREA)$/.test(e.target.nodeName) || n.startsWith("gesture")) e.preventDefault(); }, { passive: false }));
  async function listen() {
    if (!me || listening) return; listening = true;
    try {
      const r = await fetch("/api/live", { headers: { "x-key": key } }), rd = r.body.getReader(), dec = new TextDecoder(); let buf = "";
      for (;;) { const { value, done } = await rd.read(); if (done) break; buf += dec.decode(value, { stream: true }); const lines = buf.split("\n"); buf = lines.pop(); if (r.ok) lines.filter(Boolean).forEach(x => onEvent(JSON.parse(x))); }
    } catch (e) {}
    listening = false; setTimeout(listen, 2000);
  }
  const G = {
    "العمليات": "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 8a4 4 0 1 0 0 8M12 12l6-6", "التعاميم": "M4 10v4l12 5V5zM4 10H3v4h1M18 9a4 4 0 0 1 0 6", "البلاغات": "M12 3 2 20h20zM12 10v4M12 17h.1", "فلاش": "M13 2 4 14h6l-1 8 9-12h-6z", "ستور فلاش": "M5 8h14l-1 13H6zM9 8a3 3 0 0 1 6 0", "الإعدادات": "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v4M12 18v4M2 12h4M18 12h4M5 5l3 3M16 16l3 3M19 5l-3 3M8 16l-3 3",
    "الكاميرا": "M3 7h4l2-3h6l2 3h4v13H3zM12 10a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z", "الصور": "M3 4h18v16H3zM3 17l6-6 5 5 3-3 4 4", "الجهات": "M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 21c1-8 15-8 16 0",
    "سناب": "M6 20V10a6 6 0 0 1 12 0v10l-3-2-3 2-3-2z", "تيك توك": "M14 3v12a4 4 0 1 1-4-4M14 3c0 3 2 5 5 5", "إكس": "M4 4l16 16M20 4 4 20", "جاهز": "M6 19a3 3 0 1 0 0-.1M18 19a3 3 0 1 0 0-.1M6 19l4-9h5l3 9M14 5h3",
    "الدارك شات": "M3 12h18M5 12l2-7h10l2 7M7 14a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM17 14a3 3 0 1 0 0 6 3 3 0 0 0 0-6z", "حراج": "M3 3h8l10 10-8 8L3 11zM7 7h.1", "الثعبان": "M4 18h9a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h11", "الرسام": "M4 20c4 0 3-4 6-5l9-11 2 2-11 9c-1 3-2 5-6 5",
    "المسجل": "M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0zM5 11a7 7 0 0 0 14 0M12 18v3", "الحاسبة": "M5 3h14v18H5zM8 7h8M8 12h.1M12 12h.1M16 12h.1M8 16h.1M12 16h.1M16 16h.1", "الملاحظات": "M5 3h14v18H5zM8 8h8M8 12h8M8 16h5", "الإيقاف": "M12 6a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 10v4l3 2M9 2h6",
    "الهاتف": "M5 3h4l2 5-3 2a12 12 0 0 0 6 6l2-3 5 2v4C10 21 3 12 5 3z", "الرسائل": "M3 5h18v12H9l-5 4v-4H3z", "الهوية": "M3 5h18v14H3zM8 9a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM14 10h5M14 14h5", "البنك": "M3 9l9-6 9 6zM5 11v7M10 11v7M14 11v7M19 11v7M3 21h18", "المسؤولين": "M12 2l8 3v6c0 6-4 9-8 11-4-2-8-5-8-11V5z",
  };
  G["يوتيوب"] = "M3 6h18v12H3zM10 9l5 3-5 3z"; G["الأصوات"] = "M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0M20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0";
  const player = new Audio(); let songs = [], now = -1;
  const playSong = i => { if (!songs.length) return; now = (i + songs.length) % songs.length; player.src = "/song/" + songs[now]._id; player.play().catch(() => {}); paintSongs(); };
  player.onended = () => playSong(now + 1);
  player.onplay = player.onpause = () => paintSongs();
  function paintSongs() {
    const el = $("#sl"); if (!el) return;
    el.innerHTML = songs.map((x, i) => `<div class="trk ${i === now ? "on" : ""}" data-s="${i}"><i>${i === now && !player.paused ? "❚❚" : "▶"}</i><b>${esc(x.name)}</b></div>`).join("") || "<p class='dim'>ما فيه أغاني للحين</p>";
    el.querySelectorAll("[data-s]").forEach(e => e.onclick = () => +e.dataset.s !== now ? playSong(+e.dataset.s) : player.paused ? player.play() : player.pause());
    $("#np").textContent = now < 0 ? "اختر أغنية" : songs[now].name;
  }
  async function music() {
    open("الأصوات", `<div class="hero">🎵<b id="np"></b><div><button id="pv">⏮</button><button id="pp">⏯</button><button id="nx">⏭</button></div></div><div id="sl"></div>`);
    const playing = now >= 0 && songs[now] && songs[now]._id;
    songs = await api("songs"); now = songs.findIndex(x => x._id === playing);
    $("#pv").onclick = () => playSong(now - 1); $("#nx").onclick = () => playSong(now + 1);
    $("#pp").onclick = () => now < 0 ? playSong(0) : player.paused ? player.play() : player.pause();
    paintSongs();
  }
  const ytId = t => (/(?:youtu\.be\/|[?&]v=|shorts\/|embed\/)([\w-]{11})/.exec(t) || [])[1];
  const plain = t => new DOMParser().parseFromString(String(t), "text/html").documentElement.textContent;
  function youtube() {
    open("يوتيوب", `<div id="yp"></div><div class="ybar"><input id="yq" placeholder="ابحث أو الصق رابط"><button id="yg">بحث</button></div><div id="yl"></div>`);
    const play = id => { player.pause(); $("#yp").innerHTML = `<iframe src="https://www.youtube.com/embed/${id}?playsinline=1&autoplay=1" referrerpolicy="strict-origin-when-cross-origin" allow="autoplay; encrypted-media; fullscreen" allowfullscreen></iframe>`; };
    $("#yg").onclick = async () => {
      const t = $("#yq").value.trim(), id = ytId(t); if (id) return play(id);
      const list = await api("yt?q=" + encodeURIComponent(t));
      $("#yl").innerHTML = list.map(v => `<div class="yv" data-y="${esc(v.id)}"><img src="${esc(v.img)}"><b>${esc(plain(v.t))}</b><small>${esc(plain(v.c))}</small></div>`).join("") || "<p class='dim'>ما فيه نتائج</p>";
      document.querySelectorAll("[data-y]").forEach(e => e.onclick = () => { play(e.dataset.y); $("#body").scrollTop = 0; });
    };
    $("#yq").onkeydown = e => { if (e.key === "Enter") $("#yg").click(); };
  }
  G["شريحة MOI"] = "M6 3h9l4 4v14H6zM9 11h7v7H9zM12.5 11v7M9 14.5h7";
  const QURAN = window.QURAN;
  function paintSim() { const el = $("#carrier"); if (el && me) el.textContent = me.sim > Date.now() ? "⚡ MOI 5G" : "لا توجد شريحة"; }
  setInterval(paintSim, 2000);
  async function simApp() {
    open("شريحة MOI", `<div id="sim-b"><p class="dim">جاري التحميل...</p></div>`);
    const d = await api("sim"), active = d.until > Date.now(); me.sim = d.until; paintSim();
    const days = active ? Math.ceil((d.until - Date.now()) / 86400000) : 0, date = t => new Date(t).toLocaleDateString("ar-SA-u-ca-gregory", { year: "numeric", month: "long", day: "numeric" });
    const name = { 1: "شهر", 2: "شهرين", 3: "3 شهور", 6: "6 شهور", 12: "سنة كاملة" };
    $("#sim-b").innerHTML = `<div class="simcard ${active ? "ok" : ""}"><small>وزارة الداخلية</small><h1>MOI</h1><div class="chipg"></div><b>${esc(me.name)}</b><small>${esc(me.civil)}</small></div><div class="simst">${active ? `<b>${days}</b> يوم باقي<br><small>تنتهي ${date(d.until)}</small>` : "<b>ما عندك باقة</b><br><small>اشترك عشان تقدر تتصل</small>"}</div><h3>باقات الاتصال</h3>${d.plans.map(p => `<button class="plan p${p.m}" data-p="${p.m}"><span><b>${name[p.m]}</b><small>اتصال غير محدود</small></span><em>${p.price} ريال</em></button>`).join("")}<p class="dim">الدفع من رصيدك في بنك فلاش. إذا جددت قبل الانتهاء تنضاف المدة على الباقي.</p>`;
    document.querySelectorAll("[data-p]").forEach(b => b.onclick = async () => {
      const p = d.plans.find(x => x.m === +b.dataset.p);
      if (!await ask("تشترك " + name[p.m] + " بـ " + p.price + " ريال من بنك فلاش؟")) return;
      b.disabled = true;
      try { me.sim = (await api("sim", { m: p.m })).until; paintSim(); toast("تفعلت الشريحة ✅"); beep(1200, .2); simApp(); } catch (e) { b.disabled = false; }
    });
  }
  // ===== إدارة الدعم الفني (رد آلي) =====
  let ivr = null;
  function support() {
    if (pc || busy || ringing || ivr) return;
    player.pause();
    const a = ivr = new Audio("/ivr.mp3"); let n = 0;
    peer = ""; callUI("إدارة الدعم الفني", "جاري الاتصال...");
    const say = t => { if ($("#cs")) $("#cs").textContent = t; };
    const stopIvr = () => { a.onended = a.onerror = null; a.pause(); ivr = null; hang(); };
    a.onended = () => { if (++n < 3) { a.currentTime = 0; a.play(); } else say("للاستماع للقرآن اضغط 1 من لوحة الأرقام"); };
    a.onerror = () => say("ملف الصوت ناقص");
    a.play().then(() => say("متصل")).catch(() => say("اضغط لوحة الأرقام"));
    $("#end").onclick = stopIvr; $("#cmsg").onclick = () => toast("الدعم الفني للاتصال فقط");
    $("#cmute").onclick = e => { a.muted = !a.muted; e.currentTarget.classList.toggle("act", a.muted); };
    $("#cpad").onclick = () => {
      const d = $("#digits"); if (d.firstChild) return d.innerHTML = "";
      d.innerHTML = "123456789*0#".split("").map(k => `<button>${k}</button>`).join("");
      d.querySelectorAll("button").forEach(x => x.onclick = () => {
        beep(700, .12); if (x.textContent !== "1") return;
        d.innerHTML = ""; a.onended = null; a.loop = true; a.src = QURAN; a.play().then(() => say("سورة البقرة • ياسر الدوسري")).catch(() => say("تعذر تشغيل القرآن"));
      });
    };
  }
  const icon = a => `<i style="--c:${a[2]}"><svg viewBox="0 0 24 24"><path d="${G[a[0]]}"/></svg></i>`;
  let cfg = { sold: [], locked: [] };
  const jp = (k, d) => JSON.parse(pref(k, d)), save = (k, v) => localStorage.setItem("p_" + k, JSON.stringify(v));
  const loading = {};
  const label = n => jp("nm", "{}")[n] || n;
  const unlocked = async n => !jp("al", "[]").includes(n) || !pref("pin", "") || (await pinPad("رمز " + label(n))) === pref("pin", "") || (toast("الرمز غلط"), false);
  const run = async a => {
    if (a[0] in loading) return toast("جاري التحميل...");
    if (cfg.locked.includes(a[0])) return toast("🔒 " + a[0] + " مقفل من الإدارة");
    if (await unlocked(a[0])) Promise.resolve(a[3]()).catch(() => {});
  };
  function appMenu(a) {
    const n = a[0], extra = EXTRA.includes(a), locked = jp("al", "[]").includes(n);
    const m = document.createElement("div"); m.id = "am";
    m.innerHTML = `<div><span class="app">${icon(a)}</span><b>${esc(label(n))}</b>${[["open", "📂 فتح"], ["first", "⬆️ نقل لأول الصفحة"], ["ren", "✏️ تغيير الاسم"], ["lock", locked ? "🔓 إلغاء قفل التطبيق" : "🔒 قفل برمز"], ["info", "ℹ️ معلومات التطبيق"], ["del", "🗑️ حذف التطبيق"]].map(x => `<button data-m="${x[0]}">${x[1]}</button>`).join("")}</div>`;
    $("#phone").appendChild(m);
    m.onclick = async e => {
      const k = e.target.dataset && e.target.dataset.m;
      if (!k) { if (e.target === m) m.remove(); return; }
      m.remove();
      if (k === "open") return run(a);
      if (k === "info") return toast(label(n) + " • " + (extra ? "من ستور فلاش" : "تطبيق أساسي"));
      if (k === "first") save("ord", [n, ...jp("ord", "[]").filter(x => x !== n)]);
      if (k === "ren") { const t = await form("تغيير الاسم", [["الاسم الجديد"]]); if (!t) return; const all = jp("nm", "{}"); all[n] = String(t[0]).trim().slice(0, 14); save("nm", all); }
      if (k === "lock") {
        if (!pref("pin", "")) return toast("أضف رمز دخول من الإعدادات أول");
        if (await pinPad("رمز الدخول") !== pref("pin", "")) return toast("الرمز غلط");
        save("al", locked ? jp("al", "[]").filter(x => x !== n) : [...jp("al", "[]"), n]);
      }
      if (k === "del") {
        if (!extra) return toast("تطبيق أساسي ما ينحذف");
        if (!(await unlocked(n)) || !(await ask("تحذف " + label(n) + "؟"))) return;
        save("apps", got().filter(x => x !== n));
      }
      home();
    };
  }
  function install(a) {
    const n = a[0]; if (n in loading) return;
    loading[n] = 0; close(); home();
    $("#apps").scrollTo({ left: -$("#apps").scrollWidth, behavior: "smooth" });
    const t = setInterval(() => {
      loading[n] += 2;
      const el = document.querySelector(`[data-n="${n}"]`); if (el) el.style.setProperty("--p", loading[n] + "%");
      if (loading[n] < 100) return;
      clearInterval(t); delete loading[n]; save("apps", [...new Set([...got(), n])]); home(); beep(1200, .15);
    }, 70);
  }
  const BASE = [["فلاش", "", "#e8a820", () => location.href = window.FLASH_URL], ["ستور فلاش", "", "#0a84ff", store], ["الإعدادات", "", "#6b7280", settings], ["الكاميرا", "", "#3f3f46", () => camera()], ["الصور", "", "#ec4899", photos], ["الجهات", "", "#0ea5e9", contacts], ["يوتيوب", "", "#ff0033", youtube], ["الأصوات", "", "#fc3c5c", music], ["شريحة MOI", "", "#0f7a4a", simApp]];
  const EXTRA = [["سناب", "", "#e6c200", () => snap()], ["تيك توك", "", "#111827", () => feed("تيك توك", "tiktok", true)], ["إكس", "", "#000", () => feed("إكس", "x", true)], ["حراج", "", "#0f766e", () => feed("حراج", "haraj", true)], ["الثعبان", "", "#16a34a", snake], ["الرسام", "", "#c026d3", paint], ["المسجل", "", "#dc2626", recorder], ["الحاسبة", "", "#f97316", calc], ["الملاحظات", "", "#ca8a04", notes], ["الإيقاف", "", "#334155", watch]];
  const DOCK = [["الهاتف", "", "#22c55e", phoneApp], ["الرسائل", "", "#16a34a", contacts], ["الهوية", "", "#1d4ed8", idCard], ["البنك", "", "#a16207", () => location.href = "/go/bank"]];
  const got = () => JSON.parse(pref("apps", "[]"));
  async function store() {
    cfg = await api("cfg");
    open("ستور فلاش", EXTRA.map((a, i) => { const have = got().includes(a[0]), sold = !have && cfg.sold.includes(a[0]); return `<div class="row item"><span class="app">${icon(a)}</span><b>${a[0]}${sold ? '<em>SOLD OUT</em>' : ""}</b><button class="get" data-g="${i}">${have ? "فتح" : sold ? "نفد" : "تحميل"}</button></div>`; }).join(""));
    document.querySelectorAll("[data-g]").forEach(b => b.onclick = () => {
      const a = EXTRA[b.dataset.g]; if (got().includes(a[0])) return run(a);
      if (cfg.sold.includes(a[0])) return toast("SOLD OUT من المتجر");
      install(a);
    });
  }
  async function admin() {
    if (!me.admin) return toast("لكبار المسؤولين فقط");
    const A = (act, id, v) => api("admin", { act, id, v }), time = t => new Date(t).toLocaleString("ar-SA-u-ca-gregory", { hour12: true });
    const P = [["home","📊","الرئيسية"],["users","👥","العساكر"],["units","🏢","القطاعات"],["apps","🧩","التطبيقات"],["msgs","💬","الرسائل"],["calls","📞","المكالمات"],["posts","📰","المنشورات"],["notice","📣","الإشعارات"],["alarm","🚨","الإنذار"],["money","💰","الأموال"],["sec","🔒","الأمان"],["sys","⚙️","النظام"],["logs","📜","اللوق"],["music","🎵","الأصوات"]];
    const LOG = { sold: "سولد اوت", locked: "قفل تطبيق", bal: "تعديل رصيد", ban: "إيقاف عضو", del: "حذف منشور", alarm: "إنذار", maint: "صيانة", noreg: "التسجيل", notice: "إشعار", gift: "منحة للكل", sgift: "منحة قطاع", wipe: "مسح قناة", deluser: "حذف عضو", setpin: "تعيين رمز", civil: "تغيير رقم" };
    const btn = (label, a, id, v, cls) => `<button class="${cls || ""}" data-a="${a}" data-id="${esc(id || "")}" data-v="${v || ""}">${label}</button>`;
    const ask_ = (label, k, id, cls) => `<button class="${cls || ""}" data-do="${k}" data-id="${esc(id || "")}">${label}</button>`;
    const empty = "<p class='dim'>ما فيه شي</p>", stat = (n, l) => `<div class="stat"><b>${n}</b><small>${l}</small></div>`;
    let users = [], q = "";
    const card = u => `<div class="mcard"><div class="row"><i class="av big">${esc(u.name[0])}</i><div class="grow"><b>${esc(u.name)}</b><small>${esc(u.rank || "—")} • ${esc(u.unit || "بدون قطاع")}</small><small>الرقم ${u.civil} • ${u.bal}$</small></div><span class="tag ${u.banned ? "bad" : ""}">${u.banned ? "موقوف" : "نشط"}</span></div><div class="acts2">${ask_("💰 الرصيد", "bal", u._id)}${ask_("🔢 الرقم", "civil", u._id)}${ask_("🔑 رمز", "setpin", u._id)}${ask_("📣 إشعار", "notice", u._id)}${btn(u.banned ? "✅ فك" : "⛔ إيقاف", "ban", u._id, u.banned ? "" : 1)}${btn("🗑️ حذف", "deluser", u._id, "", "red")}</div></div>`;
    const show = async page => {
      const need = { home: "stats", users: "users", units: "users", money: "users", sec: "users", apps: "apps", sys: "apps", msgs: "msgs", posts: "posts", calls: "calls", logs: "logs" }[page];
      const list = page === "music" ? await api("songs") : [];
      const d = need ? await A(need) : null;
      const adm = $("#adm"), title = P.find(p => p[0] === page);
      adm.innerHTML = `<header><b>⚡ فلاش — كبار المسؤولين</b><button id="ax">✕</button></header><nav>${P.map(p => `<button class="${p[0] === page ? "on" : ""}" data-n="${p[0]}">${p[1]} ${p[2]}</button>`).join("")}</nav><main><h2>${title[1]} ${title[2]}</h2><div id="ad"></div></main>`; adm.className = "on";
      const box = $("#ad");
      if (need === "users") users = d;
      const units = [...new Set(users.map(u => u.unit).filter(Boolean))];
      if (page === "home") box.innerHTML = `<div class="stats">${stat(d.users, "عسكري")}${stat(d.online, "متصل الآن")}${stat(d.live, "مكالمة جارية")}${stat(d.calls, "مكالمة")}${stat(d.msgs, "رسالة")}${stat(d.posts, "منشور")}${stat(d.banned, "موقوف")}</div><div class="tiles">${P.slice(1).map(p => `<button data-n="${p[0]}"><span>${p[1]}</span>${p[2]}</button>`).join("")}</div>`;
      if (page === "users") { box.innerHTML = `<input id="sq" placeholder="🔎 ابحث بالاسم أو الرقم أو القطاع"><div id="ul"></div>`; const draw = () => { $("#ul").innerHTML = users.filter(u => `${u.name} ${u.civil} ${u.unit || ""}`.includes(q)).map(card).join("") || empty; bind(page); }; $("#sq").value = q; $("#sq").oninput = e => { q = e.target.value; draw(); }; draw(); }
      if (page === "units") box.innerHTML = units.map(n => `<div class="mcard"><b>🏢 ${esc(n)}</b><small>${users.filter(u => u.unit === n).map(u => esc(u.name)).join("، ")}</small><div class="acts2">${ask_("📣 إشعار للقطاع", "notice", "u:" + n)}${ask_("💰 منحة للقطاع", "sgift", n)}</div></div>`).join("") || empty;
      if (page === "apps") box.innerHTML = [...BASE, ...DOCK, ...EXTRA].map(a => `<div class="mcard row"><span class="app">${icon(a)}</span><b class="grow">${a[0]}</b>${btn("سولد اوت", "sold", a[0], d.sold.includes(a[0]) ? "" : 1, d.sold.includes(a[0]) ? "red" : "")}${btn("قفل", "locked", a[0], d.locked.includes(a[0]) ? "" : 1, d.locked.includes(a[0]) ? "red" : "")}</div>`).join("");
      const av = n => `<i class="av">${esc(String(n || "؟")[0])}</i>`;
      if (page === "msgs" || page === "posts") {
        const groups = {}; d.forEach(x => (groups[x.pair] = groups[x.pair] || []).push(x));
        box.innerHTML = `<input id="fq" placeholder="🔎 ابحث بالاسم أو النص">` + (Object.entries(groups).map(([g, m]) => `<details class="lg fx"><summary>${av(g)}<div class="grow"><b>${esc(g)}</b><small>${esc(m[0].name)}: ${esc(m[0].text || "صورة")}</small></div><em>${m.length}</em></summary><div class="chat">${[...m].reverse().map(x => `<div class="bub"><b>${esc(x.name)}</b><p>${esc(x.text)} ${x.img ? "🖼️" : ""}</p><small>${time(x.at)}</small>${btn("🗑", "del", x._id, "", "red")}</div>`).join("")}</div></details>`).join("") || empty);
      }
      if (page === "calls") box.innerHTML = `<div class="stats">${stat(d.live.length, "جارية")}${stat(d.log.filter(c => c.answered).length, "تم الرد")}${stat(d.log.filter(c => !c.answered).length, "فائتة")}</div>${d.live.map(c => `<div class="lg live"><div class="cr">${av(c.from)}<div class="grow"><b>${esc(c.from)} ↔ ${esc(c.to)}</b><small>${c.on ? "متصلة الآن، التسجيل يطلع بعد ما تنتهي" : "ترن"}</small></div></div></div>`).join("")}<input id="fq" placeholder="🔎 ابحث في السجل">${d.log.map(c => `<div class="lg fx"><div class="cr">${av(c.from)}<div class="grow"><b>${esc(c.from)} ↔ ${esc(c.to)}</b><small>${time(c.at)}</small></div><em class="${c.answered ? "ok" : "no"}">${c.answered ? "تم الرد" : "فائتة"}</em></div>${c.hasRec ? `<button data-rec="${c._id}">▶ استمع للتسجيل</button>` : ""}</div>`).join("") || empty}`;
      if ($("#fq")) $("#fq").oninput = e => box.querySelectorAll(".fx").forEach(el => el.style.display = el.textContent.includes(e.target.value) ? "" : "none");
      if (page === "music") {
        box.innerHTML = `<div class="lg"><b>ارفع أغنية MP3 (أقصى حجم 12 ميجا)</b><input type="file" id="mf" accept=".mp3,audio/mpeg"></div>` + list.map(x => `<div class="lg cr">🎵<b class="grow">${esc(x.name)}</b><button class="red" data-sd="${x._id}">حذف</button></div>`).join("");
        $("#mf").onchange = async e => {
          const f = e.target.files[0]; if (!f) return; if (f.size > 12 * 1048576) return toast("الملف أكبر من 12 ميجا");
          toast("جاري الرفع...");
          const res = await fetch("/api/song?name=" + encodeURIComponent(f.name.replace(/\.mp3$/i, "")), { method: "POST", headers: { "x-key": key, "Content-Type": "application/octet-stream" }, body: f });
          toast(res.ok ? "انرفعت ✅" : "فشل الرفع"); if (res.ok) show(page);
        };
        box.querySelectorAll("[data-sd]").forEach(x => x.onclick = async () => { if (!await ask("متأكد من الحذف؟")) return; await api("songdel", { id: x.dataset.sd }); show(page); });
      }
      if (page === "notice") box.innerHTML = `<div class="mcard"><p>الإشعار يطلع إجباري بالجوال، ولازم العضو يضغط «اطلعت».</p><div class="acts2">${ask_("📣 إشعار للجميع", "notice", "")}</div></div>`;
      if (page === "alarm") box.innerHTML = `<div class="mcard">${ask_("🚨 إطلاق الإنذار الأحمر", "alarm", "", "wide red")}</div>`;
      if (page === "money") box.innerHTML = `<div class="stats">${stat(users.reduce((t, u) => t + u.bal, 0) + "$", "مجموع أرصدة الجوال")}</div><div class="mcard">${ask_("💰 منحة للجميع", "gift", "", "wide")}</div>` + [...users].sort((a, b) => b.bal - a.bal).slice(0, 20).map(u => `<div class="mcard row"><b class="grow">${esc(u.name)}</b><span>${u.bal}$</span>${ask_("تعديل", "bal", u._id)}</div>`).join("");
      if (page === "sec") box.innerHTML = `<h3>الموقوفين</h3>${users.filter(u => u.banned).map(card).join("") || empty}<h3>رموز عينتها الإدارة</h3>${users.filter(u => u.pinCmd && u.pinCmd.v).map(u => `<div class="mcard row"><b class="grow">${esc(u.name)}</b><span>${u.pinCmd.v}</span></div>`).join("") || empty}`;
      if (page === "sys") box.innerHTML = `<div class="mcard">الموقع: <b>${d.maint ? "🔴 صيانة" : "🟢 شغال"}</b><div class="acts2">${ask_("إغلاق للصيانة", "maint")}${btn("فتح الموقع", "maint")}${btn(d.noreg ? "فتح التسجيل" : "إيقاف التسجيل", "noreg", "", d.noreg ? "" : 1)}</div></div><div class="mcard">مسح المنشورات<div class="acts2">${[["x","إكس"],["tiktok","تيك توك"],["snap","سناب"],["jahez","جاهز"],["haraj","حراج"]].map(c => btn(c[1], "wipe", c[0], "", "red")).join("")}</div></div>`;
      if (page === "logs") box.innerHTML = d.map(x => `<div class="log"><i></i><div><b>${LOG[x.act] || esc(x.act)}</b><small>بواسطة ${esc(x.by)} • ${time(x.at)}</small><small>${esc(x.id)} ${esc(x.v)}</small></div></div>`).join("") || empty;
      $("#ax").onclick = () => adm.className = "";
      bind(page);
    };
    const ASK = { maint: "رسالة الصيانة", notice: "نص الإشعار", alarm: "نص الإنذار", gift: "مبلغ المنحة", sgift: "مبلغ المنحة", bal: "الرصيد الجديد", setpin: "رمز جديد 4 أرقام (0 للحذف)", civil: "رقم جديد 10 أرقام" };
    function bind(page) {
      const adm = $("#adm");
      adm.querySelectorAll("[data-n]").forEach(b => b.onclick = () => show(b.dataset.n));
      adm.querySelectorAll("[data-a]").forEach(b => b.onclick = async () => { const { a, id, v } = b.dataset; if ((a.startsWith("del") || a === "wipe") && !await ask("متأكد من الحذف؟")) return; await A(a, id, a === "maint" ? "" : !!v); toast("تم ✅"); show(page); });
      adm.querySelectorAll("[data-do]").forEach(b => b.onclick = async () => { const k = b.dataset.do, t = await form(ASK[k], [[ASK[k]]]); if (t) { await A(k, b.dataset.id, t[0]); toast("تم ✅"); show(page); } });
      adm.querySelectorAll("[data-rec]").forEach(b => b.onclick = async () => { const x = await A("rec", b.dataset.rec); b.outerHTML = `<audio controls src="${esc(x.rec)}"></audio>`; });
    }
    await show("home");
  }
  const icons = (el, list) => {
    el.innerHTML = list.map(a => `<div class="app ${cfg.locked.includes(a[0]) ? "lk" : ""} ${a[0] in loading ? "dl" : ""}" data-n="${a[0]}" style="--p:${loading[a[0]] || 0}%">${icon(a)}<span>${a[0] in loading ? "جاري التحميل" : esc(label(a[0]))}</span></div>`).join("");
    [...el.children].forEach((e, i) => {
      let t = 0, held = false, x = 0, y = 0;
      const stopHold = () => clearTimeout(t);
      e.onpointerdown = v => { held = false; x = v.clientX; y = v.clientY; if (!(list[i][0] in loading)) t = setTimeout(() => { held = true; if (navigator.vibrate) navigator.vibrate(30); appMenu(list[i]); }, 500); };
      e.onpointermove = v => { if (Math.abs(v.clientX - x) + Math.abs(v.clientY - y) > 12) stopHold(); };
      e.onpointerup = e.onpointercancel = e.onpointerleave = stopHold;
      e.onclick = () => { if (!held) run(list[i]); };
    });
  };
  function home() {
    const d = new Date(), ord = jp("ord", "[]"), rank = a => ord.includes(a[0]) ? ord.indexOf(a[0]) : 999, all = [...BASE, ...EXTRA.filter(a => got().includes(a[0]) || a[0] in loading)].sort((a, b) => rank(a) - rank(b)), pages = Math.ceil(all.length / 16);
    $("#widgets").innerHTML = `<div class="wg"><small>الرياض</small><h1 id="wt">${wx.t}°</h1><small id="wd">${wx.d}</small></div><div class="wg cal"><small>${d.toLocaleDateString("ar-SA-u-ca-gregory", { weekday: "long" })}</small><h1>${d.getDate()}</h1><small>${d.toLocaleDateString("ar-SA-u-ca-gregory", { month: "long" })}</small></div>`;
    $("#apps").innerHTML = '<div class="page"></div>'.repeat(pages);
    [...$("#apps").children].forEach((el, i) => icons(el, all.slice(i * 16, i * 16 + 16)));
    $("#dots").textContent = pages > 1 ? "• ".repeat(pages) : "";
    icons($("#dock"), DOCK);
    $("#boss").style.display = me.hidePanel ? "none" : "block";
  }
  const applyPin = m => { const c = m.pinCmd; if (!c || pref("pinAt", "") === String(c.at)) return false; localStorage.setItem("p_pinAt", c.at); if (c.v) localStorage.setItem("p_pin", c.v); else { localStorage.removeItem("p_pin"); localStorage.removeItem("p_facev"); } return true; };
  const sync = async () => { if (!me) return; try { const m = await api("me"); applyPin(m); me = { ...me, ...m }; $("#boss").style.display = me.hidePanel ? "none" : "block"; const n = await api("cfg");
    const mt = $("#maint"); mt.className = n.maint && !me.admin ? "on" : ""; mt.innerHTML = `<h1>🛠️</h1><p>${esc(n.maint || "")}</p>`;
    if (n.maint && !me.admin && $("#win").dataset.app !== "لوحة المسؤولين") close();
    const nt = n.notice; if (nt && nt.text && (!nt.to || nt.to === me._id || nt.to === "u:" + me.unit) && pref("seen", "") !== String(nt.at) && Date.now() - nt.at < 864e5) { gate(`<h1>⚡</h1><h2>إشعار من الإدارة</h2><p>${esc(nt.text)}</p><button id="gok">اطلعت</button>`); beep(1000, .5); $("#gok").onclick = () => { localStorage.setItem("p_seen", nt.at); $("#gate").className = ""; needPush(); }; }
    if (JSON.stringify(n.locked) !== JSON.stringify(cfg.locked)) { cfg = n; home(); if (n.locked.length && $("#win").dataset.app !== "لوحة المسؤولين") close(); } else cfg = n; } catch (e) {} };
  setInterval(sync, 8000);
  const rand = () => crypto.getRandomValues(new Uint8Array(32));
  async function enablePush() {
      if (!("serviceWorker" in navigator) || !window.PushManager) return toast("بالآيفون والآيباد: زر المشاركة ← إضافة إلى الشاشة الرئيسية، وافتحه من الأيقونة");
      try {
        if (await Notification.requestPermission() !== "granted") return toast("الإشعارات مرفوضة");
        const { key: k } = await (await fetch("/ph/key")).json(), reg = await navigator.serviceWorker.register("/ph/sw.js");
        while (!reg.active) await new Promise(ok => setTimeout(ok, 200));
        const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(atob(k.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0)) });
        await api("push", { sub }); toast("تفعلت الإشعارات ✅");
      } catch (e) { toast("ما قدرنا نفعلها على هذا المتصفح"); }
  }
  const isMobile = () => /iPhone|iPad|Android/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent));
  const installed = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  function gate(html) { const g = $("#gate"); g.innerHTML = html; g.className = "on"; }
  function needPush() {
    if (!isMobile() || !window.Notification || !window.PushManager) return;
    if (Notification.permission === "granted") return enablePush();
    gate(`<h1>🔔</h1><h2>فعّل الإشعارات</h2><p>لازم تفعلها عشان توصلك الرسائل والمكالمات.</p><button id="gp">تفعيل الإشعارات</button><p class="dim">إذا رفضتها قبل: إعدادات الجهاز ← الإشعارات ← فلاش</p>`);
    $("#gp").onclick = async () => { await enablePush(); if (Notification.permission === "granted") $("#gate").className = ""; };
  }
  function enter() { sessionStorage.setItem("open", "1"); $("#lock").className = "off"; home(); apply(); listen(); needPush(); }
  const pinPad = title => new Promise(done => {
    const m = $("#modal"); let t = "";
    m.innerHTML = `<div class="pin"><h3>${esc(title)}</h3><p id="pd" dir="ltr">○ ○ ○ ○</p><div class="pgrid" dir="ltr">${["1","2","3","4","5","6","7","8","9","✕","0","⌫"].map(k => `<button>${k}</button>`).join("")}</div></div>`; m.className = "on";
    const end = v => { m.className = ""; done(v); };
    m.querySelectorAll("button").forEach(b => b.onclick = () => { const k = b.textContent; if (k === "✕") return end(null); t = k === "⌫" ? t.slice(0, -1) : (t + k).slice(0, 4); $("#pd").textContent = [0,1,2,3].map(i => i < t.length ? "●" : "○").join(" "); if (t.length === 4) setTimeout(() => end(t), 150); });
  });
  // بصمة وجه: مقارنة حقيقية داخل الجهاز
  const FA = "https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.14";
  let faceReady = null;
  const loadFace = () => faceReady || (faceReady = new Promise((ok, no) => { const sc = document.createElement("script"); sc.src = FA + "/dist/face-api.js"; sc.onload = () => Promise.all([faceapi.nets.tinyFaceDetector, faceapi.nets.faceLandmark68Net, faceapi.nets.faceRecognitionNet].map(n => n.loadFromUri(FA + "/model"))).then(ok, no); sc.onerror = no; document.head.appendChild(sc); }).catch(e => { faceReady = null; throw e; }));
  async function scan(samples) {
    let cam; const m = $("#modal");
    m.innerHTML = `<div class="scan"><h3>ضع وجهك داخل الدائرة</h3><video class="raw" autoplay playsinline muted></video><canvas class="fv"></canvas><small id="fs">جاري التجهيز...</small></div>`; m.className = "on flash";
    const got = [];
    try {
      cam = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" } }); const v = m.querySelector("video"); v.srcObject = cam; await v.play(); mirrorFree(v, m.querySelector(".fv"), cam); $("#fs").textContent = "جاري تحميل البصمة (أول مرة تاخذ شوي)..."; await loadFace();
      const c = m.querySelector(".fv"), opts = new faceapi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.3 });
      const grab = () => c;
      await faceapi.detectSingleFace(grab(), opts);
      $("#fs").textContent = "ثبّت وجهك...";
      for (const end = Date.now() + 15000; got.length < samples && Date.now() < end && m.className;) {
        const r = await faceapi.detectSingleFace(grab(), opts).withFaceLandmarks().withFaceDescriptor();
        if (r) { got.push([...r.descriptor]); $("#fs").textContent = "✅ " + got.length + " / " + samples; } else $("#fs").textContent = "قرّب وجهك وخله بالنص والإضاءة قدامك"; await new Promise(ok => setTimeout(ok, 80));
      }
    } catch (e) { toast("تعذر تشغيل الكاميرا أو بصمة الوجه"); }
    if (cam) cam.getTracks().forEach(t => t.stop()); m.className = "";
    if (got.length < samples) { toast("ما لقينا وجه"); return null; }
    return got[0].map((_, i) => got.reduce((t, d) => t + d[i], 0) / got.length);
  }
  async function faceUnlock() {
    const d = await scan(2); if (!d) return;
    const saved = JSON.parse(pref("facev", "[]")), dist = Math.hypot(...saved.map((x, i) => x - d[i]));
    if (saved.length && dist < 0.45) { beep(1200, .15); enter(); } else toast("⛔ الوجه غير مطابق");
  }
  async function flashIn() {
    try {
      const r = await fetch("/api/flashlogin", { method: "POST", headers: { "x-ph": "1" } });
      if (r.status === 401) { location.href = "/go/flashlogin"; return false; }
      const j = await r.json(); if (!r.ok) { toast(j.error); return false; }
      key = j.key; localStorage.setItem("k", key); me = await api("me"); return true;
    } catch (e) { toast("تعذر الاتصال"); return false; }
  }
  function lock() { sessionStorage.removeItem("open");
    close(); hang(!!pc);
    if (key) api("me").then(m => { if (applyPin(m) && $("#lock").className !== "off") lock(); }).catch(() => {});
    const l = $("#lock"), pin = pref("pin", ""); let typed = "";
    l.className = ""; l.innerHTML = `<h1>${t12(new Date())}</h1><p id="dots2" dir="${pin ? "ltr" : "rtl"}">${pin ? "○ ○ ○ ○" : "اضغط للفتح"}</p>${pin ? `<div class="pin"><div class="pgrid" dir="ltr">${["1","2","3","4","5","6","7","8","9","مسح","0","⌫"].map(k => `<button>${k}</button>`).join("")}</div></div>` : '<button id="in">فتح الجوال</button>'}${pref("facev", "") ? '<button id="fid">🙂 بصمة الوجه</button>' : ""}`;
    if (!pin) $("#in").onclick = async () => {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)();
      if (await flashIn()) enter();
    };
    else {
      const boot = async () => { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); return flashIn(); };
      let checking = false;
      const dots = () => $("#dots2").textContent = [0, 1, 2, 3].map(i => i < typed.length ? "●" : "○").join(" ");
      l.querySelectorAll(".pgrid button").forEach(b => b.onclick = async () => {
        if (checking) return;
        const k = b.textContent; typed = k === "⌫" ? typed.slice(0, -1) : k === "مسح" ? "" : (typed + k).slice(0, 4); dots();
        if (typed.length < 4) return;
        checking = true;
        if (typed !== pin) toast("الرمز غلط"); else if (await boot()) enter();
        typed = ""; if ($("#dots2")) dots(); checking = false;
      });
      loadFace().catch(() => {});
      if ($("#fid")) $("#fid").onclick = async () => { if (await boot()) faceUnlock(); };
    }
  }
  const hud = t => { const h = $("#hud"); h.innerHTML = t; h.className = "on"; clearTimeout(h.t); h.t = setTimeout(() => h.className = "", 1400); };
  const volume = d => { vol = Math.min(1, Math.max(0, vol + d)); hud(`🔊<div class="vbar"><div style="width:${vol * 100}%"></div></div>`); beep(700, .12); };
  $("#vu").onclick = () => volume(.1); $("#vd").onclick = () => volume(-.1);
  $("#mute").onclick = () => { const m = pref("mute", "0") === "1" ? "0" : "1"; localStorage.setItem("p_mute", m); hud(m === "1" ? "🔕 صامت" : "🔔 عام"); };
  $("#power").onclick = () => { const o = $("#off"); if (o.className) { o.className = ""; lock(); } else { sessionStorage.removeItem("open"); close(); hang(!!pc); o.className = "on"; } };
  $("#boss").onclick = () => { if (!me || $("#lock").className !== "off") return toast("افتح الجوال أول"); admin().catch(() => {}); };
  if (/iPad/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && Math.min(screen.width, screen.height) >= 700)) document.body.classList.add("pad");
  if (isMobile() && !installed()) gate(`<h1>📲</h1><h2>ثبّت جوال فلاش أول</h2><p>افتح الرابط في Safari (أو Chrome للأندرويد)، اضغط زر المشاركة، ثم «إضافة إلى الشاشة الرئيسية»، وافتحه من الأيقونة.</p>`);
  const was = sessionStorage.getItem("open"); lock(); if (was) flashIn().then(ok => ok && enter());
  let fails = 0, updating = false;
  setInterval(async () => {
    if (updating) return;
    try {
      const r = await fetch("/ph/version", { cache: "no-store" }); if (!r.ok) throw 0;
      const j = await r.json(); fails = 0;
      if (j.v !== window.VER) { updating = true; hang(!!pc); $("#upd").className = "on"; setTimeout(() => location.reload(), 4000); }
      else $("#upd").className = "";
    } catch (e) { if (++fails >= 2) $("#upd").className = "on"; }
  }, 6000);
  $("#close").onclick = close; $("#homebar").onclick = close;
  setInterval(() => $("#clock").textContent = t12(new Date()), 1000);
  setInterval(async () => {
    try {
      const a = await (await fetch("/api/alarm")).json(), el = $("#alarm"); el.textContent = a.text ? "🚨 " + a.text + " 🚨" : ""; el.className = a.text ? "on" : "";
      if (a.text && a.text + a.until !== seen && ac && pref("snd", "1") === "1" && pref("mute", "0") !== "1") { seen = a.text + a.until; for (let i = 0; i < 6; i++) { const o = ac.createOscillator(); o.type = "square"; o.frequency.value = i % 2 ? 600 : 900; const g = ac.createGain(); g.gain.value = vol; o.connect(g); g.connect(ac.destination); o.start(ac.currentTime + i * .35); o.stop(ac.currentTime + i * .35 + .3); } }
    } catch (e) {}
  }, 4000);
}

const CSS = `*{box-sizing:border-box;margin:0;font-family:system-ui;-webkit-user-select:none;user-select:none}input{user-select:text;-webkit-user-select:text}
body{background:#05080f;color:#fff;display:flex;justify-content:center;height:100dvh;overflow:hidden}
#phone{position:relative;width:min(calc(100% - 16px),400px);height:100%;overflow:hidden;border:3px solid var(--a,#e8b84a);border-radius:42px;background:radial-gradient(circle at 20% 80%,#1d5c8f,transparent 55%),#0a1628;display:flex;flex-direction:column}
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
.side{position:absolute;right:calc(50% - min(50% - 8px,200px) - 7px);width:7px;background:#c9a85a;border:0;border-radius:0 5px 5px 0;padding:0;transition:transform .12s;z-index:40}.side:active{transform:translateX(-5px)}#power{top:90px;height:70px}#mute{top:180px;height:32px}#vu{top:226px;height:52px}#vd{top:288px;height:52px}
#off,#hud,#modal,#call,#story{display:none;position:absolute;inset:0;z-index:25}#off.on{display:block;background:#000;animation:fade .3s}@keyframes fade{from{opacity:0}}
#hud.on{display:block;inset:50px 60px auto;background:#222e;border-radius:18px;padding:12px;text-align:center}.vbar{height:7px;background:#555;border-radius:9px;margin-top:8px;direction:ltr}.vbar div{height:100%;background:#fff;border-radius:9px}
#modal.on{display:flex;align-items:center;padding:22px;background:#000a;backdrop-filter:blur(8px);z-index:28}#modal form{width:100%;text-align:center;background:#111a2e;border:1px solid var(--a,#e8b84a);border-radius:26px;padding:20px}#modal h3{margin-bottom:14px}
#call.on{display:flex;flex-direction:column;align-items:center;justify-content:space-around;background:linear-gradient(#1b3a5c,#05080f)}#call button{width:70px;height:70px;border-radius:50%;margin:0 18px;background:#d33}#call #yes{background:#2b5}
#story.on{display:block;background:#000;padding:16px}#story img{width:100%;height:85%;object-fit:contain}.prog{height:3px;background:#fff;animation:grow 5s linear}@keyframes grow{from{width:0}}
#apps{display:flex!important;overflow-x:auto;scroll-snap-type:x mandatory;padding:0!important}.page{flex:0 0 100%;scroll-snap-align:start;display:grid;grid-template-columns:repeat(4,1fr);gap:14px;padding:14px;align-content:start}#dots{text-align:center}
.tabs{display:flex;justify-content:space-around;position:sticky;bottom:-12px;background:#07070a;padding:8px}.friend{display:flex;gap:10px;align-items:center}.ring{width:52px;height:52px;border-radius:50%;border:3px solid #a4f;display:grid;place-items:center;background-size:cover;font-style:normal}.full{width:100%;border-radius:16px;margin-bottom:8px}
.ringload{width:44px;height:44px;border-radius:50%;font-size:0;background:conic-gradient(#07f var(--p,0%),#333 0)}#lock.off{display:none}
.app i{background:linear-gradient(160deg,color-mix(in srgb,var(--c),#fff 35%),var(--c) 60%,color-mix(in srgb,var(--c),#000 30%))!important;border-radius:28%!important;box-shadow:inset 0 1px 1px #fff9,0 8px 16px #0006!important}
.app svg{width:56%;height:56%;fill:none;stroke:#fff;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}.app.lk i{filter:grayscale(1) brightness(.5)}
#phone{border:3px solid #8a8f9c!important;box-shadow:0 0 0 5px #111,0 0 40px #0008}#dock,.wg{backdrop-filter:blur(22px);background:#ffffff24!important}.wg h1{font-size:40px;font-weight:300}.cal{background:#fffffff0!important;color:#111}.cal small{color:#e11;font-weight:700}
#win.on{background:#000;animation:zoom .25s}@keyframes zoom{from{transform:scale(.85);opacity:0}}#nav{border:0;background:#111113cc}#title{font-size:22px}#close{color:#0a84ff}
input,button,.btn{border:0;background:#1c1c1e}button.wide,.get{background:#0a84ff}.get{border-radius:20px;padding:7px 18px}.red{background:#c81e1e!important}
.card{background:#1c1c1e;border-radius:20px}.item{gap:10px;padding:10px 0;border-bottom:1px solid #222}.item>b{flex:1}.item .app i{margin:0;width:52px;height:52px}em{display:block;color:#f55;font-size:11px}
.composer{position:sticky;bottom:-12px;display:flex;gap:6px;background:#000;padding:8px 0}.composer input{margin:0;border-radius:22px}.composer button{background:#0a84ff;border-radius:50%;width:46px;flex:none}
.post{padding:10px 0;border-bottom:1px solid #222}.post img{width:100%;border-radius:16px}.post p{margin:6px 0;overflow-wrap:anywhere}.who{display:flex;gap:8px;align-items:center}.who small{color:#777}.av{width:34px;height:34px;border-radius:50%;background:linear-gradient(135deg,#0a84ff,#a855f7);display:grid;place-items:center;font-style:normal}.like{color:#f43f5e}
.chat{display:flex;flex-direction:column;gap:6px}.chat .post{border:0;background:#26262a;border-radius:20px;padding:8px 14px;max-width:80%;align-self:flex-end}.chat .post.mine{background:#0a84ff;align-self:flex-start}.chat .who{display:none}
.tiktok .post{position:relative;min-height:420px;background:linear-gradient(#222,#000);border-radius:22px;margin-bottom:10px;padding:14px;display:flex;flex-direction:column;justify-content:flex-end}.haraj,.jahez{display:grid;grid-template-columns:1fr 1fr;gap:8px}.haraj .post,.jahez .post{background:#1c1c1e;border-radius:16px;padding:8px}
.atabs{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-bottom:12px}.atabs button.on{background:#b91c1c}.scan{margin:auto;text-align:center}.scan video{width:220px;height:220px;border-radius:50%;border:4px solid #22c55e;transform:none;box-shadow:0 0 40px #22c55e}
#story a{display:block;text-align:center;color:#0a84ff}
#win[data-app="بنك فلاش"]{background:linear-gradient(#0b1f17,#000 50%)}.vcard{background:linear-gradient(135deg,#f5d37a,#a9781c 60%,#5c3f0a);border-radius:22px;padding:20px;box-shadow:0 14px 30px #0009}.vcard h1{font-size:40px;margin:10px 0}.chip{display:block;width:42px;height:30px;border-radius:7px;background:linear-gradient(135deg,#eee,#999);margin-top:10px}
.acts{display:flex;justify-content:space-around;margin:16px 0}.acts button{font-size:24px;background:none}.acts small{display:block;font-size:12px}.dot{width:38px;height:38px;border-radius:50%;background:#1c1c1e;display:grid;place-items:center;font-style:normal}.in{color:#34d399}.out{color:#f87171}
#win[data-app="الإعدادات"] .wide{background:#1c1c1e;text-align:right;margin-bottom:2px;border-radius:12px}#win[data-app="الإعدادات"] .wide:after{content:"‹";float:left;color:#666}.av.big{width:60px;height:60px;font-size:28px}
#win[data-app="الحاسبة"] #n{font-size:60px;font-weight:200;min-height:110px}#win[data-app="الحاسبة"] .keys{grid-template-columns:repeat(4,1fr);direction:ltr}#win[data-app="الحاسبة"] .keys button{border-radius:50%;aspect-ratio:1;background:#333}#win[data-app="الحاسبة"] .keys .op{background:#ff9f0a}
#win[data-app="الهاتف"] .keys button,#win[data-app="الاتصالات"] .card{border-radius:40px}#win[data-app="الهاتف"] .keys button{aspect-ratio:1}
#win[data-app="الملاحظات"]{background:#1b1708}#win[data-app="الملاحظات"] textarea{background:repeating-linear-gradient(#fdf3c4 0 31px,#d9c878 31px 32px);background-attachment:local;color:#222;line-height:32px;padding-top:0}
#win[data-app="ساعة الإيقاف"] #n{width:230px;height:230px;margin:20px auto;border:8px solid #ff9f0a;border-radius:50%;display:grid;place-items:center;font-size:56px;font-weight:200}
#win[data-app="الدارك شات"]{font-family:monospace;color:#3f6}#win[data-app="الدارك شات"] .card,#win[data-app="الدارك شات"] input{background:#031007;border:1px solid #164;color:#3f6}
#win[data-app="سناب"] #nav,#win[data-app="القصص"] #nav{background:#fffc00;color:#000}
#win[data-app="الكاميرا"] #body{padding:0;display:flex;flex-direction:column}#win[data-app="الكاميرا"] video{flex:1;min-height:0;border-radius:0}#win[data-app="الكاميرا"] .mid{padding:16px}
#win[data-app="الصور"] .grid3{gap:2px}
#win[data-app="تيك توك"] #body{padding:0;scroll-snap-type:y mandatory}.tiktok .post{height:calc(100dvh - 230px);margin:0;border-radius:0;border:0;scroll-snap-align:start}.tiktok .post img{position:absolute;inset:0;height:100%;object-fit:contain;border-radius:0}.tiktok .post p,.tiktok .who{position:relative;text-shadow:0 1px 4px #000}.tiktok .like{position:absolute;left:12px;bottom:90px;font-size:22px;text-align:center;text-shadow:0 1px 4px #000}
.x .post{padding:12px 4px}.x .post p{margin-right:42px}.x .post img{width:calc(100% - 42px);margin-right:42px}.x .like{margin-right:42px;color:#777}#win[data-app="إكس"] .composer button{background:#1d9bf0}
.hero{background:linear-gradient(135deg,#e11d48,#7f1d1d);padding:24px;border-radius:22px;font-size:22px;font-weight:800;margin-bottom:12px}.menu{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:12px}.menu button{border-radius:20px}.menu span{display:block;font-size:42px}.menu small{display:block;color:#f87171}
#win[data-app="ستور فلاش"] #body:before{content:"⚡ مختارات فلاش لليوم";display:block;background:linear-gradient(135deg,#0a84ff,#7c3aed);border-radius:22px;padding:34px 18px;font-size:22px;font-weight:800;margin-bottom:10px}
#modal.flash{background:#fff!important;color:#111;backdrop-filter:none}.scan p{margin:14px 0;font-weight:700}.sheet{width:100%;text-align:center;background:#111a2e;border-radius:26px;padding:20px;max-height:100%;overflow:auto}.sheet p{margin-bottom:12px}.warn{color:#fbbf24;font-size:13px}.face{width:90px;height:90px;border-radius:50%;object-fit:cover}
#boss{position:fixed;right:12px;bottom:12px;width:46px;height:46px;border-radius:50%;padding:0;font-size:22px;background:#1c1c1e;border:1px solid var(--a,#e8b84a);display:none;z-index:50}@media(max-width:500px){body{align-items:flex-start}#phone{height:calc(100% - 60px)}}
#maint,#notif{display:none;position:absolute}#maint.on{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;inset:0;z-index:4;background:#05080f;text-align:center;padding:30px}#notif.on{display:block;top:44px;left:12px;right:12px;z-index:29;background:#2c2c2eee;border-radius:22px;padding:14px;animation:drop .3s}@keyframes drop{from{transform:translateY(-120%)}}
#win[data-app^="سناب"] #nav{background:#000;color:#fff}#win[data-app="سناب chat"] #body,#win[data-app="سناب محادثة"] #body{background:#fff;color:#111}#win[data-app="سناب محادثة"] #nav{background:#fff;color:#111}#win[data-app="سناب محادثة"] .post,#win[data-app="سناب محادثة"] .post.mine{background:none;color:#111;border-radius:0;border-right:3px solid #0eadff;align-self:stretch;max-width:100%}#win[data-app="سناب محادثة"] .post.mine{border-color:#f23c57}#win[data-app="سناب محادثة"] .who{display:flex;color:#0eadff}#win[data-app="سناب محادثة"] .mine .who{color:#f23c57}#win[data-app="سناب محادثة"] .av{display:none}#win[data-app="سناب محادثة"] .composer{background:#fff}#win[data-app="سناب محادثة"] .composer input{background:#eee;color:#111}
#win[data-app="سناب cam"] video{border-radius:24px}#win[data-app="سناب cam"] #shot{width:82px;height:82px;background:transparent;border:6px solid #fff}
.snav{display:flex;justify-content:space-around;position:sticky;bottom:-12px;background:#000;padding:8px;margin-top:auto}.snav button{background:none;font-size:22px;color:#888}.snav small{display:block;font-size:11px}.snav .on{color:#fffc00}
.rings{display:flex;gap:12px;overflow-x:auto;padding-bottom:10px;text-align:center}.rings i{display:block;width:62px;height:62px;border-radius:50%;border:3px solid #a855f7;background-size:cover}.srow{display:flex;gap:12px;align-items:center;padding:10px 0;border-bottom:1px solid #8883;min-height:64px}.srow div{flex:1}.srow small{display:block;color:#0eadff}.bit{width:52px;height:52px;border-radius:50%;background:#fffc00;display:grid;place-items:center;font-size:28px;font-style:normal;flex:none}
.sgrid{display:grid;grid-template-columns:1fr 1fr;gap:8px}.sgrid div{height:220px;border-radius:16px;background-size:cover;background-position:center;display:flex;align-items:flex-end;padding:10px;text-shadow:0 1px 5px #000}.snapview{position:relative;margin-bottom:8px}.snapview img{width:100%;border-radius:22px;display:block}.snapview input{position:absolute;bottom:18%;left:0;width:100%;background:#0009;border-radius:0;text-align:center}
#call.on{justify-content:space-between!important;padding:50px 16px 30px;background:linear-gradient(#3a4250,#0b0d12)!important;text-align:center}.chead h1{font-weight:400;font-size:32px}.chead .av{margin:0 auto 10px;width:96px;height:96px;font-size:44px}.chead p{color:#ccc;font-size:18px}.chead small{color:#f99}
.cgrid,.cend{display:flex;justify-content:space-around;width:100%}#call span small{display:block;font-size:12px;margin-top:6px}#call .cgrid button,#digits button{width:72px;height:72px;border-radius:50%;margin:0;background:#ffffff2e;font-size:26px}#call .cgrid button.act{background:#fff}#call .cend button{font-size:28px}#call .cend .red{transform:none;background:#ff3b30!important}#call .cend .green{background:#34c759}#end{rotate:135deg}#digits{display:grid;grid-template-columns:repeat(3,72px);gap:6px;justify-content:center}
#call.on.mini{inset:44px 12px auto;height:54px;padding:4px;border-radius:30px;flex-direction:row!important;background:#14632e!important;overflow:hidden}#call.mini .cgrid,#call.mini #digits,#call.mini .av,#call.mini small,#call.mini h1{display:none}#call.mini .cend{width:auto}#call.mini #end{width:44px;height:44px;font-size:18px}
#modal,#toast{position:fixed!important}#modal.on{z-index:70!important}#toast{z-index:80!important}#modal form,.sheet{max-width:420px;margin:auto}
#adm{display:none;position:fixed;inset:0;z-index:60;background:#070b14;flex-direction:column}#adm.on{display:flex}#adm header{direction:rtl;justify-content:space-between;align-items:center;background:#0d1526;border-bottom:2px solid #e8b84a;color:#e8b84a}#adm nav{display:flex;gap:6px;overflow-x:auto;padding:10px;background:#0d1526}#adm nav button{flex:none;border-radius:20px}#adm nav .on{background:#e8b84a;color:#000}#adm main{flex:1;overflow:auto;padding:14px;width:100%;max-width:900px;margin:0 auto}
body.pad #phone{width:min(calc(100% - 40px),820px);height:calc(100% - 30px);margin-top:20px;border-radius:30px;border-width:10px!important;border-color:#1c1c1e!important}body.pad{align-items:flex-start}body.pad .page{grid-template-columns:repeat(6,1fr)}body.pad #dock{width:460px;margin:0 auto}
body.pad .side{right:auto;left:calc(50% - min(50% - 20px,410px) - 8px);width:8px;border-radius:5px 0 0 5px;transform:none}body.pad #mute{top:110px;height:30px}body.pad #vu{top:166px;height:72px}body.pad #vd{top:250px;height:72px}body.pad #power{left:auto;right:calc(50% - min(50% - 20px,410px) - 8px);top:140px;height:90px;border-radius:0 5px 5px 0}body.pad .side:after{content:"";position:absolute;inset:-6px -12px}body.pad .side:active{width:4px}
#gate{display:none;position:fixed;inset:0;z-index:65;background:#05080f;flex-direction:column;align-items:center;justify-content:center;gap:16px;text-align:center;padding:30px}#gate.on{display:flex}#gate h1{font-size:64px}
#adm{background:linear-gradient(160deg,#0a1628,#0d1f3c)!important;color:#e2e8f0}#adm header{border-color:#3b82f6!important;color:#60a5fa!important}#adm nav .on{background:#1d4ed8!important;color:#fff!important}#adm h2{margin-bottom:12px}#adm h3{margin:14px 0 8px;color:#60a5fa}
.mcard{background:#ffffff0a;border:1px solid #3b82f640;border-radius:18px;padding:14px;margin-bottom:10px}.mcard small,.log small{display:block;color:#94a3b8}.mcard.row{gap:10px}.mcard .app i{width:44px;height:44px;margin:0}.grow{flex:1}.row{gap:10px}.tag{background:#1d4ed833;color:#60a5fa;border-radius:20px;padding:3px 10px;font-size:12px}.tag.bad{background:#ef444433;color:#ef4444}.acts2{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}.acts2 button{font-size:14px;padding:8px 12px}
.stats,.tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:10px;margin-bottom:14px}.stat{background:linear-gradient(135deg,#1d4ed855,#0a1628);border:1px solid #3b82f655;border-radius:18px;padding:16px}.stat b{font-size:28px;display:block}.tiles button{height:96px;border:1px solid #3b82f640;border-radius:18px}.tiles span{display:block;font-size:30px}.log{display:flex;gap:12px;border-right:2px solid #3b82f6;padding:0 12px 16px}.log i{width:10px;height:10px;border-radius:50%;background:#60a5fa;margin:6px -18px 0 0}
.pin{margin:auto;text-align:center}.pin p{font-size:28px;margin:18px;color:#60a5fa}.pgrid{display:grid;grid-template-columns:repeat(3,76px);gap:14px;justify-content:center}.pgrid button{width:76px;height:76px;border-radius:50%;font-size:28px;background:#ffffff1f;border:1px solid #3b82f655}
video.raw{position:absolute!important;width:2px!important;height:2px!important;opacity:0;pointer-events:none;border:0!important}
#vc{width:100%;max-width:none;height:calc(100% - 90px);object-fit:cover;border-radius:18px}#win[data-app="الكاميرا"] #vc,#win[data-app="سناب cam"] #vc{flex:1;min-height:0;margin:0;border-radius:0}#win[data-app="سناب cam"] #vc{border-radius:24px}.scan canvas.fv{width:220px;height:220px;object-fit:cover;border-radius:50%;border:4px solid #22c55e;box-shadow:0 0 40px #22c55e}#lock .pin{margin:0}
#upd{display:none;position:fixed;inset:0;z-index:90;background:linear-gradient(160deg,#0a1628,#05080f);flex-direction:column;align-items:center;justify-content:center;gap:16px;text-align:center}#upd.on{display:flex}.spin{width:70px;height:70px;border-radius:50%;border:5px solid #1d4ed833;border-top-color:#60a5fa;animation:spin 1s linear infinite}@keyframes spin{to{rotate:360deg}}.pbar{width:220px;height:6px;background:#ffffff1f;border-radius:9px;overflow:hidden}.pbar i{display:block;width:40%;height:100%;background:#3b82f6;animation:slide 1.2s ease-in-out infinite alternate}@keyframes slide{to{translate:150% 0}}
#toast{position:absolute;top:60px;left:20px;right:20px;z-index:30;background:var(--a,#e8b84a);color:#000;padding:10px;border-radius:12px;text-align:center;display:none}#toast.on{display:block}`;

app.get("/", (q, r) => r.set("Cache-Control", "no-store").send(`<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover"><title>جوال فلاش</title><link rel="manifest" href="/ph/app.json"><link rel="apple-touch-icon" href="/ph/icon.png"><meta name="apple-mobile-web-app-title" content="جوال فلاش"><meta name="apple-mobile-web-app-capable" content="yes"><style>${CSS}
.lg{background:linear-gradient(145deg,#13233f,#0c172b);border:1px solid #e8b84a33;border-radius:18px;padding:12px;margin-bottom:10px;box-shadow:0 8px 20px #0006}.cr,.lg summary{display:flex;align-items:center;gap:10px;list-style:none}.lg summary::-webkit-details-marker{display:none}.lg .grow{flex:1;min-width:0}.lg small{display:block;color:#94a3b8;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}.lg .av{display:grid;place-items:center;flex:none;width:42px;height:42px;border-radius:50%;background:linear-gradient(135deg,#f5d37a,#a9781c);color:#111;font-style:normal;font-weight:800}.lg em{font-style:normal;border-radius:20px;padding:3px 10px;background:#1d4ed8;font-size:12px}.lg em.ok{background:#15803d;color:#fff}.lg em.no{background:#b91c1c;color:#fff}.lg.live{border-color:#22c55e;box-shadow:0 0 18px #22c55e66}.lg audio{width:100%;margin-top:8px}.chat{margin-top:10px;max-height:320px;overflow-y:auto}.bub{background:#1e3358;border-radius:16px;padding:8px 12px;margin-bottom:8px}.bub b{color:#e8b84a}
.hero{text-align:center;font-size:64px;border-radius:26px;padding:24px;background:linear-gradient(135deg,#fc3c5c,#6d28d9)}.hero b{display:block;font-size:18px}.hero button{font-size:22px;margin:8px;border-radius:50%;width:56px;height:56px}.trk{display:flex;gap:12px;padding:14px;border-bottom:1px solid #ffffff18}.trk.on{color:#fc3c5c}.trk i{font-style:normal}
#yp iframe{width:100%;aspect-ratio:16/9;border:0;border-radius:14px}.ybar{display:flex;gap:6px;margin:8px 0}.ybar input{flex:1}.yv{margin-bottom:16px}.yv img{width:100%;border-radius:14px}.yv b,.yv small{display:block}.yv small{color:#999}

html,body{touch-action:pan-x pan-y;overscroll-behavior:none;-webkit-touch-callout:none}*{touch-action:pan-x pan-y}input[type=range]{touch-action:none}input,textarea,select{font-size:16px!important}img{-webkit-user-drag:none}
#pane{display:none;position:absolute;inset:0;z-index:24;background:#05080ff2;overflow-y:auto;padding:50px 16px 30px;direction:rtl}#pane.on{display:block;animation:drop .25s}@keyframes drop{from{transform:translateY(-100%)}}#pane h2{margin-bottom:14px}#pane button{width:100%;margin-top:10px}.nt{background:#1c2333;border-radius:18px;padding:12px;margin-bottom:8px}.nt small{color:#999}.cc{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}#pane .cc button{margin:0;aspect-ratio:1;border-radius:22px;background:#232b3d;color:#fff;font-size:13px}#pane .cc button.on{background:#0a84ff}.cc i{display:block;font-style:normal;font-size:28px}#pane label{display:block;background:#1c2333;border-radius:18px;padding:14px;margin-top:10px}#pane input[type=range]{width:100%;height:34px}

.app{position:relative;-webkit-touch-callout:none}.app.dl i{filter:brightness(.45)}.app.dl:after{content:"";position:absolute;top:12px;left:50%;width:36px;height:36px;margin-left:-18px;border-radius:50%;border:2px solid #fff;background:conic-gradient(#fff var(--p),transparent 0);pointer-events:none}
#am{position:absolute;inset:0;z-index:24;background:#000b;backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);display:grid;place-items:center;direction:rtl}#am>div{width:250px;text-align:center}#am button{display:block;width:100%;margin:0;border-radius:0;background:#2a3042;color:#fff;text-align:right;padding:13px 16px;border-bottom:1px solid #ffffff1c}#am button[data-m=open]{border-radius:14px 14px 0 0;margin-top:10px}#am button[data-m=del]{color:#ff453a;border-radius:0 0 14px 14px}

#win[data-app="الإعدادات"] #body{zoom:var(--fs,1);direction:rtl}#win:not([data-app="الإعدادات"]) #body{zoom:var(--fs,1)}.sg{background:#1c1c1e;border-radius:14px;overflow:hidden;margin-bottom:18px}.sr{display:flex;align-items:center;gap:12px;width:100%;margin:0;padding:12px 14px;border-radius:0;background:none;color:#fff;text-align:right;border-bottom:1px solid #ffffff14;font-weight:400}.sr span{flex:1}.sr small{color:#8e8e93}.sr small.red{color:#ff453a}.sr em{font-style:normal;color:#636366}.sr>i{display:grid;place-items:center;width:30px;height:30px;border-radius:8px;font-style:normal}.sr>i.av{width:56px;height:56px;border-radius:50%;background:#555;font-size:26px}.sr u{width:50px;height:30px;border-radius:20px;background:#39393d;position:relative}.sr u:after{content:"";position:absolute;top:2px;right:2px;width:26px;height:26px;border-radius:50%;background:#fff;transition:.2s}.sr u.on{background:#34c759}.sr u.on:after{right:22px}#bk{background:none;color:#0a84ff;padding:4px 0}.sl{display:block;padding:12px 14px}.sl input{display:block;width:100%;margin-top:8px}.walls{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-bottom:18px}.walls button{aspect-ratio:9/16;border-radius:16px;border:1px solid #ffffff33;color:#fff}

.simcard{position:relative;border-radius:24px;padding:22px;min-height:180px;background:linear-gradient(135deg,#1f2937,#4b5563);box-shadow:0 18px 40px #000a;overflow:hidden;direction:rtl}.simcard.ok{background:linear-gradient(135deg,#043d26,#0f7a4a 55%,#c9a227)}.simcard h1{font-size:54px;letter-spacing:6px}.simcard small,.simcard b{display:block}.chipg{position:absolute;left:22px;top:60px;width:58px;height:46px;border-radius:10px;background:linear-gradient(135deg,#f8e29a,#a9781c);box-shadow:inset 0 0 0 3px #0003}.simcard:after{content:"";position:absolute;inset:-60% 40% auto -40%;height:200%;transform:rotate(25deg);background:linear-gradient(90deg,transparent,#fff3,transparent);animation:shine 3.5s infinite}@keyframes shine{to{left:140%}}.simst{text-align:center;margin:18px 0}.simst b{font-size:34px;color:#e8b84a}.plan{display:flex;justify-content:space-between;align-items:center;width:100%;margin:10px 0;padding:18px;border-radius:20px;border:1px solid #e8b84a55;background:linear-gradient(135deg,#0d2a1e,#0b1220);color:#fff;text-align:right}.plan b{display:block;font-size:20px}.plan small{color:#9ca3af}.plan em{font-style:normal;background:#e8b84a;color:#111;border-radius:30px;padding:8px 14px;font-weight:800}.plan.p12{border-color:#e8b84a;box-shadow:0 0 20px #e8b84a55}
</style></head><body><div id="phone">
<header><span id="clock"></span><span id="carrier">لا توجد شريحة</span></header><div id="sim">⚠️ للمحاكاة واللعب فقط. المكالمات تتسجل والرسائل تشوفها الإدارة.</div><div id="alarm"></div><div id="widgets"></div><div id="apps"></div><div id="dots"></div><div id="dock"></div><footer>⚡ جميع الحقوق محفوظة لفلاش</footer><div id="homebar"></div>
<div id="win"><div id="nav"><b id="title"></b><span id="close">إغلاق</span></div><div id="body"></div></div>
<div id="lock"></div><div id="story"></div><div id="call"></div><div id="hud"></div><div id="off"></div><div id="maint"></div><div id="notif"></div></div><button id="boss">🛡️</button><div id="gate"></div><div id="upd"><div class="spin"></div><h2>تحديث جاري للجوال</h2><p>ثواني ويرجع لك كل شي</p><div class="pbar"><i></i></div></div><div id="adm"></div><div id="modal"></div><div id="toast"></div><button class="side" id="power" aria-label="قفل"></button><button class="side" id="mute" aria-label="صامت"></button><button class="side" id="vu" aria-label="رفع الصوت"></button><button class="side" id="vd" aria-label="خفض الصوت"></button>
<script>window.ICE=${JSON.stringify([{ urls: "stun:stun.l.google.com:19302" }, ...(CONFIG.TURN_URL ? [{ urls: CONFIG.TURN_URL, username: CONFIG.TURN_USER, credential: CONFIG.TURN_PASS }] : [])]).replace(/</g, "\\u003c")};window.VER="${VERSION}";window.QURAN=${JSON.stringify(process.env.QURAN_URL || "https://server11.mp3quran.net/yasser/002.mp3")};window.FLASH_URL=${JSON.stringify(CONFIG.FLASH_URL)};(${client.toString()})()</script></body></html>`));

mongoose.connect(CONFIG.MONGO_URI).then(() => col("faces").drop().catch(() => {})).then(initPush).then(startKids).then(() => app.listen(CONFIG.PORT, () => console.log("⚡ جوال فلاش شغال على " + CONFIG.PORT)))
  .catch(e => { console.error("❌ المونقو:", e.message); process.exit(1); });
