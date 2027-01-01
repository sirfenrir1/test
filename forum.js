// The Last Frame — Forum (Supabase)
// Konular ve yanıtlar Supabase veritabanında tutulur. Kimin ne yapabileceği
// veritabanındaki kurallarla (RLS) belirlenir; buradaki düğmeler yalnızca arayüzdür.
//
// • Forumu herkes okur. Yazmak yalnızca "forum yetkisi" veren rozeti olan özel üyelere açıktır.
// • Bölümler (Tanışma, Sohbet, Film Önerileri…) film ekleme aracındaki FORUM sekmesinden yönetilir.
// (bkz. supabase-forum.sql)

// forum_sections tablosu henüz kurulmadıysa kullanılan bölümler
const DEFAULT_SECTIONS = [
  { name: "Tanışma", icon: "☺", description: "Kendini tanıt, toplulukla tanış." },
  { name: "Sohbet", icon: "☕", description: "Sinema dışı serbest konuşmalar." },
  { name: "Genel", icon: "✦", description: "Sinema üzerine genel tartışmalar." },
  { name: "Film Önerileri", icon: "★", description: "İzlediğin ve önerdiğin filmler." },
  { name: "Yönetmenler", icon: "◎", description: "Yönetmenler, üslupları ve filmografileri." },
  { name: "Bağımsız Sinema", icon: "◆", description: "Bağımsız yapımlar, festivaller, kısa filmler." },
  { name: "Türk Sineması", icon: "☾", description: "Yeşilçam'dan bugüne Türk sineması." },
  { name: "Sinema Yazıları", icon: "✎", description: "Ünlü yazarların sinema üzerine, telif süresi dolmuş yazıları." }
];

const $ = s => document.querySelector(s);

let sections = [];          // [{ name, icon, description, write_type_id, membership_types }]
let sectionsReady = false;  // veritabanında bölüm tablosu ve yazma kuralları var mı
let writable = new Set();   // giriş yapan kişinin yazabildiği bölümler
let topics = [];
let activeCat = "all";
let query = "";

const fmt = t => new Date(t).toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric" });
const isAdmin = () => !!Auth.current() && Auth.current().role === "admin";
const canWrite = name => writable.has(name);
const sectionOf = name => sections.find(s => s.name === name);

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function fail(err) {
  const m = err && err.message ? err.message : String(err);
  if (/row-level security|violates/i.test(m)) {
    alert("Bu bölüme yazma yetkin yok. Forumda yazmak özel üyelere açıktır.");
  } else {
    alert("İşlem yapılamadı: " + m);
  }
}

// Rozet bölümü kısıtlıysa: "★ Altın Üye" gibi
const restrictLabel = s => (s && s.membership_types ? `${s.membership_types.icon} ${s.membership_types.name}` : "");

/* ---------- VERİ ---------- */
async function loadSections() {
  const { data, error } = await sb
    .from("forum_sections")
    .select("id, name, icon, description, sort, write_type_id, membership_types(name, icon, color)")
    .order("sort").order("name");
  sectionsReady = !error;
  sections = !error && data && data.length ? data : DEFAULT_SECTIONS.map(s => ({ ...s }));

  // Yazma yetkisi: veritabanı söyler (aynı kural konu/yanıt eklerken de uygulanır)
  writable = new Set();
  const me = Auth.current();
  if (!me) return;
  if (sectionsReady) {
    const { data: names, error: e } = await sb.rpc("my_forum_sections");
    if (!e && names) names.forEach(n => writable.add(typeof n === "string" ? n : Object.values(n)[0]));
  } else {
    sections.forEach(s => writable.add(s.name));   // eski kurulum: giriş yapan herkes yazabilir
  }
}

async function loadTopics() {
  const { data, error } = await sb
    .from("topics")
    .select("id, title, body, category, pinned, locked, created_at, user_id, profiles(*), replies(count)")
    .order("created_at", { ascending: false })
    .limit(300);

  if (error) {
    $("#topic-list").replaceChildren(el("p", "empty", "Forum yüklenemedi: " + error.message));
    return;
  }
  await Auth.loadBadges(data.map(t => t.user_id));   // üyelik rozetleri
  topics = data.map(t => ({
    ...t,
    author: t.profiles ? t.profiles.username : "Silinmiş üye",
    replyCount: t.replies && t.replies[0] ? t.replies[0].count : 0
  }));
  // Bölüm listesinde olmayan eski bir kategori varsa yine de görünsün
  topics.forEach(t => { if (t.category && !sectionOf(t.category)) sections.push({ name: t.category, icon: "✦", description: "" }); });
  render();
}

