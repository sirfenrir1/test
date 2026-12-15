# The Last Frame oynatıcısı

Film eklerken yalnızca video bağlantısını yazman yeterli. Oynatıcı kaynağı kendisi tanır.

| Bağlantı | Nasıl oynar |
|---|---|
| `youtube.com/watch?v=…`, `youtu.be/…`, `/embed/…`, `/shorts/…` | YouTube penceresi + altında The Last Frame kontrolleri |
| `….mp4` (R2 ya da kendi sunucun) | Tamamen The Last Frame oynatıcısı |
| `….m3u8` (HLS) | Tamamen The Last Frame oynatıcısı, kalite internet hızına göre değişir |
| Vimeo, Dailymotion, archive.org sayfası | O sitenin kendi oynatıcısı |

## Klavye kısayolları

| Tuş | İş |
|---|---|
| Boşluk / K | Oynat, duraklat |
| ← → | 10 saniye geri, ileri |
| ↑ ↓ | Ses |
| M | Sesi kapat, aç |
| F | Tam ekran |
| C | Altyazı |
| < > | Hız |
| 0–9 | Filmin %0–%90'ına git |

## Dosyalar

- `player-sources.js`: kaynağı tanır; YouTube ve HLS bağlantısı burada.
- `player.js`: ortak kontrol paneli.
- `player.css`: görünüm. Kırmızının tonu en üstteki `--tlf-red` satırında.
- `embed.js`: bağlantıdan video kimliğini çıkarır.
- `watch.html`: hepsini izleme sayfasına bağlar.

## YouTube'da değiştirilemeyenler

- YouTube logosu, video başlığı, reklamlar ve duraklatınca çıkan öneriler kaldırılamaz.
- Oynatıcının üstüne logo, düğme ya da yazı konamaz. Bu yüzden kontroller videonun altındadır.
- Görüntü kalitesini YouTube seçer.
- Altyazıda yalnızca dil istenebilir; videoda o dil yoksa altyazı çıkmaz.
- Sitenin film öncesi reklamı YouTube filmlerinde çalışmaz.
- Video sahibi başka sitelerde oynatmayı kapattıysa film oynamaz, hata ekranı çıkar.

YouTube izinin hiç görünmemesi gereken filmleri, yayın hakkın varsa, MP4 olarak R2'ye yükle (`R2-KURULUM.md`).

## HLS kullanacaksan

`.m3u8` dosyası ile bütün parçaları aynı klasör düzeniyle R2'ye yüklenmeli. R2'deki CORS ayarı
`https://thelastframe.bid` adresine `GET` ve `HEAD` izni vermeli; yoksa Safari dışındaki tarayıcılarda açılmaz.
