# Görüntü Kalitesi Seçenekleri — Kurulum ve Kullanım

Oynatıcıdaki **kalite düğmesi** (ör. `720p`) izleyicinin 1080p / 720p / 480p gibi kaliteler arasında
geçiş yapmasını sağlar. Film kaldığı yerden devam eder.

Bir MP4 dosyası tek bir kalitededir. Bu yüzden kalite seçeneği sunmak için **aynı filmin her kalite için
ayrı bir dosyası** yüklenir. Bunu sen bir kez hazırlarsın; site sadece doğru dosyayı oynatır.

---

## Adım 1 — Veritabanına kalite sütununu ekle (bir kez)

Supabase paneli → **SQL Editor** → **New query** → şunu yapıştır → **Run**:

```sql
alter table public.films
  add column if not exists qualities jsonb not null default '[]'::jsonb;

notify pgrst, 'reload schema';
```

"Success" yazmalı. Bu adımı yapmasan da site çalışır; sadece kalite sürümü eklemeye çalıştığında film ekleme aracı seni uyarır.

## Adım 2 — Filmin farklı kalitelerini hazırla (HandBrake ile, ücretsiz)

1. **handbrake.fr** adresinden HandBrake'i indir ve aç.
2. Filmi HandBrake'e sürükle.
3. Her kalite için bir kez dışa aktar:

| Kalite | HandBrake ön ayarı (Preset) | Dosya adı örneği |
|---|---|---|
| 1080p | General → **Fast 1080p30** | film-1080p.mp4 |
| 720p | General → **Fast 720p30** | film-720p.mp4 |
| 480p | General → **Fast 480p30** | film-480p.mp4 |

Her seferinde **Format: MP4** seçili olsun ve **Web Optimized** kutusunu işaretle.

İpucu: Genelde 1080p + 720p + 480p yeterli. Orijinal film 720p ise 1080p sürümü yapma; kalite artmaz, sadece dosya büyür.

## Adım 3 — Film ekleme aracında yükle

1. **Video dosyası** kısmına en yüksek kaliteli dosyayı seç (ör. film-1080p.mp4).
2. **"Yukarıdaki ana video dosyasının kalitesi"** listesinden onun kalitesini seç (ör. 1080p).
3. **+ KALİTE SÜRÜMÜ EKLE**'ye bas, 720p dosyasını seç. Kalite kendiliğinden önerilir; kontrol et.
4. Tekrar **+ KALİTE SÜRÜMÜ EKLE** → 480p dosyası.
5. Diğer bilgileri doldurup **FİLMİ YÜKLE VE EKLE**'ye bas. Her dosya ayrı ilerleme çubuğuyla R2'ye yüklenir.

Kalite sürümü eklemezsen film eskisi gibi tek kalitede oynar ve oynatıcıda kalite düğmesi görünmez.

## Oynatıcıda nasıl çalışıyor?

- **Otomatik** (varsayılan): Oynatıcının ekrandaki boyutuna ve ekranın keskinliğine (Retina gibi) göre net görünecek kaliteyi seçer. Tarayıcı internet hızını bildiriyorsa (Chrome, Android) yavaş bağlantıda daha düşük kalite seçer.
- Otomatik moddayken film **20 saniye içinde 3 kez takılırsa** bir alt kaliteye geçer ve ekranda "Bağlantı yavaş: 480p" yazar.
- Otomatik moddayken **tam ekrana geçince** ekran büyüdüğü için daha yüksek kaliteye çıkar.
- İzleyici menüden belirli bir kalite seçerse o kalite sabit kalır ve sonraki filmlerde de hatırlanır.
- Seçilen kalitenin dosyası açılamazsa oynatıcı otomatik olarak sıradaki kaliteyi dener.
- Kalite düğmesinin sağ üstündeki küçük altın nokta "Otomatik" modda olduğunu gösterir.

## Bilmen gerekenler

- Her kalite ayrı bir dosya olduğu için R2'de daha fazla yer kaplar. Kabaca: 1080p ≈ 2 GB, 720p ≈ 1 GB, 480p ≈ 0,5 GB (2 saatlik film). R2'de 10 GB'tan sonrası GB başına ayda yaklaşık 0,015 $.
- İzleyici trafiği R2'de ücretsiz olduğu için düşük kaliteler para tasarrufu sağlamaz, ama yavaş internetli izleyicilerin filmi takılmadan izlemesini sağlar.
- Kalite seçeneği sadece sitenin kendi oynatıcısında (MP4 filmler) çalışır. YouTube/Vimeo gömülü filmlerde kalite o sitenin oynatıcısından seçilir.
