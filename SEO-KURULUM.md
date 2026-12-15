# Google SEO — Kurulum ve Kullanım

Sıra önemli: önce **A** (yayın), sonra **B** (Cloudflare), sonra **C** (Search Console).

## Sistem nasıl çalışıyor?
GitHub, `araclar/seo-olustur.py` betiğini 3 saatte bir ve her dosya gönderiminde çalıştırır. Betik veritabanındaki filmleri okur ve şunları yeniler:

| Dosya | İçerik |
|---|---|
| `film/<ad>-<yıl>.html` | Her filmin oynatıcılı sayfası, ör. `/film/metropolis-1927` |
| `kategori/<ad>.html` | Filmi olan kategoriler |
| `arsiv.html` | Film kartları (yalnızca "otomatik" işaretlerinin arası) |
| `sitemap.xml` | Dizine uygun bütün sayfalar |
| `video-sitemap.xml` | İzlenebilen filmlerin video bilgisi |
| `_redirects` | Adresi değişen filmler için 301 yönlendirme |

Yeni film ekleyince bir şey yapman gerekmez; en geç 3 saatte sayfası oluşur. Hemen istersen: GitHub → **Actions** → "SEO - film sayfalari ve sitemap" → **Run workflow**.
Otomasyon depoya kendi kaydını yaptığı için, dosya göndermeden önce her zaman **Pull** yap.

**Hangi film "İzle" diye gösterilir?**
- YouTube filmi: oynatıcı ve video bilgisi eklenir.
- Kendi yüklediğin MP4: yalnızca film ekleme aracında **"Bu filmi yayımlama hakkım var"** işaretliyse.
- Kaydı videosuyla uyuşmayan film: eklenmez. Liste `araclar/seo-ayar.json` içindedir; filmin yılını ya da videosunu düzeltince engel kendiliğinden kalkar.

---

## A — Yayından sonra

1. **Supabase:** SQL Editor → New query → `supabase-seo.sql` dosyasının tamamını yapıştır → **Run**. Orijinal ad, oyuncular, yayın hakkı ve güncelleme tarihi alanlarını ekler.
2. **Filmleri tamamla:** Film ekleme aracı → FİLMLER → DÜZENLE → "ORİJİNAL ADI VE OYUNCULARI TMDB'DEN GETİR" → kontrol et → KAYDET.
3. **Yanlış kayıtları düzelt:**
   - **Nosferatu:** Kayıt 2024 (Robert Eggers), video 1922 filmi. Yılı, yönetmeni, süreyi, ülkeyi, açıklamayı ve afişi 1922 filmine göre değiştir.
   - **Sekiz Buçuk:** Video film değil, film hakkında bir podcast. Videoyu değiştir ya da filmi kaldır.

## B — Cloudflare

Panel: https://dash.cloudflare.com → **thelastframe.bid**. Menü adları zamanla değişebilir; bulamazsan paneldeki arama kutusuna yaz.

1. **HTTPS zorunlu:** SSL/TLS → Edge Certificates → **Always Use HTTPS** → açık.
2. **www adresi** (şu an açılmıyor):
   - DNS → Records → Add record → Type `AAAA`, Name `www`, IPv6 address `100::`, Proxy **açık** → Save.
   - Rules → Redirect Rules → Create rule → "Redirect from WWW to root" şablonu → 301 → Deploy.
3. **Googlebot engeli var mı?** Güvenlik ayarlarını yalnızca sen görebilirsin:
   - Security → **Bots:** Bot Fight Mode açıksa ve Search Console tarama hatası gösterirse kapat.
   - Security → **WAF → Custom rules:** Ülke, bot ya da "challenge" içeren bir kural varsa başına `not cf.client.bot and` koşulunu ekle.
   - **Under Attack Mode** kapalı olmalı.
   - "AI crawlers" engeli Google aramasını etkilemez.

## C — Google Search Console

