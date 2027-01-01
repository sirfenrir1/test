// The Last Frame — film kataloğu (arşiv ve profil sayfaları paylaşır)
const baseFilms = [
  {
    id: "elephants-dream",
    pageSlug: "elephants-dream-2006",
    title: "Elephants Dream",
    year: "2006",
    director: "Bassam Kurdali",
    category: "Bağımsız",
    duration: "11 dk",
    country: "Hollanda",
    language: "İngilizce",
    description: "",
    posterTitle: "ELEPHANTS<br>DREAM",
    colors: ["#536456", "#17201b"],
    poster: "media/afis.jpg",
    hls: "",
    subtitles: [], // örn: [{ lang: "tr", label: "Türkçe", src: "media/elephants-dream-tr.vtt" }]
    video: "https://cjcskhnugtehkczfrfvh.supabase.co/storage/v1/object/public/filimler%20ve%20filmler/ed_1024_512kb.mp4"
  }
];


// ---- Supabase'deki filmler (yalnızca okunur) ----
const FILM_COLORS = {
  "Sanat Sineması": ["#8a5c45", "#211c1a"],
  "Bağımsız": ["#536456", "#17201b"],
  "Dünya Klasikleri": ["#666b7a", "#1c2028"],
  "Türk Sineması": ["#8b6c40", "#292016"]
};

const escapeHtml = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// Kategoriler (veritabanındaki "categories" tablosundan; yoksa yukarıdaki dört kategori geçerli)
let categoryList = ["Sanat Sineması", "Dünya Klasikleri", "Türk Sineması", "Bağımsız"]
  .map((name, i) => ({ name, color: FILM_COLORS[name][0], sort: i }));

// Kategori renginden kartın koyu ikinci tonunu üret
function darkShade(hex) {
  const n = parseInt(hex.slice(1), 16);
  const mix = c => Math.round(c * 0.28 + 0x14 * 0.72);
  return "#" + [n >> 16 & 255, n >> 8 & 255, n & 255].map(c => mix(c).toString(16).padStart(2, "0")).join("");
}

async function loadCategories() {
  try {
    const { data, error } = await sb.from("categories").select("name, color, sort").order("sort").order("name");
    if (!error && data && data.length) {
      categoryList = data;
      data.forEach(c => { FILM_COLORS[c.name] = [c.color, darkShade(c.color)]; });
    }
  } catch (e) {}
  return categoryList;
}

// Bir filmin kategorileri (eski kayıtlarda yalnızca "category" vardır)
const filmCategories = f => (Array.isArray(f.categories) && f.categories.length ? f.categories : (f.category ? [f.category] : []));

let films = baseFilms.map(f => ({ ...f, categories: filmCategories(f) }));

// Afişin üstündeki büyük harfli ad: Türkçe adlarda "i" → "İ", özgün adlarda "I" (GARINA GİRİŞİ, METROPOLIS)
function upperTitle(title, original) {
  const turkish = /[çğıöşüÇĞİÖŞÜ]/.test(title) || (original && original.toLowerCase() !== title.toLowerCase());
  return turkish ? title.toLocaleUpperCase("tr") : title.toUpperCase();
}

function filmFromRow(r) {
  const cats = filmCategories(r);
  return {
    id: r.id,
    title: r.title,
    year: r.year || "—",
    director: r.director || "—",
    category: cats[0] || r.category || "",
    categories: cats,
    duration: r.duration || "—",
    country: r.country || "—",
    language: r.language || "—",
    description: r.description || "",
    posterTitle: escapeHtml(upperTitle(r.title || "", r.original_title)),
    colors: FILM_COLORS[cats[0]] || FILM_COLORS["Sanat Sineması"],
    poster: r.poster || "",
    hls: "",
    video: r.video || "",
    subtitles: Array.isArray(r.subtitles) ? r.subtitles : [],
    qualities: Array.isArray(r.qualities) ? r.qualities : [],   // [{ label: "720p", src: "..." }, …]
    createdAt: r.created_at || "",
    remote: true
  };
}

// Film sayfasının adresi (/film/<ad>-<yıl>): araclar/seo-olustur.py ile birebir aynı kural.
function slugifyTitle(s) {
  const map = { ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u" };
  return String(s).toLocaleLowerCase("tr").replace(/[çğıöşü]/g, c => map[c])
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")   // â, é gibi harflerin işareti kalkar
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "film";
}
function assignPageSlugs(rows) {
  const used = new Set(baseFilms.map(f => f.pageSlug));
  rows.forEach(f => {
    const id = String(f.id);
    const year = String(f.year || "").trim();
    let slug = slugifyTitle(f.title || "") + (/^\d{4}$/.test(year) ? "-" + year : "");
    if (used.has(slug)) slug = /^[a-z0-9-]{1,80}$/.test(id) ? id : slugifyTitle(id);
    used.add(slug);
    f.pageSlug = slug;
  });
}

async function loadRemoteFilms() {
  await loadCategories();   // kart renkleri için önce kategoriler
  try {
    const { data, error } = await sb.from("films").select("*").order("created_at", { ascending: true });
    if (!error && data) {
      const remote = data.filter(r => r.title).map(filmFromRow);
      assignPageSlugs(remote);   // yalnızca veritabanındaki filmlerin sayfası vardır
      films = [...baseFilms.map(f => ({ ...f, categories: filmCategories(f) })), ...remote];
    }
  } catch (e) {}
  return films;
}
