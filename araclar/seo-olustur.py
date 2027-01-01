#!/usr/bin/env python3
"""
The Last Frame — film sayfaları ve site haritası üretici

Supabase'deki "films" tablosunu okur ve şunları yazar:
  • film/<ad>-<yıl>.html   → her film için oynatıcılı, Google'ın okuyabileceği kalıcı sayfa
  • kategori/<ad>.html     → filmi olan her kategori için liste sayfası
  • arsiv.html             → film kartları (yalnızca "otomatik" işaretleri arası; JavaScript'siz de okunur)
  • sitemap.xml            → herkese açık, dizine uygun bütün sayfalar
  • video-sitemap.xml      → izlenebilen filmlerin video bilgileri
  • _redirects             → adresi değişen film sayfaları için 301 yönlendirmeleri
  • araclar/seo-durum.json → film adreslerinin geçmişi (yönlendirmeler buradan üretilir; silme)

Elle yönetilen ayarlar: araclar/seo-ayar.json
Film bilgileri yalnızca veritabanından alınır; olmayan bilgi sayfaya yazılmaz.
Yalnızca Python'un kendi kütüphanelerini kullanır (ek kurulum gerekmez).

Çalıştırma (proje klasöründe):   python3 araclar/seo-olustur.py
GitHub'da .github/workflows/seo.yml bunu düzenli olarak kendiliğinden çalıştırır.
"""

import html
import json
import os
import re
import sys
import unicodedata
import urllib.error
import urllib.parse
import urllib.request

SITE = "https://thelastframe.bid"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FILM_DIR = os.path.join(ROOT, "film")
CAT_DIR = os.path.join(ROOT, "kategori")
STATE_FILE = os.path.join(ROOT, "araclar", "seo-durum.json")
CONFIG_FILE = os.path.join(ROOT, "araclar", "seo-ayar.json")
MARKER = "<!-- seo-olustur.py tarafından otomatik üretildi; elle düzenleme (bir sonraki çalıştırmada silinir) -->"

# Site haritasındaki herkese açık sayfalar (uzantısız adresler; Cloudflare .html'i bunlara yönlendirir)
STATIC_PAGES = ["/", "/arsiv", "/forum", "/bagimsiz", "/fon", "/gizlilik"]

LANG_NAMES = {"xx": "Diyalogsuz"}  # film ekleme aracı "xx" kodunu "Diyalogsuz" olarak gösterir

esc = lambda s: html.escape(str(s), quote=True)


# ---------------------------------------------------------------- veri
def supabase_settings():
    text = open(os.path.join(ROOT, "supabase-config.js"), encoding="utf-8").read()
    url = re.search(r"https://[a-z0-9]+\.supabase\.co", text)
    key = re.search(r"sb_publishable_[A-Za-z0-9_-]+|eyJ[A-Za-z0-9._-]+", text)
    if not url or not key:
        sys.exit("supabase-config.js içinde Supabase adresi veya anahtarı bulunamadı.")
    return url.group(0), key.group(0)