### 1. Alan adı mülkü ve DNS doğrulaması
1. https://search.google.com/search-console → sol üst mülk listesi → **Mülk ekle**.
2. Soldaki **Alan** kutusuna `thelastframe.bid` yaz (https ve www olmadan) → Devam.
3. `google-site-verification=...` ile başlayan metni kopyala. Pencereyi kapatma.
4. Cloudflare → DNS → Records → **Add record** → Type `TXT`, Name `@`, Content: kopyaladığın metin, TTL Auto → Save.
5. Birkaç dakika bekle → Search Console'da **Doğrula**. Olmazsa 1 saat sonra tekrar dene. Bu TXT kaydını silme.

`google7052b7f3eac66ee9.html` dosyası sitede duruyor; "URL öneki" mülkünü onunla doğrulayabilirsin. Alan mülkü www ve http'yi de kapsadığı için daha iyidir.

### 2. Site haritaları
Sol menü → **Site haritaları** → sırayla ekle ve **Gönder**:
- `https://thelastframe.bid/sitemap.xml`
- `https://thelastframe.bid/video-sitemap.xml`

Durum "Başarılı" olmalı. "Getirilemedi" yazarsa ertesi gün tekrar bak.

### 3. URL denetimi ve dizine ekleme
1. Üstteki kutuya `https://thelastframe.bid/film/metropolis-1927` yaz → Enter.
2. **Yayındaki URL'yi test et** → "Test edilen sayfayı görüntüle" → ekran görüntüsünde oynatıcı görünmeli. Bu, Googlebot'un Cloudflare'den geçebildiğinin de kanıtıdır.
3. **Dizine eklenmesini iste.** Günlük sınır var; sırayla: ana sayfa, `/arsiv`, kategori sayfaları, filmler.

Yapılandırılmış veri testi: https://search.google.com/test/rich-results (Movie ve Video) ve https://validator.schema.org (tamamı).

### 4. Raporlar
- **Sayfalar:** "Taranan - şu anda dizine eklenmemiş" yeni sitelerde normaldir. `watch`, `giris`, `profil` için "noindex" bilerek konmuştur. Eski film adreslerinde "Yönlendirmeli sayfa" da normaldir.
- **Videolar:** "Video izleme sayfasında değil" ya da "küçük resim" uyarısı görürsen film adıyla bana yaz. Kendi dosyası Google'a kapalı ya da YouTube videosu olan filmde Google bazen YouTube'un kendi sayfasını tercih eder.
- **Performans:** Haftada bir bak. Gösterimi çok, tıklaması az sayfanın açıklamasını iyileştir.
- **Core Web Vitals:** Yeterli ziyaretçi olunca dolar. O zamana kadar https://pagespeed.web.dev ile ölç.

Dizine eklenme birkaç gün ile birkaç hafta sürebilir; hiçbir ayar ilk sırayı garanti etmez.

---

## Bilmen gerekenler
- **Dergi** bölümü sitede yok; bu yüzden dergi sayfası ve `Article` verisi üretilmedi. Dergi eklenince yazılara eklenmeli.
- **Forum konuları** ayrı sayfa değil, tek sayfa içinde açılıyor. Site haritasında yalnızca `/forum` var.
- **Elephants Dream** videosu Supabase'de. Supabase bu dosyayı arama motorlarına kapatıyor (`x-robots-tag: none`). Google Video'da çıkması için dosyayı R2'ye taşı.
- **R2'deki `r2.dev` adresi** test içindir ve hızı sınırlıdır. R2 → bucket → Settings → Custom Domains ile `video.thelastframe.bid` gibi bir adres bağla.
- **GitHub Pages** sitenin ikinci bir kopyasını yayınlıyor (`sirfenrir1.github.io/test`). GitHub → depo → Settings → Pages → Source: kapat.
- **Video süresi:** YouTube süreleri `araclar/seo-ayar.json` içine ölçülerek yazıldı. Yeni filmde süre yazılmaz; bu zorunlu değildir.
- **wrangler.jsonc** Cloudflare'in 404 sayfasını göstermesini, `.assetsignore` ise SQL ve kılavuz dosyalarının internete çıkmamasını sağlar.
