// =====================================================================
// THE LAST FRAME — Filmi izleme kutusuna yerleştirir
// İki sayfa kullanır:
//   watch.html         → arşivdeki "ŞİMDİ İZLE" (adres çubuğundaki bilgilerle)
//   film/<ad>.html     → Google'ın dizine eklediği film sayfaları (sayfadaki #film-verisi ile)
// Kaynağı player-sources.js tanır, kontrolleri player.js çizer.
// =====================================================================

const FilmOynatici = (() => {

  // YouTube API kuralı: kaynak, kullanım şartları ve gizlilik bağlantıları gösterilir
  function youTubeNote(status) {
    const link = (text, href) => {
      const a = document.createElement("a");
      a.textContent = text; a.href = href; a.target = "_blank"; a.rel = "noopener";
      return a;
    };
    status.replaceChildren("İyi seyirler. Bu film YouTube üzerinden oynatılıyor · ",
      link("YouTube Hizmet Şartları", "https://www.youtube.com/t/terms"), " · ",
      link("Google Gizlilik Politikası", "https://policies.google.com/privacy"));
  }

  // box: .video-box, status: altındaki yazı, video: film adresi
  // film: { subtitles, qualities } (yoksa boş geçilebilir)
  function start({ box, status, video, title, filmId, film }) {
    const name = title || "The Last Frame";
    const source = MediaSources.detect(video);
    let player = box.querySelector("video");

    if (source.type === "invalid") {
      TLFPlayer.mount(player, { title: name })
        .showError({ code: "link", message: "Video bağlantısı geçersiz. Bağlantı tek bir videoyu göstermeli." });
      status.textContent = "Video yüklenemedi.";
      return;
    }

    // YouTube: resmi IFrame API + The Last Frame kontrol paneli.
    // Film öncesi reklam YouTube oynatıcısının üstüne konamaz, bu yüzden burada çalışmaz.
    if (source.type === "youtube") {
      let host = box.querySelector(".tlf-host");       // film sayfalarında çerçeve HTML'de hazır gelir
      if (!host) {
        host = document.createElement("div");
        host.className = "tlf-host";
        box.replaceChildren(host);
      }
      const media = new MediaSources.YouTubeMedia(host, {
        id: source.embed.youtubeId, start: source.embed.start, title: title || "Film"
      });
      TLFPlayer.mount(host, { title: name, media });
      media.addEventListener("error", () => { status.textContent = "Video yüklenemedi."; });
      media.addEventListener("loadedmetadata", () => youTubeNote(status));
      youTubeNote(status);
      media.load();
      return;
    }

    // Vimeo / Dailymotion / archive.org sayfa linki: o sitenin resmi oynatıcısı
    if (source.type === "embed") {
      Embed.mount(box, source.embed, title);
      status.textContent = `İyi seyirler. (Oynatıcı: ${source.embed.provider})`;
      return;
    }

    // Altyazılar; başka bir sitedeki altyazı dosyası için video "crossorigin" ister
    const subs = (film && film.subtitles) || [];
    if (subs.some(s => /^https?:/i.test(s.src))) player.crossOrigin = "anonymous";
    subs.forEach((s, i) => {
      const t = document.createElement("track");
      t.kind = "subtitles";
      t.src = s.src;
      t.srclang = s.lang;
      t.label = s.label;
      if (i === 0) t.default = true;
      player.append(t);
    });

    // Görüntü kalitesi seçenekleri (film kaydındaki "qualities" alanından)
    const qualities = ((film && film.qualities) || [])
      .filter(q => q && q.src && q.label)
      .map(q => ({ label: String(q.label), src: new URL(q.src, document.baseURI).href }));

    // THE LAST FRAME oynatıcısı (player.js). Yüklenemezse tarayıcının standart oynatıcısı kalır.
    let tlf = null;
    let reloadHls = null;
    player.preload = "metadata";
    if (typeof TLFPlayer !== "undefined") {
      tlf = TLFPlayer.mount(player, {
        title: name,
        qualities: source.type === "hls" ? [] : qualities,   // HLS kaliteyi kendisi ayarlar
        reload: source.type === "hls" ? () => reloadHls() : null
      });
    }
    status.textContent = "Film yükleniyor...";

    if (source.type === "hls") {
      reloadHls = MediaSources.attachHls(player, source.src, err => {
        if (tlf) tlf.showError(err);
        status.textContent = "Video yüklenemedi.";
      });
    } else {
      // birden fazla kalite varsa oynatıcının seçtiği dosya
      player.src = (tlf && tlf.startSrc) || source.src;
      player.load();
    }

    // Film öncesi reklam: film arkada yüklenirken reklam oynar, bitince film başlar
    if (typeof Preroll !== "undefined") {
      Preroll.run(box, filmId).then(hadAd => {
        if (hadAd) player.play().catch(() => {});
      });
    }

    player.addEventListener("canplay", () => { status.textContent = "İyi seyirler."; });
    player.addEventListener("error", () => { status.textContent = "Video yüklenemedi."; });
  }

  // Film sayfaları: bilgiler sayfanın içinde hazır gelir
  const data = document.getElementById("film-verisi");
  if (data) {
    start({
      box: document.querySelector(".video-box"),
      status: document.getElementById("watch-info"),
      ...JSON.parse(data.textContent)
    });
  }

  return { start };
})();
