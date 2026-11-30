# Google SEO — Kurulum ve Kullanım

## Ne yapıldı?
- **Her filme kalıcı bir sayfa:** `https://thelastframe.bid/film/bisiklet-hirsizlari` gibi.
  Sayfada başlık, açıklama, canonical adres, Open Graph (paylaşım kartı) ve Google için
  **Schema.org Movie** verisi bulunur. Bilgiler yalnızca veritabanındaki film kaydından alınır.
- **sitemap.xml:** ana sayfa, film arşivi, forum, bağımsız sinema, film fonu ve bütün film sayfaları.
- **robots.txt:** yönetim aracı ve iç dosyalar taranmaz; site haritasının adresi yazılı.
- **Otomatik güncelleme:** GitHub, `araclar/seo-olustur.py` betiğini **3 saatte bir** ve sen her dosya gönderdiğinde
  çalıştırır. Yeni film eklediysen film sayfasını ve site haritasını kendisi ekler, sildiysen kaldırır.
- Arşivdeki film adları artık film sayfasına giden gerçek bağlantılar (Google bunları izler).
  Karta tıklayınca eskisi gibi detay penceresi açılır.
- Giriş, profil, şifre ve izleme sayfaları "noindex" (Google'da çıkmaz). Şık bir **404 sayfası** eklendi.

---

## Adım 1 — Dosyaları GitHub'a gönder
Her zamanki gibi gönder. `.github` klasörü gizli bir klasördür; GitHub Desktop ya da VS Code onu da gönderir.
Gönderdikten sonra GitHub → deponun **Actions** sekmesinde "SEO - film sayfalari ve sitemap" adlı işin yeşil ✓ ile bittiğini gör.

⚠️ **Önemli:** Bu otomasyon yeni film eklediğinde depoya kendi kaydını yapar. Bundan sonra dosya göndermeden önce
**önce "Pull" (çek)** yap. GitHub Desktop'ta: **Fetch origin** → **Pull origin**. Yoksa gönderme "reddedildi" hatası verebilir.

Actions işi "Permission denied / 403" hatası verirse: GitHub → depo → **Settings → Actions → General →
Workflow permissions → Read and write permissions** → Save. Sonra Actions'tan işi yeniden çalıştır.

## Adım 2 — Kontrol et (yayından 1–2 dakika sonra)
- https://thelastframe.bid/robots.txt → en altta `Sitemap: https://thelastframe.bid/sitemap.xml` görünmeli.
  (Üstte Cloudflare'in eklediği uzun açıklama satırları da olabilir; bu normal.)
- https://thelastframe.bid/sitemap.xml → film adresleri listelenmeli.
- https://thelastframe.bid/film/bisiklet-hirsizlari → film sayfası açılmalı.
- Google'ın yapılandırılmış veri testi: https://search.google.com/test/rich-results → film sayfası adresini yapıştır.

## Adım 3 — Google Search Console
1. Sol menü **Site haritaları** → "Yeni site haritası ekle" kutusuna `sitemap.xml` yaz → **Gönder**.
   (Tam adres: `https://thelastframe.bid/sitemap.xml`)
2. İstersen üstteki arama kutusuna bir film sayfasının adresini yapıştır → **Dizine eklenmesini iste**.
Google'ın sayfaları taraması birkaç gün ile birkaç hafta sürebilir.

## Adım 4 — Cloudflare ayarları (senin yapman gerekenler)
- **HTTPS yönlendirmesi:** Şu an `http://thelastframe.bid` adresi HTTPS'e yönlenmiyor.
  Cloudflare → alan adın → **SSL/TLS → Edge Certificates → Always Use HTTPS** → Açık.
- **404 sayfası:** Var olmayan bir adreste şu an boş bir sayfa çıkıyor. `404.html` hazır; Cloudflare onu kendiliğinden
  kullanmazsa Workers & Pages → projen → ayarlardan "not found handling" seçeneğini **404-page** yapmak gerekir.
  Nasıl yapılacağından emin değilsen bana sor; sunucu ayarını izinsiz değiştirmedim.

## Yeni film eklediğinde
Hiçbir şey yapman gerekmez; en geç 3 saat içinde sayfası ve site haritası eklenir.
Hemen istersen: GitHub → **Actions** → "SEO - film sayfalari ve sitemap" → **Run workflow**.

Kendi bilgisayarında elle üretmek istersen (proje klasöründe):
```bash
python3 araclar/seo-olustur.py
```

## Film bilgilerini düzelt
Google'a giden bilgiler film kaydından gelir. Hatalı bilgiyi film ekleme aracında **FİLMLER → DÜZENLE** ile düzelt;
sayfa bir sonraki çalıştırmada güncellenir. Örneğin **Nosferatu** kaydında yıl 2024, yönetmen Robert Eggers yazıyor;
videon 1922 yapımı F. W. Murnau filmiyse bunları düzelt.
