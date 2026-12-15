// =====================================================================
// The Last Frame — Yönetim araçları (film ekleme aracının ek bölümleri)
//   • Sekmeler: Film Ekle / Filmler / Kategoriler / Üyelikler
//   • Kategoriler: ekle, adını değiştir, renk, sıra, sil
//   • Filmler: düzenle, birden fazla kategori, toplu kategori ekle/çıkar
//   • Hediye üyelik: üyelik türleri (rozetler), hediye kodları, hediye kartı, üyeler
//   • Forum: bölümler (ekle, ad, açıklama, simge, sıra, sil) ve bölümü bir rozete ayırma
//
// Bütün yazma işlemleri veritabanında "yönetici" kontrolünden geçer
// (bkz. supabase-uyelik-kategori.sql). Bu dosya sadece arayüzdür.
// =====================================================================

const AdminTools = (() => {
  const q = sel => document.querySelector(sel);
  const qa = sel => [...document.querySelectorAll(sel)];
  const make = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };
  const fmtDate = t => (t ? new Date(t).toLocaleDateString("tr-TR", { day: "numeric", month: "short", year: "numeric" }) : "—");
  const showErr = (sel, msg) => { const e = q(sel); e.textContent = msg; e.hidden = !msg; };
  const isMissingTable = err => !!err && /does not exist|schema cache|relation|Could not find/i.test(err.message || "");

  const DEFAULT_CATEGORIES = ["Sanat Sineması", "Dünya Klasikleri", "Türk Sineması", "Bağımsız"];
  let categories = [];          // [{ id, name, color, sort }]
  let catReady = false;         // veritabanında kategori tablosu var mı
  let films = [];
  let types = [];
  let started = false;

  /* =================================================================
     SEKMELER
     ================================================================= */
  const TAB_KEY = "tlf_admin_tab";
  function showPanel(name) {
    qa(".tool-tab").forEach(t => t.classList.toggle("active", t.dataset.panel === name));
    qa("[data-panel]").forEach(p => { if (!p.classList.contains("tool-tab")) p.hidden = p.dataset.panel !== name; });
    try { localStorage.setItem(TAB_KEY, name); } catch (e) {}
    if (name === "members") loadMembersPanel();
    if (name === "forum") loadForumPanel();
  }

  /* =================================================================
     KATEGORİLER
     ================================================================= */
  async function loadCategories() {
    const { data, error } = await sb.from("categories").select("id, name, color, sort").order("sort").order("name");
    catReady = !error;
    categories = !error && data ? data : DEFAULT_CATEGORIES.map((name, i) => ({ id: null, name, color: "#8a5c45", sort: i }));
    q("#cat-setup-note").hidden = catReady;
    q("#cat-add").hidden = !catReady;
    renderCategoryList();
    renderCategoryInputs();
  }

  // Film ekleme formundaki ana kategori listesi ve ek kategori kutucukları
  function renderCategoryInputs() {
    const names = categories.map(c => c.name);
    fillSelect(q("#f-category"), names);
    fillSelect(q("#bulk-cat"), names);
    q("#f-extra-cats-wrap").hidden = !catReady;
    renderChips(q("#f-extra-cats"), names, [], q("#f-category").value);
  }

  function fillSelect(select, names) {
    const keep = select.value;
    select.replaceChildren(...names.map(n => { const o = make("option", "", n); o.value = n; return o; }));
    if (names.includes(keep)) select.value = keep;
  }

  function renderChips(box, names, checked, exclude) {
    box.replaceChildren(...names.filter(n => n !== exclude).map(n => {
      const label = make("label", "chip");
      const input = make("input");
      input.type = "checkbox";
      input.value = n;
      input.checked = checked.includes(n);
      label.append(input, document.createTextNode(n));
      return label;
    }));
  }
  const checkedChips = box => [...box.querySelectorAll("input:checked")].map(i => i.value);

  function renderCategoryList() {
    const list = q("#cat-list");
    list.replaceChildren();
    if (!catReady) return;
    const counts = {};
    films.forEach(f => filmCats(f).forEach(c => { counts[c] = (counts[c] || 0) + 1; }));

    categories.forEach((c, i) => {
      const row = make("div", "cat-row");
      const color = make("input");
      color.type = "color";
      color.value = c.color;
      color.title = "Renk";
      color.addEventListener("change", async () => {
        const { error } = await sb.from("categories").update({ color: color.value }).eq("id", c.id);
        if (error) return alert("Renk kaydedilemedi: " + error.message);
        c.color = color.value;
      });

      const name = make("input");
      name.type = "text";
      name.value = c.name;
      name.maxLength = 40;
      name.setAttribute("aria-label", "Kategori adı");

      const save = make("button", "ghost", "KAYDET");
      save.type = "button";
      save.hidden = true;
      name.addEventListener("input", () => { save.hidden = name.value.trim() === c.name || !name.value.trim(); });
      save.addEventListener("click", async () => {
        const { error } = await sb.rpc("rename_category", { p_id: c.id, p_name: name.value.trim() });
        if (error) return alert("Ad değiştirilemedi: " + error.message);
        await refreshAll();
      });

      const count = make("span", "cat-count", `${counts[c.name] || 0} film`);
      const up = make("button", "ghost icon", "↑");
      const down = make("button", "ghost icon", "↓");
      up.type = down.type = "button";
      up.title = "Yukarı taşı";
      down.title = "Aşağı taşı";
      up.disabled = i === 0;
      down.disabled = i === categories.length - 1;
      up.addEventListener("click", () => move(i, -1));
      down.addEventListener("click", () => move(i, 1));

      const del = make("button", "ghost danger", "SİL");
      del.type = "button";
      del.addEventListener("click", async () => {
        const n = counts[c.name] || 0;
        if (!confirm(`"${c.name}" kategorisi silinsin mi?` + (n ? `\n${n} filmden bu kategori kaldırılacak (filmler silinmez).` : ""))) return;
        const { error } = await sb.rpc("delete_category", { p_id: c.id });
        if (error) return alert("Silinemedi: " + error.message);
        await refreshAll();
      });

      row.append(color, name, save, count, up, down, del);
      list.append(row);
    });
  }

  async function move(index, dir) {
    const a = categories[index], b = categories[index + dir];
    if (!a || !b) return;
    // Sıra numaralarını baştan 1, 2, 3… olarak yaz (eşit sıralar karışmasın)
    const order = [...categories];
    order[index] = b;
    order[index + dir] = a;
    const updates = order.map((c, i) => sb.from("categories").update({ sort: i + 1 }).eq("id", c.id));
    const results = await Promise.all(updates);
    const failed = results.find(r => r.error);
    if (failed) alert("Sıra kaydedilemedi: " + failed.error.message);
    await loadCategories();
  }

  async function addCategory(e) {
    e.preventDefault();
    showErr("#cat-err", "");
    const name = q("#cat-name").value.trim();
    if (!name) return;
    if (categories.some(c => c.name.toLocaleLowerCase("tr") === name.toLocaleLowerCase("tr"))) {
      return showErr("#cat-err", "Bu adda bir kategori zaten var.");
    }
    const sort = Math.max(0, ...categories.map(c => c.sort || 0)) + 1;
    const { error } = await sb.from("categories").insert({ name, color: q("#cat-color").value, sort });
    if (error) return showErr("#cat-err", "Eklenemedi: " + error.message);
    q("#cat-name").value = "";
    await loadCategories();
  }

  /* =================================================================
     FİLMLER (liste, düzenleme, toplu kategori)
     ================================================================= */
  const filmCats = f => (Array.isArray(f.categories) && f.categories.length ? f.categories : (f.category ? [f.category] : []));

  async function loadFilms() {
    const { data, error } = await sb.from("films").select("*").order("created_at", { ascending: false });
    const body = q("#film-list");
    body.replaceChildren();
    if (error) { q("#film-empty").textContent = "Liste yüklenemedi: " + error.message; q("#film-empty").hidden = false; return; }
    films = data || [];
    q("#film-empty").textContent = "Henüz film eklenmemiş.";
    q("#film-empty").hidden = films.length > 0;
    q("#film-check-all").checked = false;

    films.forEach(f => {
      const tr = make("tr");
      const tdCheck = make("td");
      const cb = make("input", "film-check");
      cb.type = "checkbox";
      cb.value = f.id;
      cb.setAttribute("aria-label", f.title + " seç");
      cb.addEventListener("change", updateBulkBar);
      tdCheck.append(cb);

      const tdTitle = make("td");
      tdTitle.append(make("b", "film-title", f.title));
      if (f.year) tdTitle.append(make("span", "film-sub", " · " + f.year));

      const tdCats = make("td");
      filmCats(f).forEach((c, i) => tdCats.append(make("span", "cat-pill" + (i === 0 ? " main" : ""), c)));

      const tdAct = make("td", "actions");
      const edit = make("button", "ghost", "DÜZENLE");
      edit.type = "button";
      edit.addEventListener("click", () => openEdit(f));
      const del = make("button", "ghost danger", "SİL");
      del.type = "button";
      del.addEventListener("click", async () => {
        if (!confirm(`"${f.title}" arşivden silinsin mi?`)) return;
        const { error: e } = await sb.from("films").delete().eq("id", f.id);
        if (e) return alert("Silinemedi: " + e.message);
        loadFilms();
      });
      tdAct.append(edit, del);
      tr.append(tdCheck, tdTitle, tdCats, tdAct);
      body.append(tr);
    });
    updateBulkBar();
    renderCategoryList();     // film sayıları güncellensin
  }

  function selectedFilmIds() { return qa(".film-check:checked").map(c => c.value); }

  function updateBulkBar() {
    const n = selectedFilmIds().length;
    q("#bulk-bar").hidden = n === 0 || !catReady;
    q("#bulk-count").textContent = `${n} film seçildi`;
  }

  async function bulkChange(add) {
    const cat = q("#bulk-cat").value;
    const ids = selectedFilmIds();
    if (!cat || !ids.length) return;
    const jobs = films.filter(f => ids.includes(f.id)).map(f => {
      let cats = filmCats(f).filter(c => c !== cat);
      if (add) cats = [...cats, cat];
      if (!cats.length) return null;               // filmin en az bir kategorisi kalmalı
      return sb.from("films").update({ categories: cats, category: cats[0] }).eq("id", f.id);
    }).filter(Boolean);
    const skipped = ids.length - jobs.length;
    const results = await Promise.all(jobs);
    const failed = results.find(r => r.error);
    if (failed) alert("Bazı filmler güncellenemedi: " + failed.error.message);
    if (skipped) alert(`${skipped} filmin tek kategorisi bu olduğu için çıkarılmadı (her filmin en az bir kategorisi olmalı).`);
    await loadFilms();
  }

  let editing = null;
  function openEdit(f) {
    editing = f;
    showErr("#e-err", "");
    q("#edit-heading").textContent = f.title;
    q("#e-title").value = f.title || "";
    q("#e-year").value = f.year || "";
    q("#e-duration").value = f.duration || "";
    q("#e-director").value = f.director || "";
    q("#e-country").value = f.country || "";
    q("#e-language").value = f.language || "";
    q("#e-description").value = f.description || "";
    q("#e-poster").value = f.poster || "";
    q("#e-video").value = f.video || "";
    q("#e-original").value = f.original_title || "";
    q("#e-cast").value = f.cast_names || "";
    q("#e-rights").checked = f.rights_confirmed === true;
    q("#e-tmdb-note").hidden = true;

    const cats = filmCats(f);
    const names = [...new Set([...categories.map(c => c.name), ...cats])];   // silinmiş eski kategori de görünsün
    fillSelect(q("#e-category"), names);
    q("#e-category").value = cats[0] || names[0];
    renderChips(q("#e-extra-cats"), names, cats.slice(1), q("#e-category").value);
    q("#e-extra-cats").parentElement.querySelector(".field-mini").hidden = !catReady;
    q("#e-extra-cats").hidden = !catReady;
    q("#edit-dialog").showModal();
  }

  async function saveEdit(e) {
    e.preventDefault();
    if (!editing) return;
    const main = q("#e-category").value;
    const cats = [main, ...checkedChips(q("#e-extra-cats")).filter(c => c !== main)];
    const update = {
      title: q("#e-title").value.trim(),
      year: q("#e-year").value.trim(),
      duration: q("#e-duration").value.trim(),
      director: q("#e-director").value.trim(),
      country: q("#e-country").value.trim(),
      language: q("#e-language").value.trim(),
      description: q("#e-description").value.trim(),
      poster: q("#e-poster").value.trim(),
      video: q("#e-video").value.trim(),
      category: main
    };
    if (!update.title) return showErr("#e-err", "Film adı boş olamaz.");
    if (catReady) update.categories = cats;
    q("#e-save").disabled = true;
    let { error } = await sb.from("films").update(seoFields(update, "e")).eq("id", editing.id);
    const noSeoColumns = seoColumnsMissing(error);
    if (noSeoColumns) ({ error } = await sb.from("films").update(update).eq("id", editing.id));
    q("#e-save").disabled = false;
    if (noSeoColumns && !error) alert("Film kaydedildi, ama orijinal ad, oyuncular ve yayın hakkı kaydedilemedi: önce Supabase SQL Editor'de supabase-seo.sql dosyasını çalıştır.");
    if (error) return showErr("#e-err", "Kaydedilemedi: " + error.message);
    q("#edit-dialog").close();
    editing = null;
    await loadFilms();
  }

  /* =================================================================
     ÜYELİK TÜRLERİ
     ================================================================= */
  function badgePreview(t) {
    const b = make("span", "member-badge");
    b.style.setProperty("--badge", t.color);
    b.textContent = `${t.icon} ${t.name || "Üyelik adı"}`;
    return b;
  }
  const durationText = d => (d == null ? "Süresiz" : d % 365 === 0 ? `${d / 365} yıl` : d % 30 === 0 ? `${d / 30} ay` : `${d} gün`);

  function updateTypePreview() {
    q("#type-preview").replaceChildren(badgePreview({ name: q("#type-name").value.trim(), icon: q("#type-icon").value, color: q("#type-color").value }));
  }

  async function loadTypes() {
    const { data, error } = await sb.from("membership_types").select("*").order("created_at");
    const missing = isMissingTable(error);
    q("#mem-setup-note").hidden = !missing;
    types = !error && data ? data : [];
    const list = q("#type-list");
    list.replaceChildren();
    if (error && !missing) list.append(make("p", "err", "Yüklenemedi: " + error.message));
    types.forEach(t => {
      const row = make("div", "type-row");
      row.append(badgePreview(t), make("span", "type-dur", durationText(t.duration_days)));
      if ("forum_access" in t) {
        // Forum ayarları (sonradan da değiştirilebilir)
        const flag = (field, text) => {
          const lab = make("label", "chip");
          const box = make("input");
          box.type = "checkbox";
          box.checked = !!t[field];
          box.addEventListener("change", async () => {
            const { error: e } = await sb.from("membership_types").update({ [field]: box.checked }).eq("id", t.id);
            if (e) { box.checked = !box.checked; return alert("Kaydedilemedi: " + e.message); }
            t[field] = box.checked;
          });
          lab.append(box, document.createTextNode(" " + text));
          return lab;
        };
        row.append(flag("forum_access", "Forumda yazar"), flag("forum_only", "Sadece forumda görünür"));
      }
      const del = make("button", "ghost danger", "SİL");
      del.type = "button";
      del.addEventListener("click", async () => {
        if (!confirm(`"${t.name}" türü silinsin mi?\nBu türdeki tüm hediye kodları ve üyelikler (rozetler) de silinir.`)) return;
        const { error: e } = await sb.from("membership_types").delete().eq("id", t.id);
        if (e) return alert("Silinemedi: " + e.message);
        loadMembersPanel();
      });
      row.append(del);
      list.append(row);
    });
    fillSelect(q("#code-type"), []);
    q("#code-type").replaceChildren(...types.map(t => { const o = make("option", "", `${t.icon} ${t.name} (${durationText(t.duration_days)})`); o.value = t.id; return o; }));
  }

  async function addType(e) {
    e.preventDefault();
    showErr("#type-err", "");
    const d = q("#type-duration").value;
    const { error } = await sb.from("membership_types").insert({
      name: q("#type-name").value.trim(),
      icon: q("#type-icon").value,
      color: q("#type-color").value,
      duration_days: d ? Number(d) : null,
      // Forum ayarları yalnızca işaretliyse gönderilir (supabase-forum.sql kurulmamışsa da tür oluşturulabilsin)
      ...(q("#type-forum-access").checked ? { forum_access: true } : {}),
      ...(q("#type-forum-only").checked ? { forum_only: true } : {})
    });
    if (error && /forum_(access|only)/.test(error.message)) {
      return showErr("#type-err", "Forum ayarları için önce supabase-forum.sql dosyasını çalıştır.");
    }
    if (error) return showErr("#type-err", /duplicate|unique/i.test(error.message) ? "Bu adda bir tür zaten var." : "Oluşturulamadı: " + error.message);
    q("#type-name").value = "";
    q("#type-forum-access").checked = q("#type-forum-only").checked = false;
    updateTypePreview();
    loadTypes();
  }

  /* =================================================================
     HEDİYE KODLARI
     ================================================================= */
  // Karışabilecek harfler (I, O, 0, 1) yok; 32 harfli alfabe → her karakter tam eşit olasılıkla seçilir
  const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  function newCode() {
    const bytes = new Uint8Array(12);
    crypto.getRandomValues(bytes);
    const chars = [...bytes].map(b => ALPHABET[b % 32]).join("");
    return `TLF-${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`;
  }

  const SITE_KEY = "tlf_admin_site_url";
  function siteUrl() {
    const v = q("#site-url").value.trim().replace(/\/+$/, "");
    return /^https?:\/\//.test(v) ? v : "https://thelastframe.bid";
  }
  const giftLink = code => `${siteUrl()}/hediye.html?kod=${code}`;

  async function createCodes(e) {
    e.preventDefault();
    showErr("#code-err", "");
    const typeId = q("#code-type").value;
    if (!typeId) return showErr("#code-err", "Önce bir üyelik türü oluştur.");
    const count = Math.min(50, Math.max(1, Number(q("#code-count").value) || 1));
    const exp = q("#code-expires").value;
    const rows = Array.from({ length: count }, () => ({
      code: newCode(),
      type_id: typeId,
      note: q("#code-note").value.trim(),
      expires_at: exp ? new Date(exp + "T23:59:59").toISOString() : null
    }));
    const { error } = await sb.from("gift_codes").insert(rows);
    if (error) return showErr("#code-err", "Kod oluşturulamadı: " + error.message);
    q("#code-note").value = "";
    await loadCodes();
    // Tek kod oluşturulduysa hediye kartını hemen göster
    if (count === 1) {
      const created = codes.find(c => c.code === rows[0].code);
      if (created) openGiftCard(created);
    }
  }

  let codes = [];
  let codeFilter = "all";
  async function loadCodes() {
    const { data, error } = await sb.from("gift_codes")
      .select("code, note, created_at, expires_at, redeemed_at, revoked, membership_types(name, color, icon, duration_days), profiles(username)")
      .order("created_at", { ascending: false })
      .limit(500);
    codes = !error && data ? data : [];
    renderCodes(error);
  }

  function codeStatus(c) {
    if (c.redeemed_at) return { key: "used", text: `Kullanıldı: ${c.profiles ? c.profiles.username : "silinmiş üye"} · ${fmtDate(c.redeemed_at)}` };
    if (c.revoked) return { key: "revoked", text: "İptal edildi" };
    if (c.expires_at && Date.parse(c.expires_at) < Date.now()) return { key: "expired", text: "Süresi doldu" };
    return { key: "open", text: c.expires_at ? `Kullanılmadı · son gün ${fmtDate(c.expires_at)}` : "Kullanılmadı" };
  }

  function renderCodes(error) {
    const body = q("#code-list");
    body.replaceChildren();
    const list = codes.filter(c => {
      const s = codeStatus(c).key;
      return codeFilter === "all" || (codeFilter === "open" ? s === "open" : s === "used");
    });
    q("#code-empty").hidden = list.length > 0;
    q("#code-empty").textContent = error && !isMissingTable(error) ? "Kodlar yüklenemedi: " + error.message : "Bu listede kod yok.";
    list.forEach(c => {
      const st = codeStatus(c);
      const tr = make("tr", "code-" + st.key);
      tr.append(make("td", "mono", c.code));
      const tdType = make("td");
      if (c.membership_types) tdType.append(badgePreview(c.membership_types));
      tr.append(tdType, make("td", "", c.note || "—"), make("td", "status", st.text));
      const act = make("td", "actions");
      if (st.key === "open") {
        const card = make("button", "ghost", "KART");
        card.type = "button";
        card.addEventListener("click", () => openGiftCard(c));
        const copy = make("button", "ghost", "LİNK");
        copy.type = "button";
        copy.addEventListener("click", () => copyText(giftLink(c.code), copy));
        const revoke = make("button", "ghost danger", "İPTAL");
        revoke.type = "button";
        revoke.addEventListener("click", async () => {
          if (!confirm(`${c.code} kodu iptal edilsin mi? Artık kullanılamaz.`)) return;
          const { error: e } = await sb.from("gift_codes").update({ revoked: true }).eq("code", c.code);
          if (e) return alert("İptal edilemedi: " + e.message);
          loadCodes();
        });
        act.append(card, copy, revoke);
      }
      tr.append(act);
      body.append(tr);
    });
  }

  async function copyText(text, btn) {
    try {
      await navigator.clipboard.writeText(text);
    } catch (e) {
      const t = make("textarea"); t.value = text; document.body.append(t); t.select();
      document.execCommand("copy"); t.remove();
    }
    if (btn) { const old = btn.textContent; btn.textContent = "KOPYALANDI ✓"; setTimeout(() => (btn.textContent = old), 1400); }
  }

  /* ---------- Hediye kartı (PNG) ---------- */
  let cardCode = null;
  const logo = new Image();
  logo.src = "../media/logo-256.webp";

  function giftMessage(c) {
    const t = c.membership_types || {};
    return `Merhaba${c.note ? " " + c.note : ""},\n\nSana The Last Frame'de "${t.name}" üyeliği hediye ediyorum. ` +
      `Aşağıdaki linke tıklayıp kendi e-postanla üye olduğunda rozetin hesabına eklenecek:\n${giftLink(c.code)}\n\nHediye kodun: ${c.code}`;
  }

  function drawCard(c) {
    const t = c.membership_types || { name: "Üyelik", color: "#c5a46a", icon: "★" };
    const cv = q("#gift-canvas");
    const g = cv.getContext("2d");
    const W = cv.width, H = cv.height;

    const bg = g.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, "#2a211d");
    bg.addColorStop(1, "#0f0e0d");
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    const glow = g.createRadialGradient(W / 2, 0, 20, W / 2, 0, W * 0.7);
    glow.addColorStop(0, "rgba(197,164,106,.28)");
    glow.addColorStop(1, "rgba(197,164,106,0)");
    g.fillStyle = glow;
    g.fillRect(0, 0, W, H);

    g.strokeStyle = "rgba(197,164,106,.75)";
    g.lineWidth = 3;
    g.strokeRect(28, 28, W - 56, H - 56);
    g.strokeStyle = "rgba(197,164,106,.25)";
    g.lineWidth = 1.5;
    g.strokeRect(44, 44, W - 88, H - 88);

    if (logo.complete && logo.naturalWidth) g.drawImage(logo, W / 2 - 55, 80, 110, 110);

    g.textAlign = "center";
    g.fillStyle = "#c5a46a";
    g.font = "600 22px Arial, sans-serif";
    g.fillText("T H E   L A S T   F R A M E", W / 2, 232);

    g.fillStyle = "#e9dfcf";
    g.font = "400 64px Georgia, serif";
    g.fillText("Hediye Üyelik", W / 2, 312);

    g.fillStyle = t.color;
    g.font = "700 36px Arial, sans-serif";
    g.fillText(`${t.icon}  ${t.name.toLocaleUpperCase("tr")}`, W / 2, 376);

    g.fillStyle = "#aaa198";
    g.font = "400 22px Arial, sans-serif";
    const dur = t.duration_days == null ? "Süresiz üyelik" : `${durationText(t.duration_days)} geçerli üyelik`;
    g.fillText(c.note ? `${c.note} için · ${dur}` : dur, W / 2, 418);

    // Kod kutusu
    g.fillStyle = "rgba(0,0,0,.35)";
    g.fillRect(W / 2 - 300, 456, 600, 84);
    g.strokeStyle = "rgba(197,164,106,.6)";
    g.lineWidth = 2;
    g.strokeRect(W / 2 - 300, 456, 600, 84);
    g.fillStyle = "#f0ece5";
    g.font = "700 42px 'Courier New', monospace";
    g.fillText(c.code, W / 2, 512);

    g.fillStyle = "#aaa198";
    g.font = "400 20px Arial, sans-serif";
    g.fillText(`${siteUrl().replace(/^https?:\/\//, "")}/hediye.html adresinde kodu kullan`, W / 2, 590);
  }

  function openGiftCard(c) {
    cardCode = c;
    drawCard(c);
    if (!logo.complete) logo.onload = () => drawCard(c);
    q("#gift-message").value = giftMessage(c);
    q("#gift-dialog").showModal();
  }

  /* =================================================================
     ÜYELER
     ================================================================= */
  async function loadMembers() {
    const { data, error } = await sb.from("memberships")
      .select("id, starts_at, ends_at, code, profiles(username), membership_types(name, color, icon)")
      .order("created_at", { ascending: false })
      .limit(500);
    const body = q("#member-list");
    body.replaceChildren();
    const list = !error && data ? data : [];
    q("#member-empty").hidden = list.length > 0;
    if (error && !isMissingTable(error)) { q("#member-empty").hidden = false; q("#member-empty").textContent = "Yüklenemedi: " + error.message; }
    list.forEach(m => {
      const tr = make("tr");
      const expired = m.ends_at && Date.parse(m.ends_at) < Date.now();
      if (expired) tr.className = "code-expired";
      const tdType = make("td");
      if (m.membership_types) tdType.append(badgePreview(m.membership_types));
      const act = make("td", "actions");
      const del = make("button", "ghost danger", "İPTAL ET");
      del.type = "button";
      del.addEventListener("click", async () => {
        if (!confirm(`${m.profiles ? m.profiles.username : "Bu üye"} kişisinin üyeliği iptal edilsin mi? Rozet kaldırılır.`)) return;
        const { error: e } = await sb.from("memberships").delete().eq("id", m.id);
        if (e) return alert("İptal edilemedi: " + e.message);
        loadMembers();
      });
      act.append(del);
      tr.append(make("td", "", m.profiles ? m.profiles.username : "silinmiş üye"), tdType,
        make("td", "", fmtDate(m.starts_at)), make("td", "", m.ends_at ? fmtDate(m.ends_at) + (expired ? " (doldu)" : "") : "Süresiz"), act);
      body.append(tr);
    });
  }

  async function clearAvatar(e) {
    e.preventDefault();
    const msg = q("#avatar-msg");
    msg.hidden = true;
    const name = q("#avatar-user").value.trim();
    const { data: p, error } = await sb.from("profiles").select("id, username, avatar_path")
      .ilike("username", name.replace(/[\\%_]/g, "\\$&")).maybeSingle();
    if (error || !p) { msg.textContent = "Bu kullanıcı bulunamadı."; msg.className = "err"; msg.hidden = false; return; }
    if (!p.avatar_path) { msg.textContent = `${p.username} kullanıcısının profil fotoğrafı yok.`; msg.className = "ok"; msg.hidden = false; return; }
    if (!confirm(`${p.username} kullanıcısının profil fotoğrafı kaldırılsın mı?`)) return;
    const { error: e1 } = await sb.rpc("admin_clear_avatar", { p_user: p.id });
    if (e1) { msg.textContent = "Kaldırılamadı: " + e1.message; msg.className = "err"; msg.hidden = false; return; }
    await sb.storage.from("avatars").remove([p.avatar_path]).catch(() => {});
    msg.textContent = `${p.username} kullanıcısının fotoğrafı kaldırıldı.`;
    msg.className = "ok";
    msg.hidden = false;
    q("#avatar-user").value = "";
  }

  let membersLoaded = false;
  async function loadMembersPanel() {
    membersLoaded = true;
    await loadTypes();
    await Promise.all([loadCodes(), loadMembers()]);
  }

  /* =================================================================
     FORUM BÖLÜMLERİ
     ================================================================= */
  let sections = [];
  let forumReady = false;
  const SECTION_ICONS = ["✦", "☺", "☕", "★", "◎", "◆", "☾", "♛", "❖", "✎", "♪", "⚑"];

  async function loadForumPanel() {
    if (!types.length) await loadTypes();
    const [{ data, error }, { data: tps }] = await Promise.all([
      sb.from("forum_sections").select("*").order("sort").order("name"),
      sb.from("topics").select("category")
    ]);
    forumReady = !error;
    q("#forum-setup-note").hidden = forumReady;
    q("#section-add").hidden = !forumReady;
    sections = !error && data ? data : [];
    const counts = {};
    (tps || []).forEach(t => { counts[t.category] = (counts[t.category] || 0) + 1; });
    renderSections(counts);
    if (error && !isMissingTable(error)) q("#section-list").replaceChildren(make("p", "err", "Yüklenemedi: " + error.message));
  }

  function renderSections(counts) {
    const list = q("#section-list");
    list.replaceChildren();
    sections.forEach((s, i) => {
      const row = make("div", "section-row");
      const update = async (fields, revert) => {
        const { error } = await sb.from("forum_sections").update(fields).eq("id", s.id);
        if (error) { if (revert) revert(); return alert("Kaydedilemedi: " + error.message); }
        Object.assign(s, fields);
      };

      const icon = make("select");
      icon.title = "Simge";
      [...new Set([s.icon, ...SECTION_ICONS])].forEach(c => icon.append(make("option", "", c)));
      icon.value = s.icon;
      icon.addEventListener("change", () => update({ icon: icon.value }));

      const nameBox = make("div");
      const name = make("input");
      name.type = "text"; name.value = s.name; name.maxLength = 40;
      name.setAttribute("aria-label", "Bölüm adı");
      const save = make("button", "ghost", "KAYDET");
      save.type = "button"; save.hidden = true; save.style.marginTop = "6px";
      name.addEventListener("input", () => { save.hidden = name.value.trim() === s.name || !name.value.trim(); });
      save.addEventListener("click", async () => {
        const { error } = await sb.rpc("rename_forum_section", { p_id: s.id, p_name: name.value.trim() });
        if (error) return alert("Ad değiştirilemedi: " + error.message);
        loadForumPanel();
      });
      nameBox.append(name, save);

      const desc = make("input", "sr-desc");
      desc.type = "text"; desc.value = s.description || ""; desc.maxLength = 160; desc.placeholder = "Açıklama";
      desc.addEventListener("change", () => update({ description: desc.value.trim() }));

      const who = make("select", "sr-who");
      who.title = "Kim yazabilir";
      const all = make("option", "", "Forum yetkisi olan herkes"); all.value = "";
      who.append(all, ...types.filter(t => t.forum_access).map(t => {
        const o = make("option", "", `Sadece ${t.icon} ${t.name}`); o.value = t.id; return o;
      }));
      if (s.write_type_id && ![...who.options].some(o => o.value === s.write_type_id)) {
        const t = types.find(x => x.id === s.write_type_id);
        const o = make("option", "", t ? `Sadece ${t.icon} ${t.name} (forum yetkisi kapalı)` : "Silinmiş rozet"); o.value = s.write_type_id;
        who.append(o);
      }
      who.value = s.write_type_id || "";
      const prev = who.value;
      who.addEventListener("change", () => update({ write_type_id: who.value || null }, () => { who.value = prev; }));

      const count = make("span", "cat-count", `${counts[s.name] || 0} konu`);
      const up = make("button", "ghost icon", "↑");
      const down = make("button", "ghost icon", "↓");
      up.type = down.type = "button";
      up.disabled = i === 0;
      down.disabled = i === sections.length - 1;
      up.addEventListener("click", () => moveSection(i, -1));
      down.addEventListener("click", () => moveSection(i, 1));

      const del = make("button", "ghost danger", "SİL");
      del.type = "button";
      del.addEventListener("click", async () => {
        const others = sections.filter(x => x.id !== s.id);
        if (!others.length) return alert("En az bir bölüm kalmalı.");
        const n = counts[s.name] || 0;
        let target = others[0];
        if (n) {
          const pick = prompt(`"${s.name}" bölümündeki ${n} konu hangi bölüme taşınsın?\n\n` +
            others.map((x, k) => `${k + 1}) ${x.name}`).join("\n") + "\n\nNumarasını yaz:", "1");
          if (pick === null) return;
          target = others[Number(pick) - 1];
          if (!target) return alert("Geçersiz numara.");
        }
        if (!confirm(`"${s.name}" bölümü silinsin mi?` + (n ? `\n${n} konu "${target.name}" bölümüne taşınacak.` : ""))) return;
        const { error } = await sb.rpc("delete_forum_section", { p_id: s.id, p_move_to: target.id });
        if (error) return alert("Silinemedi: " + error.message);
        loadForumPanel();
      });

      row.append(icon, nameBox, desc, who, count, up, down, del);
      list.append(row);
    });
  }

  async function moveSection(index, dir) {
    const order = [...sections];
    [order[index], order[index + dir]] = [order[index + dir], order[index]];
    const results = await Promise.all(order.map((s, i) => sb.from("forum_sections").update({ sort: i + 1 }).eq("id", s.id)));
    const failed = results.find(r => r.error);
    if (failed) alert("Sıra kaydedilemedi: " + failed.error.message);
    loadForumPanel();
  }

  async function addSection(e) {
    e.preventDefault();
    showErr("#section-err", "");
    const name = q("#section-name").value.trim();
    if (!name) return;
    if (sections.some(s => s.name.toLocaleLowerCase("tr") === name.toLocaleLowerCase("tr"))) {
      return showErr("#section-err", "Bu adda bir bölüm zaten var.");
    }
    const sort = Math.max(0, ...sections.map(s => s.sort || 0)) + 1;
    const { error } = await sb.from("forum_sections").insert({
      name, icon: q("#section-icon").value, description: q("#section-desc").value.trim(), sort
    });
    if (error) return showErr("#section-err", "Eklenemedi: " + error.message);
    q("#section-name").value = q("#section-desc").value = "";
    loadForumPanel();
  }

  async function refreshAll() {
    await loadCategories();
    await loadFilms();
  }

  /* =================================================================
     BAŞLAT (film ekleme aracında yönetici girişi yapılınca çağrılır)
     ================================================================= */
  function bind() {
    qa(".tool-tab").forEach(t => t.addEventListener("click", () => showPanel(t.dataset.panel)));
    q("#cat-add").addEventListener("submit", addCategory);
    q("#f-category").addEventListener("change", () => {
      const keep = checkedChips(q("#f-extra-cats"));
      renderChips(q("#f-extra-cats"), categories.map(c => c.name), keep, q("#f-category").value);
    });
    q("#film-check-all").addEventListener("change", e => { qa(".film-check").forEach(c => (c.checked = e.target.checked)); updateBulkBar(); });
    q("#bulk-add").addEventListener("click", () => bulkChange(true));
    q("#bulk-remove").addEventListener("click", () => bulkChange(false));
    q("#edit-form").addEventListener("submit", saveEdit);
    q("#e-cancel").addEventListener("click", () => q("#edit-dialog").close());
    q("#e-category").addEventListener("change", () => {
      const keep = checkedChips(q("#e-extra-cats"));
      const names = [...q("#e-category").options].map(o => o.value);
      renderChips(q("#e-extra-cats"), names, keep, q("#e-category").value);
    });

    q("#type-add").addEventListener("submit", addType);
    ["#type-name", "#type-icon", "#type-color"].forEach(s => q(s).addEventListener("input", updateTypePreview));
    q("#code-form").addEventListener("submit", createCodes);
    qa(".code-filter [data-show]").forEach(b => b.addEventListener("click", () => {
      codeFilter = b.dataset.show;
      qa(".code-filter [data-show]").forEach(x => x.classList.toggle("on", x === b));
      renderCodes();
    }));
    try { q("#site-url").value = localStorage.getItem(SITE_KEY) || q("#site-url").value; } catch (e) {}
    q("#site-url").addEventListener("change", () => { try { localStorage.setItem(SITE_KEY, siteUrl()); } catch (e) {} });

    q("#gift-close").addEventListener("click", () => q("#gift-dialog").close());
    q("#gift-copy-link").addEventListener("click", e => cardCode && copyText(giftLink(cardCode.code), e.target));
    q("#gift-copy-msg").addEventListener("click", e => cardCode && copyText(giftMessage(cardCode), e.target));
    q("#gift-download").addEventListener("click", () => {
      if (!cardCode) return;
      q("#gift-canvas").toBlob(blob => {
        const a = make("a");
        a.href = URL.createObjectURL(blob);
        a.download = `hediye-${cardCode.code}.png`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      }, "image/png");
    });
    q("#avatar-clear").addEventListener("submit", clearAvatar);
    q("#section-add").addEventListener("submit", addSection);
    updateTypePreview();
  }

  async function init() {
    if (!started) { bind(); started = true; }
    await refreshAll();
    let tab = "add";
    try { tab = localStorage.getItem(TAB_KEY) || "add"; } catch (e) {}
    showPanel(["add", "films", "cats", "members", "forum"].includes(tab) ? tab : "add");
  }

  return {
    init,
    loadFilms,
    categoriesReady: () => catReady,
    // Yeni film eklenirken seçilen kategoriler (ana kategori ilk sırada)
    selectedNewCategories: () => {
      const main = q("#f-category").value;
      return [main, ...checkedChips(q("#f-extra-cats")).filter(c => c !== main)];
    }
  };
})();

// film-ekle.html bu modülü "window.AdminTools" olarak arar ("const" tek başına window'a eklenmez)
window.AdminTools = AdminTools;
