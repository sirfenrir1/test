# Yapay Zekâ ile Altyazı Çevirisi — Kurulum Rehberi

Film ekleme aracında bir altyazı yüklerken **"Yapay zekâ ile Türkçe çevirisini de oluştur"** kutusunu işaretlersen,
altyazı Claude (Anthropic'in yapay zekâsı) tarafından Türkçeye çevrilir ve filme ayrı bir **"Türkçe"** altyazı olarak eklenir.

## Nasıl çalışıyor?

```
Film ekleme aracı ──(altyazının yalnızca metin satırları, 100'erli parçalar)──▶ Supabase "translate-subtitles"
                                                                                 │ yönetici misin? kontrol eder
                                                                                 ▼
                                                                          Claude (Anthropic API)
        ◀──────────────── aynı sırada, aynı sayıda Türkçe satır ─────────────────┘
        │
        └── zaman kodlarıyla birleştirip R2'ye yükler (altyazi-tr.vtt) ──▶ oynatıcıda "Türkçe" seçeneği
```

- **Zaman kodları yapay zekâya hiç gönderilmez**, tarayıcıda kalır. Bu yüzden altyazı senkronu bozulmaz.
- Çeviri **film başına bir kez** yapılır; izleyici sayısı arttıkça maliyet artmaz.
- API anahtarı sadece Supabase'in içinde durur, tarayıcıya hiç gönderilmez.
- Sadece yönetici hesabı çeviri yapabilir.

---

## Adım 1 — Anthropic API anahtarı al

1. **https://console.anthropic.com** adresine git ve hesap aç.
2. **Billing (Faturalandırma)** bölümünden ödeme yöntemi ekle ve az bir bakiye yükle (ör. 5 $). Bunu sen yapmalısın, ben yapamam.
3. Sol menüden **API Keys → Create Key**'e tıkla. Ad olarak `lastframe-ceviri` yaz.
4. Çıkan anahtarı (`sk-ant-...` ile başlar) **hemen kopyala**; bir daha gösterilmez.

⚠️ Bu anahtarı koda, GitHub'a veya `supabase-config.js`'e koyma. Sadece bir sonraki adımda Supabase'e gireceksin.

**İstersen:** Console'da **Limits** bölümünden aylık harcama sınırı (ör. 10 $) koyabilirsin. Böylece sürpriz fatura çıkmaz.

## Adım 2 — Anahtarı Supabase'e gir

Supabase paneli → projen → **Edge Functions** → **Secrets** → yeni kayıt:

| Name | Value |
|---|---|
| `ANTHROPIC_API_KEY` | Adım 1'deki `sk-ant-...` anahtarı |

## Adım 3 — Çeviri fonksiyonunu Supabase'e yükle

R2 için yaptığın işlemin aynısı:

1. **Edge Functions** → **Functions** → **Deploy a new function** → **Via Editor**.
2. Fonksiyon adı: **`translate-subtitles`** (tam olarak bu).
3. Editördeki örnek kodu sil. Projedeki `supabase/functions/translate-subtitles/index.ts` dosyasının içeriğini yapıştır.
4. **Deploy function**'a bas.
5. Fonksiyonun **Details** sekmesinde **Verify JWT** anahtarını **kapat** ve **Save** de.

## Adım 4 — Test et

1. Film ekleme aracını aç (sayfayı **Option + Cmd + R** ile yenile).
2. Kısa bir video ve **İngilizce** bir `.srt` ya da `.vtt` altyazı seç.
3. Dil kodu: `en`, görünen ad: `English`.
4. **"Yapay zekâ ile Türkçe çevirisini de oluştur"** kutusunu işaretle.
5. **FİLMİ YÜKLE VE EKLE**'ye bas. Kayıtta şunları göreceksin:
   - "Altyazı yükleniyor (English)"
   - "Yapay zekâ Türkçeye çeviriyor…" (ilerleme çubuğu dolar)
   - "Türkçe altyazı yükleniyor"
6. Filmi sitede aç ve oynatıcıdaki **CC** düğmesine bas. **English** ve **Türkçe** seçenekleri çıkmalı.

---

## Maliyet ve süre

- Varsayılan model **Claude Opus 5.5** (en kaliteli çeviri). 2 saatlik bir filmin altyazısı (yaklaşık 1500 satır) için tahmini maliyet **1–2 $** civarında, süre birkaç dakika.
- Daha ucuza çevirmek istersen Supabase → Edge Functions → Secrets'a `TRANSLATE_MODEL` = `claude-sonnet-5-5` ekle. Maliyet yaklaşık yarıya iner, kalite genelde yine çok iyidir.
- Yapay zekâ bir bölümü çevirmeyi reddederse sistem otomatik olarak uygun bir modelle tekrar dener (Anthropic'in "fallback" özelliği açık).
- Gerçek harcamanı console.anthropic.com → **Usage** sayfasından görebilirsin.

## Sık karşılaşılan hatalar

| Hata | Çözüm |
|---|---|
| `Çeviri başarısız: Failed to send a request` | Fonksiyon deploy edilmemiş ya da adı `translate-subtitles` değil (Adım 3). |
| `ANTHROPIC_API_KEY ayarlanmamış` | Adım 2'deki secret eksik ya da adı yanlış. |
| `Anthropic API anahtarı geçersiz` | Anahtar yanlış kopyalanmış. Yeni anahtar oluşturup secret'ı güncelle. |
| `Yapay zekâ servisi hatası (400) … credit balance` | Anthropic hesabında bakiye yok (Adım 1.2). |
| `Çok fazla istek` | Biraz bekleyip tekrar dene. |
| `Bu işlem için yönetici olmalısın` | Yönetici hesabıyla giriş yapmamışsın. |

## Bilmen gerekenler

- Altyazılar sadece **sitenin kendi oynatıcısında** (MP4 filmler) görünür. YouTube/Vimeo gömülü filmlerde altyazı o sitenin oynatıcısından ayarlanır.
- Çeviri yapay zekâ ürünüdür; önemli filmlerde Türkçe altyazıya bir göz atman iyi olur.
- Altyazı dosyasının kendisinin de telif durumuna dikkat et: başkasının yaptığı bir çeviriyi kullanmak için izin gerekir. Telifsiz filmin orijinal dildeki altyazısını kendin çevirtmek en güvenli yol.