/* ---------- BÖLÜMLER ---------- */
function renderSections() {
  const box = $("#section-grid");
  box.replaceChildren();

  const card = (s, val) => {
    const list = val === "all" ? topics : topics.filter(t => t.category === val);
    const replies = list.reduce((n, t) => n + t.replyCount, 0);
    const last = list.reduce((m, t) => Math.max(m, Date.parse(t.created_at)), 0);

    const b = el("button", "section-card" + (activeCat === val ? " active" : ""));
    b.type = "button";
    const head = el("div", "section-head");
    head.append(el("span", "section-icon", s.icon || "✦"), el("b", "", s.name));
    b.append(head);
    if (s.description) b.append(el("p", "", s.description));

    const foot = el("div", "section-foot");
    foot.append(el("span", "", `${list.length} konu · ${replies} yanıt`));
    if (last) foot.append(el("span", "", "Son: " + new Date(last).toLocaleDateString("tr-TR", { day: "numeric", month: "short" })));
    b.append(foot);

    const lock = restrictLabel(s);
    if (lock) {
      const tag = el("span", "section-lock", lock + " üyelerine özel");
      tag.style.setProperty("--badge", s.membership_types.color || "#c5a46a");
      b.append(tag);
    }
    b.addEventListener("click", () => {
      activeCat = activeCat === val && val !== "all" ? "all" : val;
      render();
      $("#topic-list").scrollIntoView({ behavior: "smooth", block: "start" });
    });
    box.append(b);
  };

  card({ name: "Tüm konular", icon: "☰", description: "Bütün bölümlerdeki konular." }, "all");
  sections.forEach(s => card(s, s.name));
}

/* ---------- KONU LİSTESİ ---------- */
function renderTopics() {
  const list = $("#topic-list");
  list.innerHTML = "";
  const q = query.toLocaleLowerCase("tr");

  const items = topics
    .filter(t => (activeCat === "all" || t.category === activeCat) &&
      (t.title + " " + t.body + " " + t.author).toLocaleLowerCase("tr").includes(q))
    .sort((a, b) => (b.pinned - a.pinned) || (new Date(b.created_at) - new Date(a.created_at)));

  items.forEach(t => {
    const row = el("article", "topic" + (t.pinned ? " is-pinned" : ""));
    const left = el("div");

    const meta = el("div", "topic-meta");
    if (t.pinned) meta.append(el("span", "badge", "SABİT"));
    if (t.locked) meta.append(el("span", "badge red", "KİLİTLİ"));
    const s = sectionOf(t.category);
    meta.append(document.createTextNode(`${s && s.icon ? s.icon + " " : ""}${t.category} · ${t.author} · ${fmt(t.created_at)}`));

    left.append(meta, el("h3", "", t.title));

    const count = el("div", "topic-count");
    count.append(el("b", "", String(t.replyCount)), document.createTextNode("yanıt"));

    row.append(left, count);
    row.addEventListener("click", () => openThread(t.id));
    list.append(row);
  });

  const s = activeCat === "all" ? null : sectionOf(activeCat);
  $("#list-title").textContent = s ? s.name : "Konular";
  $("#topic-empty").textContent = q
    ? "Aramana uygun konu bulunamadı."
    : s ? "Bu bölümde henüz konu yok." + (canWrite(s.name) ? " İlk konuyu sen aç!" : "") : "Henüz konu yok.";
  $("#topic-empty").hidden = items.length > 0;
  $("#topic-count").textContent = `${items.length} konu`;
}

function renderStats() {
  $("#stat-topics").textContent = topics.length;
  $("#stat-replies").textContent = topics.reduce((n, t) => n + t.replyCount, 0);
  $("#stat-cats").textContent = sections.length;
}

