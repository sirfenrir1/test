# Hediye Üyelik, Rozetler, Profil Fotoğrafı ve Kategoriler — Kurulum ve Kullanım

## Adım 1 — Veritabanını hazırla (bir kez)

1. Supabase paneli → projen → **SQL Editor** → **New query**.
2. Projedeki **`supabase-uyelik-kategori.sql`** dosyasının tamamını kopyalayıp yapıştır.
3. **Run**'a bas. Altta "Success" yazmalı.

Bu dosya şunları kurar: kategori tablosu (mevcut 4 kategori içine eklenir), filmlere çoklu kategori,
üyelik türleri, hediye kodları, üyelikler, profil fotoğrafı deposu ve bunların güvenlik kuralları.
Birden fazla kez çalıştırmak sorun çıkarmaz.

## Adım 2 — Dosyaları siteye yükle

Değişen ve yeni dosyaları GitHub'a gönder (site kendini günceller). Sonra sayfaları **Option + Cmd + R** ile yenile.

⚠️ `_yonetim-araci` klasörünü yine siteye **yükleme**; o sadece senin bilgisayarında kalmalı.

---

## Kategoriler (Film ekleme aracı → KATEGORİLER sekmesi)

- **Ekle:** Alttaki kutuya adı yaz, renk seç, **EKLE**.
- **Adını değiştir:** Kutudaki adı değiştir, yanında çıkan **KAYDET**'e bas. O kategorideki bütün filmlerde de değişir.
- **Renk:** Soldaki renk kutusuna tıkla. Arşivde afişi olmayan filmlerin kart rengi budur.
- **Sıra:** ↑ ↓ düğmeleri. Arşivdeki filtre düğmeleri bu sırayla dizilir.
- **Sil:** Filmler silinmez, sadece o kategoriden çıkarılır.

### Filmleri yeniden kategorize etmek (FİLMLER sekmesi)

- **Tek film:** **DÜZENLE** → ana kategoriyi seç, istersen **ek kategorileri** işaretle → **KAYDET**. Aynı pencerede ad, yıl, açıklama, afiş ve video adresini de değiştirebilirsin.
- **Toplu:** Soldaki kutularla birkaç filmi seç → üstte çıkan çubuktan kategori seç → **KATEGORİYE EKLE** ya da **KATEGORİDEN ÇIKAR**.
- Bir film birden fazla kategoride olabilir; arşivde hepsinin filtresinde görünür. Her filmin en az bir kategorisi kalır.

Şu an veritabanındaki 10 filmin hepsi "Sanat Sineması"nda. Örneğin Metropolis, Nosferatu ve Dr. Caligari'yi "Dünya Klasikleri"ne, istersen yeni bir "Sessiz Sinema" kategorisine de ekleyebilirsin.

---

## Hediye üyelik ve rozetler (ÜYELİKLER sekmesi)

### 1. Üyelik türü oluştur
Ad (ör. "Altın Üye"), simge (★ ♛ ✦ …), renk ve süre (1 ay – 1 yıl ya da süresiz) seç. Önizlemede rozetin
nasıl görüneceğini görürsün. Her tür bir **rozettir**.

### 2. Hediye kodu oluştur
Türü seç, kaç kod istediğini (1–50), istersen "Kimin için" notunu ve kodun son kullanma tarihini yaz → **KOD OLUŞTUR**.
Kodlar `TLF-7K3Q-P9XZ-M2RA` biçimindedir, tahmin edilemez ve **tek kullanımlıktır**.

Tek kod oluşturduğunda **hediye kartı** hemen açılır:
- **KARTI İNDİR (PNG):** logolu, kodlu, şık bir kart görseli. WhatsApp'tan ya da e-postayla gönderebilirsin.
- **MESAJI KOPYALA:** linki ve kodu içeren hazır mesaj.
- **LİNKİ KOPYALA:** sadece hediye linki (`thelastframe.bid/hediye.html?kod=…`).

Listede her kodun durumu görünür: kullanılmadı / kim, ne zaman kullandı / iptal / süresi doldu.
Kullanılmamış bir kodu **İPTAL** edebilirsin.

**Sitenin adresi** kutusu hediye linklerinin hangi adrese gideceğini belirler (varsayılan `https://thelastframe.bid`).

### 3. Hediyeyi alan kişi ne yapar?
1. Linke tıklar → **Hediye Üyelik** sayfası açılır.
2. Hesabı yoksa **ÜYE OL**'a basar ve **kendi e-postasıyla** üye olur. Hesabı varsa giriş yapar.
3. E-posta onayı gerekiyorsa onaylayıp giriş yapar. Kod hatırlanır; profilinde "Bekleyen hediyen var" düğmesi çıkar.
4. **HEDİYEYİ KULLAN**'a basar. Rozet anında hesabına eklenir.

Rozet şu yerlerde görünür: **profil sayfası** (bitiş tarihiyle), **film yorumları** ve **forum** (konu ve yanıtlarda).
Süresi dolan üyeliğin rozeti kendiliğinden kaybolur.

### 4. Üyeler listesi
Kodu kullanan herkesi görürsün. **İPTAL ET** ile rozeti hemen kaldırabilirsin.

---

## Profil fotoğrafı

- Her üye **Profil** sayfasında **FOTOĞRAF YÜKLE**'ye basıp fotoğraf seçer. Fotoğraf otomatik olarak ortadan kare kırpılır ve küçültülür (hızlı yüklenir, az yer kaplar).
- **KALDIR** ile fotoğrafını silebilir; yerine eskisi gibi renkli baş harf görünür.
- Fotoğraf, üst menüde, yorumlarda ve forumda adın yanında görünür.
- Herkes sadece **kendi** fotoğrafını değiştirebilir. Fotoğraflar Supabase'in ücretsiz deposunda tutulur (kişi başı yaklaşık 30 KB).
- **Uygunsuz bir fotoğraf olursa:** ÜYELİKLER sekmesinin en altındaki **Profil fotoğrafı kaldır** bölümüne kullanıcı adını yaz.

---

## Sık karşılaşılan durumlar

| Durum | Çözüm |
|---|---|
| Araçta "tablo henüz kurulmamış" uyarısı | Adım 1'i yap. |
| Hediye sayfasında "Hediye sistemi henüz kurulmamış" | Adım 1'i yap. |
| "Bu hediye kodu daha önce kullanılmış" | Kod tek kullanımlık; yeni kod oluştur. |
| Fotoğraf yüklenmiyor: "new row violates…" ya da "Bucket not found" | Adım 1'i yap (fotoğraf deposu ve kuralları o dosyada). |
| Arşivde yeni kategori görünmüyor | Sayfayı **Option + Cmd + R** ile yenile. |
