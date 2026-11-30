#!/usr/bin/env python3
"""
The Last Frame — film sayfaları ve site haritası üretici

Supabase'deki "films" tablosunu okur ve şunları yazar:
  • film/<ad>.html  → her film için Google'ın okuyabileceği kalıcı sayfa
                      (adresi: https://thelastframe.bid/film/<ad>)
  • sitemap.xml     → herkese açık sayfalar + bütün film sayfaları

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
import urllib.parse
import urllib.request

SITE = "https://thelastframe.bid"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FILM_DIR = os.path.join(ROOT, "film")
MARKER = "<!-- seo-olustur.py tarafından otomatik üretildi; elle düzenleme (bir sonraki çalıştırmada silinir) -->"

# Site haritasındaki herkese açık sayfalar (uzantısız adresler; Cloudflare .html'i bunlara yönlendirir)
STATIC_PAGES = [
    ("/", "1.0"),
    ("/arsiv", "0.9"),
    ("/forum", "0.7"),
    ("/bagimsiz", "0.6"),
    ("/fon", "0.5"),
]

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


def fetch_films():
    url, key = supabase_settings()
    req = urllib.request.Request(
        f"{url}/rest/v1/films?select=*&order=created_at.asc",
        headers={"apikey": key, "Accept": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.loads(r.read().decode("utf-8"))


# ---------------------------------------------------------------- yardımcılar
def slugify(s):
    """Film ekleme aracındaki slugify ile birebir aynı (Türkçe harfler sadeleşir)."""
    s = str(s).replace("I", "ı").replace("İ", "i").lower()
    s = s.translate(str.maketrans("çğıöşü", "cgiosu"))
    s = re.sub(r"[^a-z0-9]+", "-", s).strip("-")[:40]
    return s or "film"


def assign_slugs(films):
    """Kayıt numarasındaki rastgele eki atar: "bisiklet-hirsizlari-nmnr" → "bisiklet-hirsizlari".
    Aynı adlı ikinci bir film olursa (ya da kayıt numarası farklı biçimdeyse) tam kayıt numarası kullanılır.
    films.js'teki filmSlug() ile aynı kuralı izler."""
    used, out = set(), {}
    for f in films:
        fid = str(f["id"])
        base = slugify(f.get("title") or "")
        m = re.match(r"^(.+)-[a-z0-9]{4}$", fid)
        slug = base if (m and m.group(1) == base and base not in used) else fid
        if not re.match(r"^[a-z0-9-]{1,80}$", slug):
            slug = slugify(fid)
        used.add(slug)
        out[fid] = slug
    return out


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


# ---------------------------------------------------------------- şablon
def header():
    return """  <header class="site-header">
    <a href="index.html" class="brand">
      <img class="brand-logo" src="media/logo-256.webp" alt="The Last Frame logosu" width="48" height="48">
      <span>THE LAST FRAME</span>
    </a>
    <nav>
      <a href="index.html">Ana Sayfa</a>
      <a href="arsiv.html" class="nav-active">Film Arşivi</a>
      <a href="forum.html">Forum</a>
      <a href="bagimsiz.html">Bağımsız Sinema</a>
      <a href="fon.html">Film Fonu</a>
    </nav>
    <input type="search" id="search" class="search" placeholder="Film veya yönetmen ara..." aria-label="Film veya yönetmen ara">
  </header>"""


def footer():
    return """  <footer class="site-footer">
    <div class="footer-brand">THE LAST FRAME</div>
    <p>Bağımsız dijital sinema platformu.</p>
    <p>© <span id="year"></span> The Last Frame. Tüm hakları saklıdır.</p>
  </footer>"""


