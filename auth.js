// The Last Frame — üye sistemi (Supabase)
// Şifreler ve oturumlar Supabase Auth tarafından yönetilir.

const Auth = (() => {
  const COLORS = ["#a83b35", "#c5a46a", "#536456", "#666b7a", "#8a5c45"];
  let user = null;

  async function load() {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) { user = null; return null; }

    const [{ data: profile }, { data: favs }] = await Promise.all([
      sb.from("profiles").select("*").eq("id", session.user.id).maybeSingle(),
      sb.from("favorites").select("film_id").eq("user_id", session.user.id)
    ]);

    user = profile ? {
      ...profile,
      email: session.user.email,
      joined: Date.parse(profile.created_at),
      favorites: (favs || []).map(f => f.film_id)
    } : null;
    return user;
  }

  const current = () => user;
  const isFavorite = id => !!user && user.favorites.includes(id);

  async function register({ username, email, password }) {
    username = (username || "").trim();
    email = (email || "").trim();
    if (!/^[\p{L}\p{N}_]{3,20}$/u.test(username)) throw new Error("Kullanıcı adı 3-20 karakter olmalı (harf, rakam, alt çizgi).");
    if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error("Geçerli bir e-posta adresi gir.");
    if ((password || "").length < 6) throw new Error("Şifre en az 6 karakter olmalı.");

    const { data: taken } = await sb.from("profiles").select("id")
      .ilike("username", username.replace(/[\\%_]/g, "\\$&")).limit(1);
    if (taken && taken.length) throw new Error("Bu kullanıcı adı alınmış.");

    const { data, error } = await sb.auth.signUp({ email, password, options: { data: { username } } });
    if (error) {
      if (/already|registered/i.test(error.message)) throw new Error("Bu e-posta ile zaten bir hesap var.");
      if (/Database error/i.test(error.message)) throw new Error("Kayıt tamamlanamadı. Kullanıcı adı alınmış olabilir veya kurulum eksik.");
      throw new Error(error.message);
    }
    if (!data.session) return { needsConfirm: true };
    await load();
    return { needsConfirm: false };
  }

  async function login({ email, password }) {
    const { error } = await sb.auth.signInWithPassword({ email: (email || "").trim(), password: password || "" });
    if (error) throw new Error("E-posta veya şifre hatalı.");
    await load();
    return user;
  }

  async function logout() {
    await sb.auth.signOut();
    user = null;
  }

  async function update({ bio, color }) {
    if (!user) return null;
    const { error } = await sb.from("profiles").update({ bio, color }).eq("id", user.id);
    if (error) throw new Error(error.message);
    user.bio = bio; user.color = color;
    return user;
  }

  async function toggleFavorite(filmId) {
    if (!user) return false;
    if (user.favorites.includes(filmId)) {
      const { error } = await sb.from("favorites").delete().eq("user_id", user.id).eq("film_id", filmId);
      if (error) throw new Error(error.message);
      user.favorites = user.favorites.filter(f => f !== filmId);
    } else {
      const { error } = await sb.from("favorites").insert({ user_id: user.id, film_id: filmId });
      if (error) throw new Error(error.message);
      user.favorites.push(filmId);
    }
    return user.favorites.includes(filmId);
  }

  /* ---------- Profil fotoğrafı ---------- */
  const AVATAR_BUCKET = "avatars";
  const AVATAR_SIZE = 320;   // fotoğraf bu boyuta (kare) küçültülüp JPEG olarak yüklenir

  function avatarUrl(u) {
    if (!u || !u.avatar_path || typeof SUPABASE_URL === "undefined") return "";
    return `${SUPABASE_URL}/storage/v1/object/public/${AVATAR_BUCKET}/` + u.avatar_path.split("/").map(encodeURIComponent).join("/");
  }

  function avatar(u, size) {
    const a = document.createElement("span");
    a.className = "avatar" + (size ? " " + size : "");
    const letter = () => {
      a.classList.remove("has-photo");
      a.textContent = ((u.username || "?")[0] || "?").toLocaleUpperCase("tr");
      a.style.background = u.color || "#666b7a";
      a.style.color = u.color === "#c5a46a" ? "#111" : "#f0ece5";
    };
    const url = avatarUrl(u);
    if (url) {
      a.classList.add("has-photo");
      const img = document.createElement("img");
      img.src = url;
      img.alt = "";
      img.loading = "lazy";
      img.onerror = letter;          // fotoğraf açılamazsa baş harfe dön
      a.append(img);
    } else {
      letter();
    }
    return a;
  }

  // Seçilen resmi ortadan kare kırpıp küçültür ve JPEG'e çevirir (büyük fotoğraflar da hızlı yüklenir)
  function squareJpeg(file) {
    return new Promise((resolve, reject) => {
      if (!/^image\//.test(file.type)) return reject(new Error("Lütfen bir resim dosyası seç."));
      if (file.size > 15 * 1024 * 1024) return reject(new Error("Resim çok büyük (en fazla 15 MB)."));
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const side = Math.min(img.naturalWidth, img.naturalHeight);
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = AVATAR_SIZE;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#1b1918";
        ctx.fillRect(0, 0, AVATAR_SIZE, AVATAR_SIZE);
        ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, AVATAR_SIZE, AVATAR_SIZE);
        URL.revokeObjectURL(url);
        canvas.toBlob(b => (b ? resolve(b) : reject(new Error("Resim işlenemedi."))), "image/jpeg", 0.86);
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Bu resim açılamadı. JPEG veya PNG dene.")); };
      img.src = url;
    });
  }

  async function setAvatar(file) {
    if (!user) throw new Error("Önce giriş yapmalısın.");
    const blob = await squareJpeg(file);
    const path = `${user.id}/avatar-${Date.now()}.jpg`;
    const store = sb.storage.from(AVATAR_BUCKET);
    const { error: upErr } = await store.upload(path, blob, { contentType: "image/jpeg", cacheControl: "31536000", upsert: false });
    if (upErr) throw new Error("Fotoğraf yüklenemedi: " + upErr.message);
    const { error } = await sb.from("profiles").update({ avatar_path: path }).eq("id", user.id);
    if (error) {
      await store.remove([path]).catch(() => {});
      throw new Error("Fotoğraf kaydedilemedi: " + error.message);
    }
    const old = user.avatar_path;
    if (old && old !== path) store.remove([old]).catch(() => {});
    user.avatar_path = path;
    renderHeader();
    return user;
  }

  async function removeAvatar() {
    if (!user || !user.avatar_path) return user;
    const old = user.avatar_path;
    const { error } = await sb.from("profiles").update({ avatar_path: null }).eq("id", user.id);
    if (error) throw new Error("Fotoğraf kaldırılamadı: " + error.message);
    sb.storage.from(AVATAR_BUCKET).remove([old]).catch(() => {});
    user.avatar_path = null;
    renderHeader();
    return user;
  }

  /* ---------- Üyelik rozetleri ---------- */
  const badgeCache = new Map();   // kullanıcı id -> [{ name, color, icon, ends_at }]

  // Verilen kullanıcıların geçerli (süresi dolmamış) üyeliklerini tek sorguda yükler
  async function loadBadges(userIds) {
    const ids = [...new Set((userIds || []).filter(Boolean))].filter(id => !badgeCache.has(id));
    if (!ids.length) return badgeCache;
    ids.forEach(id => badgeCache.set(id, []));
    try {
      const query = cols => sb.from("memberships").select(`user_id, ends_at, membership_types(${cols})`).in("user_id", ids);
      let { data, error } = await query("name, color, icon, forum_only");
      if (error) ({ data, error } = await query("name, color, icon"));   // forum ayarları henüz kurulmadıysa
      if (error || !data) return badgeCache;   // tablo henüz kurulmadıysa rozetsiz devam
      const now = Date.now();
      data.forEach(m => {
        if (!m.membership_types || (m.ends_at && Date.parse(m.ends_at) < now)) return;
        badgeCache.get(m.user_id).push({ ...m.membership_types, ends_at: m.ends_at });
      });
    } catch (e) {}
    return badgeCache;
  }

  // "Sadece forumda görünür" rozetler yalnızca forum sayfasında ({ forum: true }) gösterilir
  const badgesOf = (id, opts) => (badgeCache.get(id) || []).filter(b => !b.forum_only || (opts && opts.forum));

  function badge(b) {
    const el = document.createElement("span");
    el.className = "member-badge";
    el.style.setProperty("--badge", /^#[0-9a-f]{6}$/i.test(b.color) ? b.color : "#c5a46a");
    el.textContent = `${b.icon || "★"} ${b.name}`;     // ad her zaman metin olarak yazılır
    el.title = b.ends_at ? `${b.name} · ${new Date(b.ends_at).toLocaleDateString("tr-TR")} tarihine kadar` : b.name;
    return el;
  }

  // Bir isim satırına (ör. yorum yazarı) kişinin rozetlerini ekler
  function appendBadges(target, userId, opts) {
    badgesOf(userId, opts).forEach(b => target.append(badge(b)));
  }

  // Üst menüye giriş / profil bağlantısını ekler
  function renderHeader() {
    const header = document.querySelector(".site-header");
    if (!header) return;
    const old = header.querySelector(".user-slot");
    if (old) old.remove();

    let slot;
    if (user) {
      slot = document.createElement("a");
      slot.href = "profil.html";
      slot.className = "user-slot user-chip";
      slot.title = "Profilim";
      const name = document.createElement("span");
      name.className = "user-name";
      name.textContent = user.username;
      slot.append(avatar(user, "sm"), name);
    } else {
      slot = document.createElement("a");
      slot.href = "giris.html";
      slot.className = "user-slot user-btn";
      slot.textContent = "GİRİŞ YAP";
    }
    header.append(slot);
  }

  // Stil dosyasını otomatik ekle
  if (!document.querySelector('link[href="auth.css"]')) {
    const l = document.createElement("link");
    l.rel = "stylesheet";
    l.href = "auth.css";
    document.head.append(l);
  }

  // Oturum yüklenince menüyü çiz; sayfalar `await Auth.ready` ile bekleyebilir
  const ready = load().catch(() => null).then(u => { renderHeader(); return u; });
  sb.auth.onAuthStateChange((event) => {
    if (event === "SIGNED_OUT") { user = null; renderHeader(); }
  });

  return {
    COLORS, ready, current, isFavorite, register, login, logout, update, toggleFavorite, avatar, renderHeader,
    avatarUrl, setAvatar, removeAvatar, loadBadges, badgesOf, badge, appendBadges
  };
})();