// Yan karttaki üyelik durumu ve "YENİ KONU AÇ" düğmesi
function renderAccess() {
  const me = Auth.current();
  const box = $("#access-card");
  const btn = $("#new-topic-btn");
  box.replaceChildren(el("p", "eyebrow", "FORUM ÜYELİĞİ"));

  if (!me) {
    box.append(el("p", "access-text", "Forumu herkes okuyabilir. Yazmak özel üyelere açıktır."));
    const a = el("a", "ghost-btn", "GİRİŞ YAP"); a.href = "giris.html?next=forum.html";
    box.append(a);
    btn.textContent = "+ YENİ KONU AÇ";
  } else if (writable.size) {
    const ok = el("p", "access-text ok", "✓ Forumda yazma yetkin var.");
    box.append(ok);
    const restricted = sections.filter(s => !canWrite(s.name));
    if (restricted.length) box.append(el("p", "access-text small", "Yazamadığın bölümler: " + restricted.map(s => s.name).join(", ")));
    btn.textContent = "+ YENİ KONU AÇ";
  } else {
    box.append(el("p", "access-text", "Forumda konu açmak ve yanıt yazmak özel üyelere açıktır. Forum rozetini hediye koduyla alabilirsin."));
    const a = el("a", "ghost-btn", "🎁 HEDİYE KODU KULLAN"); a.href = "hediye.html";
    box.append(a);
    btn.textContent = "✦ ÖZEL ÜYELERE AÇIK";
  }
  btn.classList.toggle("is-locked", !!me && !writable.size);
}

function renderTopicSelect() {
  const sel = $("#t-cat");
  sel.replaceChildren();
  sections.filter(s => canWrite(s.name)).forEach(s => {
    const o = el("option", "", `${s.icon || "✦"} ${s.name}`);
    o.value = s.name;
    sel.append(o);
  });
  if (activeCat !== "all" && canWrite(activeCat)) sel.value = activeCat;
}

function render() {
  renderSections();
  renderTopics();
  renderStats();
  renderAccess();
}

/* ---------- KONU DETAYI ---------- */
function actionBtn(label, fn, danger) {
  const b = el("button", "ghost-btn" + (danger ? " danger" : ""), label);
  b.addEventListener("click", fn);
  return b;
}

function noWriteNote(t) {
  const me = Auth.current();
  const note = el("div", "login-note");
  if (!me) {
    note.append(document.createTextNode("Yanıt yazmak için "));
    const a = el("a", "inline-link", "giriş yapmalısın"); a.href = "giris.html?next=" + encodeURIComponent("forum.html?topic=" + t.id);
    note.append(a, document.createTextNode(". Forumda yazmak özel üyelere açıktır."));
    return note;
  }
  const s = sectionOf(t.category);
  const lock = restrictLabel(s);
  note.append(document.createTextNode(lock
    ? `Bu bölüme yalnızca ${lock} rozeti olan üyeler yazabilir. `
    : "Forumda yanıt yazmak özel üyelere açıktır. "));
  const a = el("a", "inline-link", "Hediye kodun varsa kullan"); a.href = "hediye.html";
  note.append(a, document.createTextNode("."));
  return note;
}