def fetch(table_query):
    url, key = supabase_settings()
    req = urllib.request.Request(f"{url}/rest/v1/{table_query}", headers={"apikey": key, "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read().decode("utf-8"))


def fetch_category_order():
    try:
        rows = fetch("categories?select=name,color,sort&order=sort.asc,name.asc")
        for c in rows:
            if re.match(r"^#[0-9a-fA-F]{6}$", str(c.get("color") or "")):
                CAT_COLORS[c["name"]] = (c["color"], dark_shade(c["color"]))
        return [c["name"] for c in rows]
    except Exception:
        return []          # tablo yoksa kategoriler filmlerden, alfabetik sırayla alınır


def base_films():
    """films.js içindeki, veritabanında olmayan filmler (ör. Elephants Dream)."""
    text = open(os.path.join(ROOT, "films.js"), encoding="utf-8").read()
    block = text[text.index("const baseFilms = ["):text.index("\n];")]
    out = []
    for part in re.split(r"\n  \{", block)[1:]:
        f = {k: v for k, v in re.findall(r'^\s{4}(\w+): "([^"]*)"', part, re.M)}
        if f.get("id") and f.get("title"):
            if f.get("poster") and not f["poster"].startswith("http"):
                f["poster"] = f"{SITE}/{f['poster']}"
            f["base"] = True
            out.append(f)
    return out


def read_json(path, default):
    if not os.path.exists(path):
        return default
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)


# ---------------------------------------------------------------- yardımcılar
def slugify(s):
    """Türkçe harfler sadeleşir; films.js'teki slugifyTitle() ile birebir aynı."""
    s = str(s).replace("I", "ı").replace("İ", "i").lower()
    s = s.translate(str.maketrans("çğıöşü", "cgiosu"))
    s = "".join(c for c in unicodedata.normalize("NFD", s) if not unicodedata.combining(c))   # â, é gibi harflerin işareti kalkar
    s = re.sub(r"[^a-z0-9]+", "-", s).strip("-")[:40]
    return s or "film"


def assign_slugs(films):
    """Film sayfasının adresi: ad + yıl ("Metropolis", 1927 → "metropolis-1927").
    Aynı adres ikinci kez çıkarsa kayıt numarası kullanılır. films.js'teki assignPageSlugs() ile aynı kural."""
    used, out = set(), {}
    for f in films:
        fid = str(f["id"])
        year = str(f.get("year") or "").strip()
        slug = slugify(f["title"]) + (f"-{year}" if re.match(r"^\d{4}$", year) else "")
        if slug in used:
            slug = fid if re.match(r"^[a-z0-9-]{1,80}$", fid) else slugify(fid)
        used.add(slug)
        out[fid] = slug
    return out


def legacy_slug(f):
    """15.12.2026 öncesindeki adres kuralı ("metropolis"); yalnızca ilk geçişte yönlendirme üretmek için."""
    fid, base = str(f["id"]), slugify(f["title"])
    m = re.match(r"^(.+)-[a-z0-9]{4}$", fid)
    return base if m and m.group(1) == base else fid


def update_addresses(films, slugs, state):
    """Adresi değişen filmlerin eski adreslerini saklar; yönlendirme listesini döndürür."""
    known, first_run = state.setdefault("filmler", {}), not state.get("filmler")
    current = set(slugs.values())
    for f in films:
        fid, slug = str(f["id"]), slugs[str(f["id"])]
        rec = known.setdefault(fid, {"adres": slug, "eski": []})
        old = [rec["adres"]] + ([legacy_slug(f)] if first_run and not f.get("base") else [])
        rec["eski"] = sorted({x for x in rec["eski"] + old if x != slug})
        rec["adres"] = slug
    for fid in [k for k in known if k not in slugs]:
        del known[fid]          # silinen film: eski adresleri de 404 olur
    return [(o, r["adres"]) for _, r in sorted(known.items()) for o in r["eski"] if o not in current]


def clean(v):
    v = (v or "").strip() if isinstance(v, str) else v
    return "" if v in (None, "", "—", "-") else v


def split_list(v):
    return [x.strip() for x in str(v).split(",") if x.strip()] if v else []


def categories_of(f):
    cats = f.get("categories") if isinstance(f.get("categories"), list) else []
    cats = [c for c in cats if c] or ([f["category"]] if f.get("category") else [])
    return cats


def language_text(v):
    v = clean(v)
    if not v:
        return ""
    return LANG_NAMES.get(v.lower(), v)


def minutes(v):
    m = re.match(r"^\s*(\d{1,3})\s*(dk|dakika|min)?\s*$", str(v or ""), re.I)
    return int(m.group(1)) if m else None


def short(text, n=155):
    text = re.sub(r"\s+", " ", text or "").strip()
    if len(text) <= n:
        return text
    cut = text[: n - 1].rsplit(" ", 1)[0]
    return cut.rstrip(",.;:-– ") + "…"


def js_uri(s):
    """JavaScript encodeURIComponent ile aynı (izle bağlantısı arşivdekiyle aynı olsun)."""
    return urllib.parse.quote(str(s), safe="-_.!~*'()")


def json_ld(obj):
    return json.dumps(obj, ensure_ascii=False, indent=2).replace("</", "<\\/")


def graph(*nodes):
    body = json_ld({"@context": "https://schema.org", "@graph": [n for n in nodes if n]})
    return f'  <script type="application/ld+json">\n{body}\n  </script>'


def breadcrumb(*items):
    return {
        "@type": "BreadcrumbList",
        "itemListElement": [{"@type": "ListItem", "position": i, "name": n, "item": u} for i, (n, u) in enumerate(items, 1)],
    }


def iso_time(v):
    """Veritabanı tarihini saat dilimiyle birlikte saniyeye yuvarlar."""
    m = re.match(r"^(\d{4}-\d\d-\d\d)[T ](\d\d:\d\d:\d\d)(?:\.\d+)?(Z|[+-]\d\d:?\d\d)?$", str(v or ""))
    return f"{m.group(1)}T{m.group(2)}{(m.group(3) or '+00:00').replace('Z', '+00:00')}" if m else ""


def iso_duration(sec):
    h, m, x = sec // 3600, sec % 3600 // 60, sec % 60
    return "PT" + (f"{h}H" if h else "") + (f"{m}M" if m else "") + (f"{x}S" if x else "")


def youtube_id(url):
    m = re.match(
        r"^https?://(?:www\.|m\.|music\.)?(?:youtu\.be/|youtube(?:-nocookie)?\.com/(?:watch\?(?:[^#]*&)?v=|embed/|shorts/|live/|v/))([\w-]{11})(?![\w-])",
        str(url or "").strip())
    return m.group(1) if m else ""


def youtube_thumbs(vid, state):
    """Küçük resimler: hqdefault her videoda vardır; 1280x720 sürümü yalnızca gerçekten varsa eklenir."""
    cache = state.setdefault("kapaklar", {})
    if vid not in cache:
        try:
            req = urllib.request.Request(f"https://i.ytimg.com/vi/{vid}/maxresdefault.jpg", method="HEAD")
            cache[vid] = urllib.request.urlopen(req, timeout=15).status == 200
        except urllib.error.HTTPError as e:
            if e.code != 404:
                return [f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg"]
            cache[vid] = False
        except Exception:
            return [f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg"]
    names = (["maxresdefault"] if cache[vid] else []) + ["hqdefault"]
    return [f"https://i.ytimg.com/vi/{vid}/{n}.jpg" for n in names]


def playback(f, config):
    """Film bu sayfada nasıl oynar?
      youtube → resmi gömülü oynatıcı   file → kendi dosyamız (yayımlama hakkı doğrulanmış)
      link    → yalnızca izleme sayfasına bağlantı   mismatch / none → izleme yok"""
    video = clean(f.get("video"))
    if not video:
        return "none"
    for m in config.get("video_uyusmazligi", []):
        if m["id"] == f["id"] and m["video"] in video and str(m["yil"]) == str(f.get("year") or ""):
            return "mismatch"
    if youtube_id(video):
        return "youtube"
    if re.search(r"\.(mp4|webm|mov|m4v|ogv|m3u8)(\?|$)", video, re.I):
        ok = f.get("rights_confirmed") is True or f["id"] in config.get("hak_onayli", [])
        return "file" if ok else "link"
    return "link"


def meta_description(f, desc):
    title, year = f["title"], clean(f.get("year"))
    head = title + (f" ({year})" if year else "")
    director, country = clean(f.get("director")), clean(f.get("country"))
    if desc:
        return short(head + (f", {director}. " if director else ". ") + desc)
    parts = [head] + ([f"{director} yönetmenliğinde"] if director else []) + ([f"{country} yapımı"] if country else [])
    return " ".join(parts) + " film. The Last Frame film arşivinde."


def video_object(f, kind, url, config, state):
    """Google'ın zorunlu tuttuğu ad, küçük resim ve tarih yoksa hiç üretilmez."""
    uploaded = iso_time(f.get("created_at")) or config.get("yukleme_tarihi", {}).get(f["id"], "")
    if kind not in ("youtube", "file") or not uploaded:
        return None
    video, desc, year = clean(f.get("video")), clean(f.get("description")), clean(f.get("year"))
    v = {"@type": "VideoObject", "@id": f"{url}#video", "name": f["title"] + (f" ({year})" if year else ""),
         "description": re.sub(r"\s+", " ", desc) if desc else meta_description(f, "")}
    if kind == "youtube":
        vid = youtube_id(video)
        v["thumbnailUrl"] = youtube_thumbs(vid, state)
        v["embedUrl"] = f"https://www.youtube.com/embed/{vid}"
        sec = config.get("video_sureleri", {}).get(vid)
    else:
        if not clean(f.get("poster")):
            return None
        v["thumbnailUrl"] = [clean(f.get("poster"))]
        v["contentUrl"] = video
        mins = minutes(clean(f.get("duration")))
        sec = config.get("video_sureleri", {}).get(f["id"]) or (mins * 60 if mins else None)
    v["uploadDate"] = uploaded
    if sec:
        v["duration"] = iso_duration(sec)
    v["_sn"] = sec          # yalnızca video site haritası için; sayfaya yazılmaz
    return v


# ---------------------------------------------------------------- şablon
def header():  # bağlantılar uzantısız: Cloudflare .html adreslerini yönlendirir, gereksiz adım olmasın
    return """  <header class="site-header">
    <a href="/" class="brand">
      <img class="brand-logo" src="media/logo-96.png" alt="The Last Frame logosu" width="48" height="48">
      <span>THE LAST FRAME</span>
    </a>
    <nav>
      <a href="/">Ana Sayfa</a>
      <a href="arsiv" class="nav-active">Film Arşivi</a>
      <a href="forum">Forum</a>
      <a href="bagimsiz">Bağımsız Sinema</a>
      <a href="fon">Film Fonu</a>
    </nav>
    <input type="search" id="search" class="search" placeholder="Film veya yönetmen ara..." aria-label="Film veya yönetmen ara">
  </header>"""


def footer():
    return """  <footer class="site-footer">
    <section class="footer-info" aria-label="İletişim">
      <div>
        <h2>İletişim</h2>
        <p>Soru, öneri ve iş birliği için bize yazabilirsin.</p>
        <a class="footer-mail" href="mailto:iletisim@thelastframe.bid">iletisim@thelastframe.bid</a>
      </div>
      <div>
        <h2>Telif bildirimi</h2>
        <p>Hak sahibi olduğun bir içerik için kaldırma talebini bize ilet.</p>
        <a href="mailto:iletisim@thelastframe.bid?subject=Telif%20bildirimi">Bildirim gönder</a>
      </div>
      <nav aria-label="Alt menü">
        <h2>Keşfet</h2>
        <a href="arsiv">Film Arşivi</a>
        <a href="forum">Forum</a>
        <a href="bagimsiz">Bağımsız Sinema</a>
        <a href="fon">Film Fonu</a>
        <a href="gizlilik">Gizlilik Politikası</a>
      </nav>
    </section>
    <div class="footer-brand">THE LAST FRAME</div>
    <p>Bağımsız dijital sinema platformu.</p>
    <p>© <span id="year"></span> The Last Frame. Tüm hakları saklıdır.</p>
  </footer>"""


# Yalnızca kategori sayfalarında. Film sayfalarına konmadı: otomatik reklamlar YouTube oynatıcısının
# üstüne gelebilir ve YouTube, yalnızca video içeren sayfalarda reklam satışını sınırlar.
ADSENSE = '''
  <!-- Google AdSense -->
  <script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-3960447706151452"
     crossorigin="anonymous"></script>'''


def head_tags(page_title, meta_desc, url, image, image_alt, og_type="website", og_title=None, css=(), extra=""):
    og_title = og_title or page_title
    styles = "\n".join(f'  <link rel="stylesheet" href="{c}">' for c in css)
    return f"""<!DOCTYPE html>
<html lang="tr">
<head>
  {MARKER}
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <base href="/">
  <title>{esc(page_title)}</title>
  <meta name="description" content="{esc(meta_desc)}">
  <meta name="robots" content="index, follow, max-image-preview:large, max-video-preview:-1">
  <link rel="canonical" href="{url}">
  <meta property="og:type" content="{og_type}">
  <meta property="og:site_name" content="The Last Frame">
  <meta property="og:locale" content="tr_TR">
  <meta property="og:title" content="{esc(og_title)}">
  <meta property="og:description" content="{esc(meta_desc)}">
  <meta property="og:url" content="{url}">
  <meta property="og:image" content="{esc(image)}">
  <meta property="og:image:alt" content="{esc(image_alt)}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="{esc(og_title)}">
  <meta name="twitter:description" content="{esc(meta_desc)}">
  <meta name="twitter:image" content="{esc(image)}">
{styles}
  <link rel="icon" type="image/png" href="media/favicon.png">
  <link rel="apple-touch-icon" href="media/apple-touch-icon.png">
{extra}
</head>"""


ACCOUNT_SCRIPTS = """  <script src="nav.js" defer></script>
  <script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2" defer></script>
  <script src="supabase-config.js" defer></script>
  <script src="auth.js" defer></script>"""


def player_html(f, kind):
    """Video, tıklama gerektirmeden HTML'in içinde durur (Google Video'nun şartı)."""
    video, title = clean(f.get("video")), f["title"]
    if kind == "youtube":
        src = (f"https://www.youtube-nocookie.com/embed/{youtube_id(video)}?controls=0&disablekb=1&fs=0&playsinline=1"
               f"&rel=0&iv_load_policy=3&hl=tr&enablejsapi=1&origin={js_uri(SITE)}")
        inner = (f'<div class="tlf-host"><iframe id="film-cercevesi" class="embed-frame" src="{esc(src)}" title="{esc(title)} (YouTube)" '
                 'allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen '
                 'referrerpolicy="strict-origin-when-cross-origin"></iframe></div>')
        status = "Film hazırlanıyor..."
    else:
        poster = clean(f.get("poster"))
        inner = (f'<video id="player" controls playsinline preload="none" src="{esc(video)}"'
                 + (f' poster="{esc(poster)}"' if poster else "") + "></video>")
        status = "Film hazırlanıyor..."
    data = {"video": video, "title": title, "filmId": f["id"],
            "film": {"subtitles": f.get("subtitles") or [], "qualities": f.get("qualities") or []}}
    payload = json.dumps(data, ensure_ascii=False).replace("</", "<\\/")
    return f"""
    <section class="film-page-player" aria-label="{esc(title)} filmini izle">
      <div class="video-box">{inner}</div>
      <p class="watch-status" id="watch-info">{status}</p>
    </section>
    <script type="application/json" id="film-verisi">{payload}</script>
"""


def film_page(f, slug, others, cat_slugs, config, state):
    title = f["title"]
    original = clean(f.get("original_title"))
    original = original if original and original.lower() != title.lower() else ""
    year, director, country = clean(f.get("year")), clean(f.get("director")), clean(f.get("country"))
    cast = split_list(clean(f.get("cast_names")))
    duration, lang = clean(f.get("duration")), language_text(f.get("language"))
    desc, poster, video = clean(f.get("description")), clean(f.get("poster")), clean(f.get("video"))
    cats = categories_of(f)
    subs = [s.get("label") or s.get("lang") for s in (f.get("subtitles") or []) if isinstance(s, dict)]
    subs = [s for s in subs if s]
    url = f"{SITE}/film/{slug}"
    kind = playback(f, config)
    playable = kind in ("youtube", "file")
    name_year = title + (f" ({year})" if year else "")

    # "İzle" yalnızca film bu sayfada gerçekten oynuyorsa yazılır
    page_title = f"{name_year} – Film Bilgileri{' ve İzle' if playable else ''} | The Last Frame"
    meta_desc = meta_description(f, desc)

    movie = {"@type": "Movie", "@id": f"{url}#film", "name": title, "url": url}
    if original:
        movie["alternateName"] = original
    if poster:
        movie["image"] = poster
    if desc:
        movie["description"] = short(desc, 500)
    if re.match(r"^\d{4}$", str(year)):
        movie["dateCreated"] = str(year)
    if director:
        movie["director"] = [{"@type": "Person", "name": d} for d in split_list(director)]
    if cast:
        movie["actor"] = [{"@type": "Person", "name": a} for a in cast]
    if country:
        movie["countryOfOrigin"] = [{"@type": "Country", "name": c} for c in split_list(country)]
    if cats:
        movie["genre"] = cats
    mins = minutes(duration)
    if mins:
        movie["duration"] = iso_duration(mins * 60)
    vobj = video_object(f, kind, url, config, state)
    if vobj:
        movie["video"] = {"@id": vobj["@id"]}
        ld_video = {k: v for k, v in vobj.items() if k != "_sn"}
    crumbs = [("Ana Sayfa", f"{SITE}/"), ("Film Arşivi", f"{SITE}/arsiv")]
    if cats and cats[0] in cat_slugs:
        crumbs.append((cats[0], f"{SITE}/kategori/{cat_slugs[cats[0]]}"))
    crumbs.append((title, url))
    ld = graph(movie, ld_video if vobj else None, breadcrumb(*crumbs))

    facts = []
    if original:
        facts.append(("Orijinal adı", esc(original)))
    if director:
        facts.append(("Yönetmen", f'<a href="arsiv?q={esc(js_uri(director))}">{esc(director)}</a>'))
    if year:
        facts.append(("Yapım yılı", esc(year)))
    if country:
        facts.append(("Ülke", esc(country)))
    if cats:
        facts.append(("Tür", ", ".join(
            f'<a href="kategori/{cat_slugs[c]}">{esc(c)}</a>' if c in cat_slugs else esc(c) for c in cats)))
    if duration:
        facts.append(("Süre", esc(duration)))
    if lang:
        facts.append(("Dil", esc(lang)))
    if subs:
        facts.append(("Altyazı", esc(", ".join(subs))))
    if cast:
        facts.append(("Oyuncular", esc(", ".join(cast))))
    facts_html = "\n".join(f"          <div><dt>{k}</dt><dd>{v}</dd></div>" for k, v in facts)

    meta_line = " · ".join(esc(x) for x in [year, director, cats[0] if cats else ""] if x)
    desc_html = "\n".join(f"        <p>{esc(p)}</p>" for p in re.split(r"\n\s*\n|\n", desc) if p.strip()) if desc else ""

    if poster:
        lazy = ' loading="lazy"' if playable else ""
        poster_html = f'<img class="film-page-poster" src="{esc(poster)}" alt="{esc(title)} film afişi" width="500" height="750"{lazy}>'
    else:
        poster_html = f'<div class="film-page-poster film-page-noposter" role="img" aria-label="{esc(title)}"><span>{esc(title)}</span></div>'

    watch = f"watch?video={js_uri(video)}&title={js_uri(title)}&id={js_uri(f['id'])}" if video else ""
    if playable:
        watch_html = f'<a class="button" href="{esc(watch)}" rel="nofollow">YORUMLAR</a>'
    elif kind == "link":
        watch_html = f'<a class="button button-red" href="{esc(watch)}" rel="nofollow">▶ ŞİMDİ İZLE</a>'
    else:
        watch_html = '<span class="button film-page-disabled">YAYIN HAZIR DEĞİL</span>'

    other_html = "\n".join(
        f'          <li><a href="film/{esc(s)}">{esc(o["title"])}</a>'
        + (f' <small>{esc(o.get("year"))}</small>' if clean(o.get("year")) else "") + "</li>"
        for o, s in others)

    css = ["styles.css", "pages.css", "film-sayfa.css"] + (["player.css", "video-kutusu.css"] if playable else [])
    player = player_html(f, kind) if playable else ""
    scripts = "".join(f'  <script src="{x}.js" defer></script>\n' for x in
                      ("embed", "player-sources", "player", "film-oynatici")) if playable else ""
    credit = ('\n    <p class="film-page-credit">Film bilgileri ve afiş: TMDB. Bu ürün TMDB API\'sini kullanır; TMDB tarafından onaylanmamış veya sertifikalandırılmamıştır.</p>'
              if "image.tmdb.org" in poster else "")
    source = commons_page(video)
    if source:
        credit += (f'\n    <p class="film-page-credit">Video kaynağı: <a href="{esc(source)}" target="_blank" rel="noopener">Wikimedia Commons</a>, '
                   'kamu malı (public domain) olarak işaretli.</p>')
    crumbs_html = " / ".join([f'<a href="{esc(u.replace(SITE + "/", "") or "/")}">{esc(n)}</a>' for n, u in crumbs[:-1]] + [f"<span>{esc(title)}</span>"])
    title_html = f"""<p class="eyebrow">{meta_line}</p>
        <h1>{esc(title)}</h1>"""
    top = f"""
    <header class="film-page-head">
        {title_html}
    </header>
{player}""" if playable else ""

    return f"""{head_tags(page_title, meta_desc, url, poster or f"{SITE}/media/logo.png", f"{title} film afişi" if poster else "The Last Frame logosu", "video.movie", name_year, css, ld)}

<body>

{header()}

  <main class="film-page">

    <nav class="film-page-crumbs" aria-label="Sayfa yolu">
      {crumbs_html}
    </nav>
{top}
    <article class="film-page-main">
      {poster_html}

      <div class="film-page-info">
        {'<h2 class="film-page-sub">Film bilgileri</h2>' if playable else title_html}

        <dl class="film-page-facts">
{facts_html}
        </dl>

{desc_html}

        <div class="film-page-actions">
          {watch_html}
          <a class="button" href="arsiv">FİLM ARŞİVİ</a>
        </div>
      </div>
    </article>

    <section class="film-page-more" aria-labelledby="more-title">
      <p class="eyebrow">ARŞİVDEN</p>
      <h2 id="more-title">Diğer filmler</h2>
      <ul>
{other_html}
      </ul>
    </section>{credit}

  </main>

{footer()}

{scripts}{ACCOUNT_SCRIPTS}
</body>
</html>
""", vobj


# ---------------------------------------------------------------- arşiv ve kategori listeleri
CAT_COLORS = {"Sanat Sineması": ("#8a5c45", "#211c1a"), "Bağımsız": ("#536456", "#17201b"),
              "Dünya Klasikleri": ("#666b7a", "#1c2028"), "Türk Sineması": ("#8b6c40", "#292016")}


def upper_title(f):
    """films.js'teki upperTitle() ile aynı kural."""
    title, original = f["title"], f.get("original_title") or ""
    turkish = re.search("[çğıöşüÇĞİÖŞÜ]", title) or (original and original.lower() != title.lower())
    return title.replace("i", "İ").upper() if turkish else title.upper()


def dark_shade(color):
    """films.js'teki darkShade() ile aynı: kategori renginden kartın koyu ikinci tonu."""
    parts = [int(color[i:i + 2], 16) for i in (1, 3, 5)]
    return "#" + "".join(f"{int(c * 0.28 + 0x14 * 0.72 + 0.5):02x}" for c in parts)


def commons_page(video):
    """Wikimedia Commons'taki dosyanın tanıtım sayfası (kaynak göstermek için)."""
    m = re.match(r"^https://upload\.wikimedia\.org/wikipedia/commons/(?:transcoded/)?[0-9a-f]/[0-9a-f]{2}/([^/]+)", str(video or ""))
    return f"https://commons.wikimedia.org/wiki/File:{m.group(1)}" if m else ""


def poster_img(src, title, eager):
    """app.js'teki posterAttrs() ile aynı: küçük ekranda küçük afiş, ekranda görünmeyen afişi sonra yükle."""
    srcset = ""
    if "image.tmdb.org/t/p/w500/" in src:
        small = src.replace("/w500/", "/w342/")
        srcset = f' srcset="{esc(small)} 342w, {esc(src)} 500w" sizes="(max-width: 580px) 46vw, (max-width: 900px) 30vw, 280px"'
    return (f'<img src="{esc(src)}"{srcset} alt="{esc(title)} film afişi" width="500" height="750"'
            + (' decoding="sync"' if eager else ' loading="lazy"') + ">")


def card(f, slug, i):
    cats = categories_of(f)
    c1, c2 = CAT_COLORS.get(cats[0] if cats else "", CAT_COLORS["Sanat Sineması"])
    poster = clean(f.get("poster"))
    return (f'        <article class="film-card"><div class="poster" style="--c1:{c1};--c2:{c2}">'
            + (poster_img(poster, f["title"], i < 4) if poster else "")
            + f'<span class="poster-year">{esc(clean(f.get("year")) or "—")}</span>'
            + f'<span class="poster-title">{esc(upper_title(f))}</span></div>'
            + f'<h3><a href="film/{slug}">{esc(f["title"])}</a></h3>'
            + f'<small>{esc(clean(f.get("director")) or "—")} · {esc(cats[0] if cats else "")}</small></article>')


def item_list(pairs):
    return {"@type": "ItemList", "numberOfItems": len(pairs),
            "itemListElement": [{"@type": "ListItem", "position": i, "url": f"{SITE}/film/{s}"} for i, (_, s) in enumerate(pairs, 1)]}


def category_page(name, slug, pairs, all_cats):
    url = f"{SITE}/kategori/{slug}"
    names = [f["title"] + (f" ({f['year']})" if clean(f.get("year")) else "") for f, _ in pairs]
    desc = short(f"{name} kategorisindeki {len(pairs)} film: " + ", ".join(names) + ". The Last Frame film arşivi.")
    ld = graph({"@type": "CollectionPage", "@id": url, "url": url, "name": f"{name} filmleri", "mainEntity": item_list(pairs)},
               breadcrumb(("Ana Sayfa", f"{SITE}/"), ("Film Arşivi", f"{SITE}/arsiv"), (name, url)))
    image = next((clean(f.get("poster")) for f, _ in pairs if clean(f.get("poster"))), f"{SITE}/media/logo.png")
    cards = "\n".join(card(f, s, i) for i, (f, s) in enumerate(pairs))
    others = "".join(f'<a class="filter{" active" if s == slug else ""}" href="kategori/{s}">{esc(n)}</a>' for n, s in all_cats.items())
    return f"""{head_tags(f"{name} Filmleri | The Last Frame Film Arşivi", desc, url, image, f"{name} filmleri", css=["styles.css", "pages.css", "film-sayfa.css"], extra=ld + ADSENSE)}

<body>

{header()}

  <main>
    <section class="section">
      <nav class="film-page-crumbs" aria-label="Sayfa yolu">
        <a href="/">Ana Sayfa</a> / <a href="arsiv">Film Arşivi</a> / <span>{esc(name)}</span>
      </nav>

      <div class="section-heading">
        <div>
          <p class="eyebrow">KATEGORİ</p>
          <h1 class="page-title">{esc(name)}</h1>
        </div>
        <span>{len(pairs)} film</span>
      </div>

      <nav class="filters" aria-label="Kategoriler"><a class="filter" href="arsiv">Tümü</a>{others}</nav>

      <div class="film-grid">
{cards}
      </div>
    </section>
  </main>

{footer()}

{ACCOUNT_SCRIPTS}
</body>
</html>
"""


def replace_block(text, name, body):
    start, end = f"<!-- otomatik:{name} -->", f"<!-- /otomatik:{name} -->"
    if start not in text or end not in text:
        sys.exit(f"arsiv.html içindeki {start} işareti bulunamadı; hiçbir dosya değiştirilmedi.")
    return text[: text.index(start) + len(start)] + body + text[text.index(end):]


def archive_page(pairs, cats):
    text = open(os.path.join(ROOT, "arsiv.html"), encoding="utf-8").read()
    ld = graph({"@type": "CollectionPage", "@id": f"{SITE}/arsiv", "url": f"{SITE}/arsiv", "name": "Film Arşivi", "mainEntity": item_list(pairs)},
               breadcrumb(("Ana Sayfa", f"{SITE}/"), ("Film Arşivi", f"{SITE}/arsiv")))
    text = replace_block(text, "veri", f"\n{ld}\n  ")
    text = replace_block(text, "sayi", f"{len(pairs)} kayıt gösteriliyor")
    text = replace_block(text, "filmler", "\n" + "\n".join(card(f, s, i) for i, (f, s) in enumerate(pairs)) + "\n      ")
    links = " · ".join(f'<a href="kategori/{s}">{esc(n)}</a>' for n, s in cats.items())
    return replace_block(text, "kategoriler", f"\n      <p class=\"category-links\">Kategori sayfaları: {links}</p>\n      ")


# ---------------------------------------------------------------- site haritaları ve yönlendirmeler
XML = '<?xml version="1.0" encoding="UTF-8"?>\n'


def lastmod_of(f):
    return iso_time(f.get("updated_at")) or iso_time(f.get("created_at"))


def sitemap(films, slugs, cats):
    newest = max((lastmod_of(f) for f in films), default="")
    tag = lambda d: f"<lastmod>{d}</lastmod>" if d else ""
    rows = [f"  <url><loc>{SITE}{p}</loc>{tag(newest) if p in ('/', '/arsiv') else ''}</url>" for p in STATIC_PAGES]
    for name, slug in cats.items():
        rows.append(f"  <url><loc>{SITE}/kategori/{slug}</loc>{tag(max(lastmod_of(f) for f in films if name in categories_of(f)))}</url>")
    for f in films:
        rows.append(f"  <url><loc>{SITE}/film/{slugs[str(f['id'])]}</loc>{tag(lastmod_of(f))}</url>")
    return XML + '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + "\n".join(rows) + "\n</urlset>\n"


def video_sitemap(videos):
    """VideoObject ile aynı veriden üretilir; ikisi birbirini her zaman tutar."""
    rows = []
    for url, v in videos:
        loc = f"<video:content_loc>{esc(v['contentUrl'])}</video:content_loc>" if "contentUrl" in v else f"<video:player_loc>{esc(v['embedUrl'])}</video:player_loc>"
        dur = f"\n      <video:duration>{v['_sn']}</video:duration>" if v["_sn"] and 1 <= v["_sn"] <= 28800 else ""
        rows.append(f"""  <url>
    <loc>{url}</loc>
    <video:video>
      <video:thumbnail_loc>{esc(v['thumbnailUrl'][0])}</video:thumbnail_loc>
      <video:title>{esc(v['name'])}</video:title>
      <video:description>{esc(short(v['description'], 2000))}</video:description>
      {loc}{dur}
      <video:publication_date>{v['uploadDate']}</video:publication_date>
    </video:video>
  </url>""")
    return (XML + '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">\n'
            + "\n".join(rows) + "\n</urlset>\n")


def redirects_file(redirects):
    """Elle eklenen satırlar korunur; yalnızca işaretler arası yenilenir."""
    path = os.path.join(ROOT, "_redirects")
    start, end = "# >>> otomatik (seo-olustur.py; elle düzenleme)", "# <<< otomatik"
    text = open(path, encoding="utf-8").read() if os.path.exists(path) else f"{start}\n{end}\n"
    body = "".join(f"/film/{a} /film/{b} 301\n" for a, b in redirects)
    return text[: text.index(start) + len(start)] + "\n" + body + text[text.index(end):]


def write_if_changed(path, text):
    old = open(path, encoding="utf-8").read() if os.path.exists(path) else None
    if old != text:
        with open(path, "w", encoding="utf-8") as fh:
            fh.write(text)
        return True
    return False


# ---------------------------------------------------------------- çalıştır
def main():
    try:
        films = fetch("films?select=*&order=created_at.asc")
    except Exception as e:
        sys.exit(f"Filmler alınamadı, hiçbir dosya değiştirilmedi: {e}")
    # Yalnızca adı olan ve herkese açık işaretli filmler (tabloya ileride "published" sütunu eklenirse ona uyulur)
    films = [f for f in films if clean(f.get("title")) and f.get("published", True) is not False]
    if not films:
        sys.exit("Veritabanından hiç film gelmedi; güvenlik için mevcut sayfalar silinmedi.")
    films = base_films() + films            # arşivdeki sırayla aynı
    for f in films:
        f["title"] = clean(f["title"])

    config, state = read_json(CONFIG_FILE, {}), read_json(STATE_FILE, {})
    slugs = assign_slugs(films)
    redirects = update_addresses(films, slugs, state)
    pairs = [(f, slugs[str(f["id"])]) for f in films]

    used = {c for f in films for c in categories_of(f)}
    order = [c for c in fetch_category_order() if c in used]
    cats = {c: slugify(c) for c in order + sorted(used - set(order))}

    # Önce bütün içerik bellekte üretilir; bir hata olursa hiçbir dosya yarım kalmaz
    out, videos, notes = {}, [], []
    for f, slug in pairs:
        others = [(o, s) for o, s in reversed(pairs) if o is not f][:12]
        text, vobj = film_page(f, slug, others, cats, config, state)
        out[f"film/{slug}.html"] = text
        if vobj:
            videos.append((f"{SITE}/film/{slug}", vobj))
        else:
            notes.append(f"{f['title']} ({playback(f, config)})")
    for name, slug in cats.items():
        out[f"kategori/{slug}.html"] = category_page(name, slug, [(f, s) for f, s in pairs if name in categories_of(f)], cats)
    out["arsiv.html"] = archive_page(pairs, cats)
    out["sitemap.xml"] = sitemap(films, slugs, cats)
    out["video-sitemap.xml"] = video_sitemap(videos)
    out["_redirects"] = redirects_file(redirects)
    out["araclar/seo-durum.json"] = json.dumps(state, ensure_ascii=False, indent=1, sort_keys=True) + "\n"

    changed = []
    for folder in (FILM_DIR, CAT_DIR):
        os.makedirs(folder, exist_ok=True)
    for name, text in out.items():
        if write_if_changed(os.path.join(ROOT, name), text):
            changed.append(name)
    # Artık üretilmeyen sayfaları kaldır (yalnızca bu betiğin ürettiği dosyalar)
    for folder in ("film", "kategori"):
        for name in os.listdir(os.path.join(ROOT, folder)):
            path = os.path.join(ROOT, folder, name)
            if name.endswith(".html") and f"{folder}/{name}" not in out:
                if MARKER in open(path, encoding="utf-8").read():
                    os.remove(path)
                    changed.append(f"{folder}/{name} (silindi)")

    print(f"{len(films)} film, {len(cats)} kategori, {len(videos)} video, {len(redirects)} yönlendirme.")
    if notes:
        print("Video verisi yazılmayan filmler: " + ", ".join(notes))
    print("Değişen dosyalar:\n  " + "\n  ".join(changed) if changed else "Değişiklik yok.")


if __name__ == "__main__":
    main()
