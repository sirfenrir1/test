# Forum — Özel Üyelik, Forum Rozeti ve Bölümler

## Ne değişti?
- **Forumu herkes okur**, ama **konu açmak ve yanıt yazmak yalnızca özel üyelere** açıktır.
  Özel üye = "Forumda yazma yetkisi verir" işaretli bir rozeti (üyeliği) olan kişi. Sen (yönetici) her zaman yazarsın.
- **Forum rozeti:** Bir rozeti "Sadece forumda görünsün" yaparsan o rozet yalnızca forumda görünür;
  profilde ve film yorumlarında görünmez.
- **Bölümler:** Forum artık bölümlere ayrılı: **Tanışma**, **Sohbet**, Genel, Film Önerileri, Yönetmenler,
  Bağımsız Sinema, Türk Sineması. İstediğin kadar bölüm ekleyebilirsin.
- **Rozete özel bölüm:** Bir bölümü tek bir rozete ayırabilirsin (ör. "Altın Salon" → sadece ♛ Altın Üye yazar).
- Yönetici olarak konu içinde **SABİTLE**, **KİLİTLE** ve herkesin yanıtını **SİL** düğmelerini görürsün.

---

## Adım 1 — Veritabanı (bir kez)
1. Supabase → **SQL Editor** → **New query**.
2. Projedeki **`supabase-forum.sql`** dosyasının **tamamını** yapıştır → **Run**.
3. "Success" yazmalı. Hata çıkarsa mesajı bana gönder.

⚠️ Bu adımdan sonra, forum yetkisi olan bir rozet verene kadar **senden başka kimse forumda yazamaz**.
Mevcut rozetlerinden birine yetki vermek istersen Adım 3'e bak.

## Adım 2 — Dosyaları siteye yükle
Değişen dosyalar: `forum.html`, `forum.js`, `forum.css`, `auth.js`, `hediye.html`. GitHub'a gönder, sonra sayfayı **Option + Cmd + R** ile yenile.
(`_yonetim-araci` klasörü yine sadece bilgisayarında kalır.)

## Adım 3 — Forum rozetini oluştur (Film ekleme aracı → ÜYELİKLER)
1. Ad: ör. **Forum Üyesi**, simge ve renk seç, süreyi seç (ör. Süresiz).
2. **"Forumda yazma yetkisi verir"** kutusunu işaretle.
3. Rozet sadece forumda görünsün istiyorsan **"Rozet sadece forumda görünsün"** kutusunu da işaretle.
4. **TÜR OLUŞTUR** → aşağıdan bu tür için **hediye kodu** oluştur ve kişiye gönder.

Daha önce oluşturduğun türlerin yanında da bu iki kutu vardır; işaretleyince hemen kaydedilir.
Ör. "Altın Üye"nin yanındaki **Forumda yazar** kutusunu işaretlersen Altın Üyeler de foruma yazabilir.

## Adım 4 — Bölümleri düzenle (Film ekleme aracı → FORUM)
- **Ekle:** simge, ad ve kısa açıklama yaz → **EKLE**.
- **Adını değiştir:** kutudaki adı değiştir → **KAYDET** (o bölümdeki konular da taşınır).
- **Açıklama / simge:** değiştirince kendiliğinden kaydedilir.
- **Kim yazabilir:** "Forum yetkisi olan herkes" ya da "Sadece ♛ Altın Üye" gibi tek bir rozet.
  (Listede yalnızca forum yetkisi olan rozetler çıkar.)
- **Sıra:** ↑ ↓ düğmeleri.
- **Sil:** konular silinmez; hangi bölüme taşınacağını sorar.

---

## Test et
1. **Çıkış yapmış olarak** forum sayfasını aç: bölümler ve konular görünmeli, sağda "Yazmak özel üyelere açıktır" yazmalı.
2. **Rozeti olmayan bir üye hesabıyla** gir: düğme **"✦ ÖZEL ÜYELERE AÇIK"** olmalı; bir konuyu açınca yanıt kutusu yerine "Hediye kodun varsa kullan" yazmalı.
3. O hesaba forum rozetli bir hediye kodu kullandır: sayfayı yenileyince **"✓ Forumda yazma yetkin var"** yazmalı, konu açıp yanıt yazabilmeli. Rozet konu ve yanıtlarda adının yanında görünmeli (forum-özel rozet profilde görünmez).
4. **Kendi (yönetici) hesabınla** bir konu aç: SABİTLE / KİLİTLE düğmeleri görünmeli.

## Sık karşılaşılan durumlar
| Durum | Çözüm |
|---|---|
| Araçta "Forum bölümleri henüz kurulmamış" | Adım 1'i yap. |
| "Forum ayarları için önce supabase-forum.sql…" | Adım 1'i yap. |
| Rozetli üye hâlâ yazamıyor | Rozetin yanındaki **Forumda yazar** kutusu işaretli mi? Üyeliğin süresi dolmuş olabilir. Bölüm başka bir rozete ayrılmış olabilir. |
| Yeni bölüm forumda görünmüyor | Sayfayı **Option + Cmd + R** ile yenile. |