def film_page(f, slug, others):
    title = clean(f.get("title")) or "Film"
    year = clean(f.get("year"))
    director = clean(f.get("director"))
    country = clean(f.get("country"))
    duration = clean(f.get("duration"))
    lang = language_text(f.get("language"))
    desc = clean(f.get("description"))
    poster = clean(f.get("poster"))
    video = clean(f.get("video"))
    cats = categories_of(f)
    subs = [s.get("label") or s.get("lang") for s in (f.get("subtitles") or []) if isinstance(s, dict)]
    subs = [s for s in subs if s]
    url = f"{SITE}/film/{slug}"

    # <title> ve açıklama: yalnızca var olan bilgilerden
    page_title = title + (f" ({year})" if year else "") + (f" — {director}" if director else "") + " | The Last Frame"
    if desc:
        meta_desc = short(desc)
    else:
        parts = [title + (f" ({year})" if year else "")]
        if director:
            parts.append(f"{director} yönetmenliğinde")
        if country:
            parts.append(f"{country} yapımı")
        meta_desc = " ".join(parts) + " film. The Last Frame film arşivinde."

    # Schema.org Movie (Google'ın desteklediği alanlar; olmayan alan eklenmez)
    movie = {"@context": "https://schema.org", "@type": "Movie", "name": title, "url": url}
    if poster:
        movie["image"] = poster
    if desc:
        movie["description"] = short(desc, 500)
    if year and re.match(r"^\d{4}$", str(year)):
        movie["dateCreated"] = str(year)
    if director:
        movie["director"] = [{"@type": "Person", "name": d} for d in split_list(director)]
    if country:
        movie["countryOfOrigin"] = [{"@type": "Country", "name": c} for c in split_list(country)]
    if cats:
        movie["genre"] = cats
    mins = minutes(duration)
    if mins:
        movie["duration"] = f"PT{mins}M"
    breadcrumb = {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        "itemListElement": [
            {"@type": "ListItem", "position": 1, "name": "Ana Sayfa", "item": f"{SITE}/"},
            {"@type": "ListItem", "position": 2, "name": "Film Arşivi", "item": f"{SITE}/arsiv"},
            {"@type": "ListItem", "position": 3, "name": title, "item": url},
        ],
    }

    # Bilgi listesi
    facts = []
    if director:
        facts.append(("Yönetmen", f'<a href="arsiv.html?q={esc(js_uri(director))}">{esc(director)}</a>'))
    if year:
        facts.append(("Yapım yılı", esc(year)))
    if country:
        facts.append(("Ülke", esc(country)))
    if cats:
        facts.append(("Tür", ", ".join(f'<a href="arsiv.html?filter={esc(js_uri(c))}">{esc(c)}</a>' for c in cats)))
    if duration:
        facts.append(("Süre", esc(duration)))
    if lang:
        facts.append(("Dil", esc(lang)))
    if subs:
        facts.append(("Altyazı", esc(", ".join(subs))))
    facts_html = "\n".join(f"          <div><dt>{k}</dt><dd>{v}</dd></div>" for k, v in facts)

    meta_line = " · ".join(esc(x) for x in [year, director, cats[0] if cats else ""] if x)
    desc_html = "\n".join(f"        <p>{esc(p)}</p>" for p in re.split(r"\n\s*\n|\n", desc) if p.strip()) if desc else ""

    if poster:
        poster_html = f'<img class="film-page-poster" src="{esc(poster)}" alt="{esc(title)} film afişi" width="500" height="750">'
    else:
        poster_html = f'<div class="film-page-poster film-page-noposter" role="img" aria-label="{esc(title)}"><span>{esc(title)}</span></div>'

    if video:
        watch = f"watch.html?video={js_uri(video)}&title={js_uri(title)}&id={js_uri(f['id'])}"
        watch_html = f'<a class="button button-red" href="{esc(watch)}">▶ ŞİMDİ İZLE</a>'
    else:
        watch_html = '<span class="button film-page-disabled">YAYIN HAZIR DEĞİL</span>'

    other_html = "\n".join(
        f'          <li><a href="film/{esc(s)}">{esc(o.get("title") or "")}</a>'
        + (f' <small>{esc(o.get("year"))}</small>' if clean(o.get("year")) else "")
        + "</li>"
        for o, s in others
    )

    og_image = (
        f'  <meta property="og:image" content="{esc(poster)}">\n  <meta property="og:image:alt" content="{esc(title)} film afişi">'
        if poster
        else f'  <meta property="og:image" content="{SITE}/media/logo.png">'
    )

    return f"""<!DOCTYPE html>
<html lang="tr">
<head>
  {MARKER}
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <base href="/">
  <title>{esc(page_title)}</title>
  <meta name="description" content="{esc(meta_desc)}">
  <link rel="canonical" href="{url}">
  <meta property="og:type" content="video.movie">
  <meta property="og:site_name" content="The Last Frame">
  <meta property="og:locale" content="tr_TR">
  <meta property="og:title" content="{esc(title + (f' ({year})' if year else ''))}">
  <meta property="og:description" content="{esc(meta_desc)}">
  <meta property="og:url" content="{url}">
{og_image}
  <meta name="twitter:card" content="summary_large_image">
  <link rel="stylesheet" href="styles.css">
  <link rel="stylesheet" href="pages.css">
  <link rel="stylesheet" href="film-sayfa.css">
  <link rel="icon" type="image/png" href="media/favicon.png">
  <link rel="apple-touch-icon" href="media/apple-touch-icon.png">
  <script type="application/ld+json">
{json_ld(movie)}
  </script>
  <script type="application/ld+json">
{json_ld(breadcrumb)}
  </script>
</head>

<body>

{header()}

  <main class="film-page">

    <nav class="film-page-crumbs" aria-label="Sayfa yolu">
      <a href="index.html">Ana Sayfa</a> / <a href="arsiv.html">Film Arşivi</a> / <span>{esc(title)}</span>
    </nav>

    <article class="film-page-main">
      {poster_html}

      <div class="film-page-info">
        <p class="eyebrow">{meta_line}</p>
        <h1>{esc(title)}</h1>

        <dl class="film-page-facts">
{facts_html}
        </dl>

{desc_html}

        <div class="film-page-actions">
          {watch_html}
          <a class="button" href="arsiv.html">FİLM ARŞİVİ</a>
        </div>
      </div>
    </article>

    <section class="film-page-more" aria-labelledby="more-title">
      <p class="eyebrow">ARŞİVDEN</p>
      <h2 id="more-title">Diğer filmler</h2>
      <ul>
{other_html}
      </ul>
    </section>

  </main>

{footer()}

  <script src="nav.js" defer></script>
  <script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2" defer></script>
  <script src="supabase-config.js" defer></script>
  <script src="auth.js" defer></script>
</body>
</html>
"""