async function openThread(id) {
  const t = topics.find(x => x.id === id);
  if (!t) return;

  const { data: replies, error } = await sb
    .from("replies")
    .select("id, body, created_at, user_id, profiles(*)")
    .eq("topic_id", id)
    .order("created_at", { ascending: true });
  if (error) return fail(error);
  await Auth.loadBadges(replies.map(r => r.user_id));

  const me = Auth.current();
  const body = $("#thread-body");
  body.innerHTML = "";

  const s = sectionOf(t.category);
  body.append(el("p", "eyebrow", `${s && s.icon ? s.icon + " " : ""}${t.category}`));
  body.append(el("h2", "", t.title));

  const tags = el("div", "topic-meta");
  if (t.pinned) tags.append(el("span", "badge", "SABİT"));
  if (t.locked) tags.append(el("span", "badge red", "KİLİTLİ"));
  if (t.profiles) tags.append(Auth.avatar(t.profiles, "sm"));
  tags.append(document.createTextNode(t.author));
  Auth.appendBadges(tags, t.user_id, { forum: true });
  tags.append(document.createTextNode(` · ${fmt(t.created_at)}`));
  body.append(tags);

  // Konu sahibi kendi konusunu silebilir; yönetici ayrıca sabitler ve kilitler
  const isOwner = !!me && me.id === t.user_id;
  if (isOwner || isAdmin()) {
    const adm = el("div", "thread-admin");
    if (isAdmin()) {
      const toggle = (field, label) => actionBtn(label, async () => {
        const { error: e } = await sb.from("topics").update({ [field]: !t[field] }).eq("id", id);
        if (e) return fail(e);
        await loadTopics(); openThread(id);
      });
      adm.append(toggle("pinned", t.pinned ? "SABİTLEMEYİ KALDIR" : "SABİTLE"));
      adm.append(toggle("locked", t.locked ? "KİLİDİ AÇ" : "KİLİTLE"));
    }
    adm.append(actionBtn("KONUYU SİL", async () => {
      if (!confirm("Bu konu ve tüm yanıtları silinsin mi?")) return;
      const { error: e } = await sb.from("topics").delete().eq("id", id);
      if (e) return fail(e);
      $("#thread-dialog").close();
      await loadTopics();
    }, true));
    body.append(adm);
  }

  const first = el("div", "thread-post");
  first.append(el("p", "", t.body));
  body.append(first);

  replies.forEach(r => {
    const post = el("div", "thread-post");
    const who = el("div", "who");
    if (r.profiles) who.append(Auth.avatar(r.profiles, "sm"));
    who.append(document.createTextNode(r.profiles ? r.profiles.username : "Silinmiş üye"));
    Auth.appendBadges(who, r.user_id, { forum: true });
    who.append(el("small", "", fmt(r.created_at)));
    if (me && (me.id === r.user_id || isAdmin())) {
      const d = el("button", "mini-del", "SİL");
      d.addEventListener("click", async () => {
        if (!confirm("Bu yanıt silinsin mi?")) return;
        const { error: e } = await sb.from("replies").delete().eq("id", r.id);
        if (e) return fail(e);
        await loadTopics(); openThread(id);
      });
      who.append(d);
    }
    post.append(who, el("p", "", r.body));
    body.append(post);
  });

  if (t.locked) {
    body.append(el("div", "locked-note", "Bu konu kilitlendi; yeni yanıt eklenemez."));
  } else if (!me || !canWrite(t.category)) {
    body.append(noWriteNote(t));
  } else {
    const form = el("form");
    form.style.cssText = "display:flex;flex-direction:column;gap:10px;margin-top:6px";
    const msg = el("textarea"); msg.rows = 4; msg.maxLength = 5000; msg.placeholder = `${me.username} olarak yanıtla...`; msg.required = true;
    const send = el("button", "gold-btn", "YANITLA"); send.type = "submit"; send.style.alignSelf = "flex-start";
    form.append(msg, send);
    form.addEventListener("submit", async e => {
      e.preventDefault();
      const text = msg.value.trim();
      if (!text) return;
      send.disabled = true;
      const { error: err } = await sb.from("replies").insert({ topic_id: id, user_id: me.id, body: text });
      if (err) { send.disabled = false; return fail(err); }
      await loadTopics(); openThread(id);
    });
    body.append(form);
  }

  const dlg = $("#thread-dialog");
  if (!dlg.open) dlg.showModal();
}

/* ---------- OLAYLAR ---------- */
// Yeni konu
$("#new-topic-btn").addEventListener("click", () => {
  if (!Auth.current()) { location.href = "giris.html?next=forum.html"; return; }
  if (!writable.size) { $("#members-dialog").showModal(); return; }
  renderTopicSelect();
  $("#topic-dialog").showModal();
});

$("#topic-form").addEventListener("submit", async e => {
  e.preventDefault();
  const me = Auth.current();
  if (!me) { location.href = "giris.html?next=forum.html"; return; }
  const btn = e.target.querySelector("button[type=submit]");
  btn.disabled = true;
  const { error } = await sb.from("topics").insert({
    user_id: me.id,
    category: $("#t-cat").value,
    title: $("#t-title").value.trim(),
    body: $("#t-body").value.trim()
  });
  btn.disabled = false;
  if (error) return fail(error);
  e.target.reset();
  $("#topic-dialog").close();
  await loadTopics();
});

// Diyalog kapatma: çarpı ya da dışarıdaki karanlık alana dokunma
document.querySelectorAll("[data-close]").forEach(b =>
  b.addEventListener("click", () => b.closest("dialog").close()));
document.querySelectorAll(".forum-dialog").forEach(d => d.addEventListener("click", e => {
  if (e.target !== d) return;
  const r = d.getBoundingClientRect();
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close();
}));

// Arama
$("#forum-search").addEventListener("input", e => { query = e.target.value.trim(); renderTopics(); });

$("#year").textContent = new Date().getFullYear();

// Başlat: önce oturum ve bölümler, sonra konular
sections = DEFAULT_SECTIONS.map(s => ({ ...s }));
render();
Auth.ready.then(async () => {
  await loadSections();
  const params = new URLSearchParams(location.search);
  const sectionParam = params.get("bolum");
  if (sectionParam && sectionOf(sectionParam)) activeCat = sectionParam;
  await loadTopics();
  // Profilden gelen bağlantı: forum.html?topic=ID
  const topicParam = params.get("topic");
  if (topicParam) openThread(topicParam);
});