def sitemap(films, slugs):
    rows = [f"  <url><loc>{SITE}{p}</loc><priority>{pr}</priority></url>" for p, pr in STATIC_PAGES]
    for f in films:
        lastmod = str(f.get("updated_at") or f.get("created_at") or "")[:10]
        lm = f"<lastmod>{lastmod}</lastmod>" if re.match(r"^\d{4}-\d{2}-\d{2}$", lastmod) else ""
        rows.append(f"  <url><loc>{SITE}/film/{esc(slugs[str(f['id'])])}</loc>{lm}<priority>0.8</priority></url>")
    return (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + "\n".join(rows)
        + "\n</urlset>\n"
    )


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
        films = fetch_films()
    except Exception as e:
        sys.exit(f"Filmler alınamadı, hiçbir dosya değiştirilmedi: {e}")
    # Yalnızca adı olan ve herkese açık işaretli filmler (tabloya ileride "published" sütunu eklenirse ona uyulur)
    films = [f for f in films if clean(f.get("title")) and f.get("published", True) is not False]
    if not films:
        sys.exit("Veritabanından hiç film gelmedi; güvenlik için mevcut sayfalar silinmedi.")

    slugs = assign_slugs(films)
    os.makedirs(FILM_DIR, exist_ok=True)

    changed, keep = [], set()
    for f in films:
        slug = slugs[str(f["id"])]
        others = [(o, slugs[str(o["id"])]) for o in reversed(films) if o is not f][:12]
        name = f"{slug}.html"
        keep.add(name)
        if write_if_changed(os.path.join(FILM_DIR, name), film_page(f, slug, others)):
            changed.append(f"film/{name}")

    # Veritabanından silinen filmlerin sayfalarını kaldır (yalnızca bu betiğin ürettiği dosyalar)
    for name in os.listdir(FILM_DIR):
        path = os.path.join(FILM_DIR, name)
        if name.endswith(".html") and name not in keep:
            if MARKER in open(path, encoding="utf-8").read():
                os.remove(path)
                changed.append(f"film/{name} (silindi)")

    if write_if_changed(os.path.join(ROOT, "sitemap.xml"), sitemap(films, slugs)):
        changed.append("sitemap.xml")

    print(f"{len(films)} film işlendi.")
    print("Değişen dosyalar:\n  " + "\n  ".join(changed) if changed else "Değişiklik yok.")


if __name__ == "__main__":
    main()
