// =====================================================================
// THE LAST FRAME — Özel medya oynatıcısı
// Bütün kaynaklar (MP4, HLS, YouTube) için ortak kontrol paneli.
// Kaynakların algılanması ve yüklenmesi: player-sources.js
//
// Kullanım (watch.html içinde):
//   TLFPlayer.mount(videoElemanı, { title: "Film adı" });
//   TLFPlayer.mount(kutu, { title: "Film adı", media: youtubeKaynağı });
//
// "media", <video> ile aynı özellik ve olayları sunan bir nesnedir. media.docked ise
// (YouTube) kontroller videonun üstünde değil ALTINDA durur: YouTube, oynatıcısının
// üzerine herhangi bir öğe konmasına izin vermez.
//
// Video elemanının bulunduğu kutuya (.video-box) kontroller, yükleme animasyonu,
// hata ekranı ve bitiş ekranı eklenir. JavaScript çalışmazsa video, tarayıcının
// standart oynatıcısıyla (controls) oynamaya devam eder.
//
// AŞAMA 1: oynat/duraklat, zaman çizelgesi, yükleme, hata ve bitiş ekranları.
// AŞAMA 2: ses, 10 sn sarma, tam ekran, oynatma hızı, kontrollerin gizlenmesi,
//          klavye kısayolları.
// AŞAMA 3: WebVTT altyazı (aç/kapat, dil seçimi, sinematik görünüm), dokunmatik
//          kullanım (dokun: kontroller / oynat-duraklat, çift dokun: 10 sn sarma).
// EK:      görüntü kalitesi (aynı filmin farklı kalitedeki MP4 dosyaları arasında geçiş,
//          "Otomatik" seçimde ekran ve bağlantıya göre seçim, takılınca kalite düşürme).
//
// Klavye kısayolları:
//   Boşluk / K  oynat-duraklat      ← / J  10 sn geri     → / L  10 sn ileri
//   ↑ / ↓       ses                 M      sessiz         F      tam ekran
//   < / >       yavaşlat / hızlandır    0–9  filmin %0–%90'ına atla
//   C           altyazı aç / kapat
// =====================================================================

const TLFPlayer = (() => {
  const BRAND = "THE LAST FRAME";
  const LOGO = "media/logo-256.webp";
  const SEEK_STEP = 10;                                  // ileri/geri sarma (sn)
  const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];
  const IDLE_MS = 2600;                                  // kontroller kaç ms sonra gizlensin
  const VOLUME_KEY = "tlf_player_volume";
  const SUB_KEY = "tlf_player_subtitle";                 // son seçilen altyazı dili ("off" = kapalı)
  const DOUBLE_TAP_MS = 300;
  const QUALITY_KEY = "tlf_player_quality";             // "auto" ya da "720p" gibi bir etiket

  // Simgeler (sabit metin; kullanıcı verisi içermez)
  const ICON = {
    play:    '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M7 4.6v14.8L19.6 12z"/></svg>',
    pause:   '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M6.5 4.5h3.8v15H6.5zm7.2 0h3.8v15h-3.8z"/></svg>',
    replay:  '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 5V2L7 6l5 4V7a5 5 0 1 1-5 5H5a7 7 0 1 0 7-7z"/></svg>',
    back:    '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M20 11H7.8l5.6-5.6L12 4l-8 8 8 8 1.4-1.4L7.8 13H20z"/></svg>',
    rewind:  '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.7" d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3"/><path fill="currentColor" d="M3.6 3.4v5.4H9z"/><text x="12.6" y="15.6" fill="currentColor" font-size="7.2" font-family="Arial" font-weight="700" text-anchor="middle">10</text></svg>',
    forward: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.7" d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path fill="currentColor" d="M20.4 3.4v5.4H15z"/><text x="11.4" y="15.6" fill="currentColor" font-size="7.2" font-family="Arial" font-weight="700" text-anchor="middle">10</text></svg>',
    volHigh: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M4 9.2h3.6L12.4 5v14l-4.8-4.2H4z"/><path fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" d="M15.3 9a4.2 4.2 0 0 1 0 6M17.8 6.5a7.6 7.6 0 0 1 0 11"/></svg>',
    volLow:  '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M4 9.2h3.6L12.4 5v14l-4.8-4.2H4z"/><path fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" d="M15.3 9a4.2 4.2 0 0 1 0 6"/></svg>',
    volOff:  '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M4 9.2h3.6L12.4 5v14l-4.8-4.2H4z"/><path fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" d="M15.5 9.5l5 5m0-5l-5 5"/></svg>',
    cc:      '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5.5" width="18" height="13" rx="2" fill="none" stroke="currentColor" stroke-width="1.7"/><path fill="none" stroke="currentColor" stroke-width="1.7" d="M10.3 10.4a2.1 2.1 0 1 0 0 3.2M16.6 10.4a2.1 2.1 0 1 0 0 3.2"/></svg>',
    fsEnter: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/></svg>',
    fsExit:  '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5"/></svg>'
  };

  // Saniyeyi "1:05:09" ya da "4:07" biçimine çevirir
  function fmt(sec) {
    if (!isFinite(sec) || sec < 0) sec = 0;
    sec = Math.floor(sec);
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = String(sec % 60).padStart(2, "0");
    return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
  }

  const speedLabel = r => (r === 1 ? "Normal" : String(r).replace(".", ",") + "x");

  // Tarayıcının hata kodunu anlaşılır bir cümleye çevirir
  function errorText(err) {
    switch (err && err.code) {
      case 1: return "Yükleme durduruldu. Tekrar denemek için aşağıdaki düğmeyi kullan.";
      case 2: return "Bağlantı sorunu nedeniyle film yüklenemedi. İnternet bağlantını kontrol edip tekrar dene.";
      case 3: return "Film dosyası çözümlenemedi. Dosya bozuk olabilir ya da tarayıcın bu biçimi desteklemiyor olabilir.";
      case 4: return "Film dosyasına ulaşılamadı ya da bu biçim desteklenmiyor. Dosya taşınmış veya silinmiş olabilir.";
      default: return "Beklenmeyen bir sorun oluştu. Biraz sonra tekrar dene.";
    }
  }

  // Tam ekran: standart API + eski Safari (webkit) desteği
  const fsElement = () => document.fullscreenElement || document.webkitFullscreenElement || null;
  const fsSupported = () => !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);

  function mount(el, opts = {}) {
    const box = el.parentElement;
    const title = opts.title || BRAND;
    const video = opts.media || el;                      // <video> ya da aynı arayüzü sunan kaynak
    const docked = !!video.docked;

    box.classList.add("tlf-player", "is-paused");
    box.classList.toggle("is-docked", docked);
    if (!docked) {
      video.controls = false;
      video.removeAttribute("controls");
      video.setAttribute("tabindex", "-1");
    }

    /* ---------- Arayüzü oluştur ---------- */
    const speedItems = SPEEDS.map(r =>
      `<li><button type="button" role="menuitemradio" aria-checked="false" data-rate="${r}">${speedLabel(r)}</button></li>`).join("");

    const ui = document.createElement("div");
    ui.innerHTML = `
      <div class="tlf-stage" aria-hidden="true"></div>

      <div class="tlf-loading" aria-hidden="true">
        <div class="tlf-spinner"><img src="${LOGO}" alt=""></div>
      </div>

      <div class="tlf-captions" aria-hidden="true"></div>

      <div class="tlf-osd" aria-live="polite"></div>

      <button type="button" class="tlf-bigplay" aria-label="Filmi oynat">${ICON.play}</button>

      <div class="tlf-controls">
        <div class="tlf-timeline" role="slider" tabindex="0" aria-label="Film zaman çizelgesi"
             aria-valuemin="0" aria-valuemax="0" aria-valuenow="0" aria-valuetext="0:00">
          <div class="tlf-track">
            <div class="tlf-buffered"></div>
            <div class="tlf-progress"></div>
            <div class="tlf-thumb"></div>
          </div>
          <div class="tlf-tip">0:00</div>
        </div>
        <div class="tlf-row">
          <button type="button" class="tlf-btn tlf-play" aria-label="Oynat">${ICON.play}</button>
          <button type="button" class="tlf-btn tlf-rew" aria-label="${SEEK_STEP} saniye geri">${ICON.rewind}</button>
          <button type="button" class="tlf-btn tlf-fwd" aria-label="${SEEK_STEP} saniye ileri">${ICON.forward}</button>
          <div class="tlf-volume">
            <button type="button" class="tlf-btn tlf-mute" aria-label="Sesi kapat">${ICON.volHigh}</button>
            <input type="range" class="tlf-vol" min="0" max="1" step="0.05" value="1" aria-label="Ses seviyesi">
          </div>
          <span class="tlf-time"><b class="tlf-cur">0:00</b> / <span class="tlf-dur">0:00</span></span>
          <span class="tlf-spacer"></span>
          <span class="tlf-mark"><img src="${LOGO}" alt=""><span>${BRAND}</span></span>
          <div class="tlf-subs" hidden>
            <button type="button" class="tlf-btn tlf-cc" aria-label="Altyazılar"
                    aria-haspopup="true" aria-expanded="false">${ICON.cc}</button>
            <ul class="tlf-menu" role="menu" aria-label="Altyazılar" hidden>
              <li class="tlf-menu-title" role="presentation">Altyazı</li>
            </ul>
          </div>
          <div class="tlf-quality" hidden>
            <button type="button" class="tlf-btn tlf-q-btn" aria-label="Görüntü kalitesi"
                    aria-haspopup="true" aria-expanded="false"></button>
            <ul class="tlf-menu" role="menu" aria-label="Görüntü kalitesi" hidden>
              <li class="tlf-menu-title" role="presentation">Görüntü kalitesi</li>
            </ul>
          </div>
          <div class="tlf-speed">
            <button type="button" class="tlf-btn tlf-speed-btn" aria-label="Oynatma hızı: Normal"
                    aria-haspopup="true" aria-expanded="false">1x</button>
            <ul class="tlf-menu" role="menu" aria-label="Oynatma hızı" hidden>
              <li class="tlf-menu-title" role="presentation">Oynatma hızı</li>
              ${speedItems}
            </ul>
          </div>
          <button type="button" class="tlf-btn tlf-fs" aria-label="Tam ekran">${ICON.fsEnter}</button>
        </div>
      </div>

      <div class="tlf-screen tlf-error" role="alert" hidden>
        <img src="${LOGO}" alt="">
        <p class="tlf-eyebrow">Oynatma hatası</p>
        <h3>Film şu an oynatılamıyor</h3>
        <p class="tlf-error-msg"></p>
        <div class="tlf-actions">
          <button type="button" class="tlf-action is-primary tlf-retry">${ICON.replay} Tekrar dene</button>
          <a class="tlf-action tlf-source" target="_blank" rel="noopener" hidden>YouTube'da aç</a>
          <a class="tlf-action" href="arsiv.html">${ICON.back} Arşive dön</a>
        </div>
      </div>

      <div class="tlf-screen tlf-end" hidden>
        <img src="${LOGO}" alt="${BRAND} logosu">
        <p class="tlf-eyebrow">${BRAND}</p>
        <h3 class="tlf-end-title"></h3>
        <span class="tlf-rule"></span>
        <p>İzlediğiniz için teşekkür ederiz.</p>
        <div class="tlf-actions">
          <button type="button" class="tlf-action is-primary tlf-replay">${ICON.replay} Yeniden oynat</button>
          <a class="tlf-action" href="arsiv.html">${ICON.back} Arşive dön</a>
        </div>
      </div>`;
    // Kutunun içine (videonun hemen arkasına) ekle; reklam katmanı sonradan eklenip üstte kalır
    el.after(...ui.children);

    const $ = sel => box.querySelector(sel);
    const stage = $(".tlf-stage");
    const controls = $(".tlf-controls");
    const bigPlay = $(".tlf-bigplay");
    const playBtn = $(".tlf-play");
    const timeline = $(".tlf-timeline");
    const buffered = $(".tlf-buffered");
    const progress = $(".tlf-progress");
    const thumb = $(".tlf-thumb");
    const tip = $(".tlf-tip");
    const curEl = $(".tlf-cur");
    const durEl = $(".tlf-dur");
    const muteBtn = $(".tlf-mute");
    const volSlider = $(".tlf-vol");
    const speedBtn = $(".tlf-speed-btn");
    const speedMenu = $(".tlf-speed .tlf-menu");
    const subsBox = $(".tlf-subs");
    const ccBtn = $(".tlf-cc");
    const subsMenu = $(".tlf-subs .tlf-menu");
    const captions = $(".tlf-captions");
    const fsBtn = $(".tlf-fs");
    const osd = $(".tlf-osd");
    const errorScreen = $(".tlf-error");
    const endScreen = $(".tlf-end");

    $(".tlf-end-title").textContent = title;   // film adı her zaman metin olarak yazılır

    if (docked) {
      // Videonun üstüne gelecek parçaları kaldır; bilgi yazısını kontrol çubuğuna taşı
      stage.remove();
      bigPlay.remove();
      captions.remove();
      $(".tlf-spacer").append(osd);
      el.prepend($(".tlf-loading"));            // iframe'in arkasında kalır, yalnızca o gelene kadar görünür
      box.tabIndex = -1;
    }

    /* ---------- Durum yardımcıları ---------- */
    const setState = (name, on) => box.classList.toggle(name, on);
    const duration = () => (isFinite(video.duration) ? video.duration : 0);
    const adShowing = () => !!box.querySelector(".ad-layer");   // film öncesi reklam oynarken kontroller beklesin

    function play() {
      hideScreens();
      const p = video.play();
      if (p && p.catch) p.catch(() => {});      // tarayıcı engellerse sessizce bekle
    }
    function toggle() {
      if (video.paused || video.ended) play();
      else video.pause();
    }
    function seekBy(sec) {
      const d = duration();
      if (!d) return;
      video.currentTime = Math.min(d, Math.max(0, video.currentTime + sec));
      if (sec < 0 && !endScreen.hidden) hideScreens();
      flash((sec > 0 ? "+" : "−") + Math.abs(sec) + " sn");
    }
    function hideScreens() {
      errorScreen.hidden = true;
      endScreen.hidden = true;
      setState("is-error", false);
      setState("is-ended", false);
    }

    // Ortada kısa süre görünen bilgi (ör. "+10 sn", "Ses %60", "1,5x")
    let osdTimer;
    function flash(text, ms = docked ? 1400 : 700) {
      osd.textContent = text;
      osd.classList.add("is-on");
      clearTimeout(osdTimer);
      osdTimer = setTimeout(() => osd.classList.remove("is-on"), ms);
    }

    function renderPlayState() {
      const playing = !video.paused && !video.ended;
      setState("is-playing", playing);
      setState("is-paused", !playing);
      const again = docked && video.ended;       // YouTube'da bitiş ekranı yok; düğme "yeniden oynat" olur
      playBtn.innerHTML = playing ? ICON.pause : again ? ICON.replay : ICON.play;
      playBtn.setAttribute("aria-label", playing ? "Duraklat" : again ? "Yeniden oynat" : "Oynat");
      wake();
    }

    function renderTime(at) {
      const d = duration();
      const t = at === undefined ? video.currentTime : at;
      const pct = d ? Math.min(100, (t / d) * 100) : 0;
      progress.style.width = pct + "%";
      thumb.style.left = pct + "%";
      curEl.textContent = fmt(t);
      durEl.textContent = fmt(d);
      timeline.setAttribute("aria-valuemax", String(Math.floor(d)));
      timeline.setAttribute("aria-valuenow", String(Math.floor(t)));
      timeline.setAttribute("aria-valuetext", `${fmt(t)} / ${fmt(d)}`);
    }

    function renderBuffered() {
      const d = duration();
      if (!d || !video.buffered.length) return;
      // Şu anki konumu kapsayan yüklenmiş aralığı göster
      let end = 0;
      for (let i = 0; i < video.buffered.length; i++) {
        if (video.buffered.start(i) <= video.currentTime + 0.5) end = Math.max(end, video.buffered.end(i));
      }
      buffered.style.width = Math.min(100, (end / d) * 100) + "%";
    }

    /* ---------- Ses ---------- */
    function renderVolume() {
      const level = video.muted ? 0 : video.volume;
      muteBtn.innerHTML = level === 0 ? ICON.volOff : level < 0.5 ? ICON.volLow : ICON.volHigh;
      muteBtn.setAttribute("aria-label", level === 0 ? "Sesi aç" : "Sesi kapat");
      volSlider.value = String(level);
      volSlider.style.setProperty("--val", level * 100 + "%");
      volSlider.setAttribute("aria-valuetext", "%" + Math.round(level * 100));
    }
    function setVolume(v) {
      v = Math.min(1, Math.max(0, Math.round(v * 100) / 100));
      video.volume = v;
      video.muted = v === 0;
      try { localStorage.setItem(VOLUME_KEY, String(v)); } catch (e) {}
    }
    function toggleMute() {
      if (video.muted || video.volume === 0) {
        if (video.volume === 0) video.volume = 0.6;
        video.muted = false;
      } else {
        video.muted = true;
      }
    }
    // Son kullanılan ses seviyesini hatırla
    try {
      const saved = parseFloat(localStorage.getItem(VOLUME_KEY));
      if (saved >= 0 && saved <= 1) { video.volume = saved; video.muted = saved === 0; }
    } catch (e) {}

    video.addEventListener("volumechange", renderVolume);
    muteBtn.addEventListener("click", toggleMute);
    volSlider.addEventListener("input", () => setVolume(parseFloat(volSlider.value)));
    volSlider.addEventListener("keydown", e => e.stopPropagation());   // oklar kaydırıcıyı oynatsın

    /* ---------- Oynatma hızı ---------- */
    function renderSpeed() {
      const r = video.playbackRate;
      speedBtn.textContent = (r === 1 ? "1" : String(r).replace(".", ",")) + "x";
      speedBtn.setAttribute("aria-label", "Oynatma hızı: " + speedLabel(r));
      speedMenu.querySelectorAll("[data-rate]").forEach(b =>
        b.setAttribute("aria-checked", String(Number(b.dataset.rate) === r)));
      setState("is-fast", r !== 1);
    }
    function setSpeed(r) {
      video.playbackRate = r;
      video.defaultPlaybackRate = r;
      flash(speedLabel(r));
    }
    function stepSpeed(dir) {
      const i = SPEEDS.indexOf(video.playbackRate);
      const next = SPEEDS[Math.min(SPEEDS.length - 1, Math.max(0, (i < 0 ? 2 : i) + dir))];
      setSpeed(next);
    }
    video.addEventListener("ratechange", renderSpeed);

    /* ---------- Açılır menüler (hız ve altyazı) ---------- */
    const menus = [];
    function makeMenu(btn, menu, onPick) {
      const m = { btn, menu };
      m.open = open => {
        if (open) menus.forEach(o => o !== m && o.open(false));
        menu.hidden = !open;
        btn.setAttribute("aria-expanded", String(open));
        setState("is-menu", menus.some(o => !o.menu.hidden));
        if (open) {
          const current = menu.querySelector('[aria-checked="true"]') || menu.querySelector("button");
          if (current) current.focus({ preventScroll: true });
        }
      };
      btn.addEventListener("click", e => { e.stopPropagation(); m.open(menu.hidden); });
      menu.addEventListener("click", e => {
        const b = e.target.closest("button");
        if (!b) return;
        onPick(b);
        m.open(false);
        btn.focus({ preventScroll: true });
      });
      menu.addEventListener("keydown", e => {
        const items = [...menu.querySelectorAll("button")];
        const i = items.indexOf(document.activeElement);
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length].focus();
        } else if (e.key === "Escape") {
          m.open(false);
          btn.focus({ preventScroll: true });
        } else return;
        e.stopPropagation();
      });
      menus.push(m);
      return m;
    }
    const anyMenuOpen = () => menus.some(m => !m.menu.hidden);
    document.addEventListener("click", e => {
      menus.forEach(m => { if (!m.menu.hidden && !m.btn.parentElement.contains(e.target)) m.open(false); });
    });

    makeMenu(speedBtn, speedMenu, b => setSpeed(Number(b.dataset.rate)));

    /* ---------- Altyazılar (WebVTT) ----------
       Tarayıcının kendi altyazı çizimi yerine metni kendi katmanımızda gösteririz:
       her tarayıcıda aynı görünür ve kontroller açılınca yukarı kayar. */
    let activeTrack = null;
    let lastTrack = null;                                // kapatıp açınca aynı dile dönmek için
    const subTracks = () => [...video.textTracks].filter(t => t.kind === "subtitles" || t.kind === "captions");
    const trackName = t => t.label || t.language || "Altyazı";

    function renderCue() {
      captions.replaceChildren();
      const cues = activeTrack && activeTrack.activeCues;
      if (!cues || !cues.length) return;
      for (const cue of [...cues]) {
        // VTT etiketlerini (<i>, <b>, <c.renk> …) temizle, satırları koru; metin her zaman textContent ile yazılır
        const text = String(cue.text || "")
          .replace(/<[^>]*>/g, "")
          .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
        text.split("\n").filter(l => l.trim()).forEach(line => {
          const span = document.createElement("span");
          span.textContent = line;
          captions.append(span);
        });
      }
    }

    function savedSubtitle() {
      try { return localStorage.getItem(SUB_KEY); } catch (e) { return null; }
    }

    function setSubtitle(track, remember = true) {
      subTracks().forEach(t => {
        t.oncuechange = null;
        t.mode = t === track ? "hidden" : "disabled";   // "hidden": yüklenir ama tarayıcı kendisi çizmez
      });
      activeTrack = track || null;
      if (activeTrack) { activeTrack.oncuechange = renderCue; lastTrack = activeTrack; }
      renderCue();
      renderSubsMenu();
      setState("is-subs-on", !!activeTrack);
      if (remember) {
        try { localStorage.setItem(SUB_KEY, activeTrack ? (activeTrack.language || activeTrack.label) : "off"); } catch (e) {}
      }
    }

    // YouTube altyazısı: dil istenir, videoda o dil varsa YouTube gösterir
    const captionChoices = video.captionChoices || null;
    function pickCaption(code) {
      const c = captionChoices.find(x => x.code === code);
      video.setCaption(code);
      setState("is-subs-on", !!code);
      renderSubsMenu();
      flash(code ? `Altyazı: ${c.label} (videoda varsa)` : "Altyazı: YouTube ayarı");
    }

    function renderSubsMenu() {
      if (captionChoices) {
        subsBox.hidden = false;
        subsMenu.querySelectorAll("li:not(.tlf-menu-title)").forEach(li => li.remove());
        captionChoices.forEach(c => {
          const li = document.createElement("li");
          const b = document.createElement("button");
          b.type = "button";
          b.setAttribute("role", "menuitemradio");
          b.setAttribute("aria-checked", String(video.caption === c.code));
          b.dataset.caption = c.code;
          b.textContent = c.label;
          li.append(b);
          subsMenu.append(li);
        });
        ccBtn.setAttribute("aria-label", "Altyazılar: " + captionChoices.find(c => c.code === video.caption).label);
        return;
      }
      const tracks = subTracks();
      subsBox.hidden = tracks.length === 0;
      subsMenu.querySelectorAll("li:not(.tlf-menu-title)").forEach(li => li.remove());
      const add = (label, track) => {
        const li = document.createElement("li");
        const b = document.createElement("button");
        b.type = "button";
        b.setAttribute("role", "menuitemradio");
        b.setAttribute("aria-checked", String(activeTrack === track));
        b.textContent = label;                           // dil adı her zaman metin olarak yazılır
        b._track = track;
        li.append(b);
        subsMenu.append(li);
      };
      add("Kapalı", null);
      tracks.forEach(t => add(trackName(t), t));
      ccBtn.setAttribute("aria-label", activeTrack ? "Altyazılar: " + trackName(activeTrack) : "Altyazılar: kapalı");
    }

    // Kayıtlı tercihe uyan altyazı; tercih yoksa ilk altyazı açık başlar
    function preferredTrack(ignoreOff = false) {
      const tracks = subTracks();
      if (!tracks.length) return null;
      const pref = savedSubtitle();
      if (pref === "off" && !ignoreOff) return null;
      return tracks.find(t => pref && (t.language === pref || t.label === pref)) || tracks[0];
    }

    function toggleSubtitles() {
      if (captionChoices) { pickCaption(video.caption ? "" : "tr"); return; }
      if (!subTracks().length) { flash("Bu filmde altyazı yok"); return; }
      if (activeTrack) { setSubtitle(null); flash("Altyazı kapalı"); }
      else {
        const t = lastTrack && subTracks().includes(lastTrack) ? lastTrack : preferredTrack(true);
        setSubtitle(t);
        flash("Altyazı: " + trackName(t));
      }
    }

    makeMenu(ccBtn, subsMenu, b => {
      if (captionChoices) { pickCaption(b.dataset.caption); return; }
      setSubtitle(b._track);
      flash(b._track ? "Altyazı: " + trackName(b._track) : "Altyazı kapalı");
    });

    // "default" işaretli altyazıyı tarayıcı kendisi çizmesin; seçimi biz yapalım
    el.querySelectorAll("track[default]").forEach(t => t.removeAttribute("default"));
    const initSubtitles = () => setSubtitle(preferredTrack(), false);
    initSubtitles();
    if (captionChoices) setState("is-subs-on", !!video.caption);
    video.textTracks.addEventListener("addtrack", () => setTimeout(initSubtitles, 0));
    // Tarayıcı yükleme sırasında altyazı modunu değiştirirse seçimimizi geri uygula
    video.addEventListener("loadedmetadata", () => { if (!captionChoices) setSubtitle(activeTrack, false); });
    // iPhone'un kendi tam ekranında bizim katmanımız görünmez; orada tarayıcı çizsin
    video.addEventListener("webkitbeginfullscreen", () => { if (activeTrack) activeTrack.mode = "showing"; });
    video.addEventListener("webkitendfullscreen", () => { if (activeTrack) activeTrack.mode = "hidden"; });

    /* ---------- Görüntü kalitesi ----------
       Aynı filmin farklı kalitelerdeki MP4 dosyaları arasında, kalınan yerden devam ederek geçiş yapar. */
    const qBox = $(".tlf-quality");
    const qBtn = $(".tlf-q-btn");
    const qMenu = $(".tlf-quality .tlf-menu");
    const heightOf = label => parseInt(label, 10) || 0;      // "720p" -> 720
    const qualities = (opts.qualities || [])
      .filter(q => q && q.src && q.label)
      .map(q => ({ label: String(q.label).slice(0, 12), src: q.src, h: heightOf(q.label) }))
      .sort((a, b) => b.h - a.h);                             // en yüksekten en düşüğe
    const hasQualities = qualities.length > 1;
    let qMode = "auto";
    try { qMode = localStorage.getItem(QUALITY_KEY) || "auto"; } catch (e) {}
    let currentQ = null;
    const triedQ = new Set();

    // Otomatik: ekranda net görünecek en düşük kalite (oynatıcı yüksekliği × ekran yoğunluğu),
    // tarayıcı internet hızını bildiriyorsa ona göre üst sınır
    function autoQuality() {
      const conn = navigator.connection || {};
      const screenTarget = (box.clientHeight || 405) * (window.devicePixelRatio || 1);
      const netCap = conn.saveData ? 360
        : conn.downlink ? (conn.downlink < 1.5 ? 360 : conn.downlink < 3 ? 480 : conn.downlink < 6 ? 720 : Infinity)
        : Infinity;
      const ascending = [...qualities].reverse();
      let pick = ascending.find(q => q.h >= screenTarget) || qualities[0];
      while (pick.h > netCap && ascending.indexOf(pick) > 0) pick = ascending[ascending.indexOf(pick) - 1];
      return pick;
    }

    function renderQuality() {
      qBox.hidden = !hasQualities;
      if (!hasQualities) return;
      qBtn.textContent = currentQ ? currentQ.label : "";
      qBtn.setAttribute("aria-label", "Görüntü kalitesi: " + (qMode === "auto" ? "Otomatik, " : "") + (currentQ ? currentQ.label : ""));
      setState("is-q-auto", qMode === "auto");
      qMenu.querySelectorAll("li:not(.tlf-menu-title)").forEach(li => li.remove());
      const add = (text, value, checked) => {
        const li = document.createElement("li");
        const b = document.createElement("button");
        b.type = "button";
        b.setAttribute("role", "menuitemradio");
        b.setAttribute("aria-checked", String(checked));
        b.dataset.q = value;
        b.textContent = text;
        li.append(b);
        qMenu.append(li);
      };
      add(qMode === "auto" && currentQ ? `Otomatik (${currentQ.label})` : "Otomatik", "auto", qMode === "auto");
      qualities.forEach(q => add(q.label, q.label, qMode !== "auto" && currentQ === q));
    }

    function switchQuality(q, message) {
      if (!q || q === currentQ) { renderQuality(); return; }
      const resumeAt = video.currentTime || 0;
      const wasPlaying = !video.paused && !video.ended;
      const rate = video.playbackRate;
      currentQ = q;
      triedQ.add(q);
      renderQuality();
      hideScreens();
      setState("is-loading", true);
      video.src = q.src;
      video.addEventListener("loadedmetadata", () => {
        if (resumeAt) video.currentTime = resumeAt;
        video.playbackRate = rate;
        if (wasPlaying) play();
      }, { once: true });
      if (message) flash(message);
    }

    makeMenu(qBtn, qMenu, b => {
      qMode = b.dataset.q;
      try { localStorage.setItem(QUALITY_KEY, qMode); } catch (e) {}
      const q = qMode === "auto" ? autoQuality() : qualities.find(x => x.label === qMode);
      switchQuality(q, qMode === "auto" ? `Otomatik (${q.label})` : q.label);
      renderQuality();
    });

    // Otomatik moddayken film 20 saniye içinde 3 kez takılırsa bir alt kaliteye geç
    let stalls = [];
    video.addEventListener("waiting", () => {
      if (!hasQualities || qMode !== "auto" || video.seeking || !box.classList.contains("is-started")) return;
      const now = Date.now();
      stalls = stalls.filter(t => now - t < 20000);
      stalls.push(now);
      const i = qualities.indexOf(currentQ);
      if (stalls.length >= 3 && i > -1 && i < qualities.length - 1) {
        stalls = [];
        switchQuality(qualities[i + 1], "Bağlantı yavaş: " + qualities[i + 1].label);
      }
    });

    // Otomatik moddayken tam ekrana geçilince ekran büyüdüğü için daha yüksek kaliteye çık
    function onFullscreenQuality() {
      if (!hasQualities || qMode !== "auto" || fsElement() !== box) return;
      setTimeout(() => {
        const q = autoQuality();
        if (q && currentQ && q.h > currentQ.h) switchQuality(q, "Tam ekran: " + q.label);
      }, 300);
    }
    document.addEventListener("fullscreenchange", onFullscreenQuality);
    document.addEventListener("webkitfullscreenchange", onFullscreenQuality);

    // Seçilen kalitedeki dosya açılamazsa sıradaki kaliteyi dene; hepsi denendiyse hata ekranı çıkar
    function tryNextQuality() {
      if (!hasQualities) return false;
      const next = qualities.find(q => !triedQ.has(q));
      if (!next) return false;
      switchQuality(next, `${currentQ ? currentQ.label + " açılamadı, " : ""}${next.label} deneniyor`);
      return true;
    }

    if (hasQualities) {
      currentQ = (qMode !== "auto" && qualities.find(q => q.label === qMode)) || autoQuality();
      triedQ.add(currentQ);
    }
    renderQuality();

    /* ---------- Tam ekran ---------- */
    let pseudo = false;                         // tam ekranı desteklemeyen telefonlarda (iPhone) sayfayı kaplama
    const isFullscreen = () => pseudo || fsElement() === box;
    function setPseudo(on) {
      pseudo = on;
      setState("is-pseudo-fs", on);
      document.documentElement.classList.toggle("tlf-no-scroll", on);
      renderFullscreen();
    }
    function toggleFullscreen() {
      if (pseudo) setPseudo(false);
      else if (fsElement()) {
        (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      } else if (fsSupported()) {
        const req = box.requestFullscreen || box.webkitRequestFullscreen;
        const p = req.call(box);
        if (p && p.catch) p.catch(() => { if (docked) setPseudo(true); });   // izin verilmezse sayfayı kapla
      } else if (video.webkitEnterFullscreen) {
        video.webkitEnterFullscreen();          // iPhone: yalnızca videonun kendi tam ekranı var
      } else if (docked) {
        setPseudo(true);
      }
    }
    function renderFullscreen() {
      const on = isFullscreen();
      setState("is-fullscreen", on);
      fsBtn.innerHTML = on ? ICON.fsExit : ICON.fsEnter;
      fsBtn.setAttribute("aria-label", on ? "Tam ekrandan çık" : "Tam ekran");
    }
    if (!fsSupported() && !video.webkitEnterFullscreen && !docked) fsBtn.hidden = true;
    fsBtn.addEventListener("click", toggleFullscreen);
    document.addEventListener("fullscreenchange", renderFullscreen);
    document.addEventListener("webkitfullscreenchange", renderFullscreen);

    /* ---------- Kontrollerin otomatik gizlenmesi ---------- */
    let idleTimer;
    let overControls = false;
    function wake() {
      setState("is-idle", false);
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        // Film oynarken, menü kapalıyken ve fare kontrollerin üstünde değilken gizle
        // (Klavyeyle gezinen biri bir düğmedeyse kontroller açık kalır; fareyle tıklanan düğme saymaz)
        if (!video.paused && !video.ended && !anyMenuOpen() && !overControls &&
            !controls.querySelector(":focus-visible")) setState("is-idle", true);
      }, IDLE_MS);
    }
    box.addEventListener("pointermove", wake);
    box.addEventListener("pointerdown", wake);
    box.addEventListener("focusin", wake);
    box.addEventListener("pointerleave", e => {
      if (e.pointerType === "mouse" && !video.paused) { clearTimeout(idleTimer); setState("is-idle", true); }
    });
    controls.addEventListener("pointerenter", () => { overControls = true; });
    controls.addEventListener("pointerleave", () => { overControls = false; wake(); });

    /* ---------- Video olayları ---------- */
    video.addEventListener("play", () => { setState("is-started", true); renderPlayState(); });
    video.addEventListener("pause", renderPlayState);
    video.addEventListener("playing", () => { setState("is-loading", false); renderPlayState(); });
    video.addEventListener("loadstart", () => setState("is-loading", true));
    video.addEventListener("waiting", () => setState("is-loading", true));
    ["loadedmetadata", "canplay", "seeked"].forEach(ev =>
      video.addEventListener(ev, () => { if (!video.seeking) setState("is-loading", false); renderTime(); }));
    video.addEventListener("durationchange", () => renderTime());
    video.addEventListener("timeupdate", () => { if (!dragging) renderTime(); renderBuffered(); });
    video.addEventListener("progress", renderBuffered);

    video.addEventListener("ended", () => {
      renderPlayState();
      setState("is-loading", false);
      if (docked) {                              // YouTube'un bitiş ekranı kapatılmaz
        if (isFullscreen()) toggleFullscreen();
        flash("Film bitti", 4000);
        return;
      }
      setState("is-ended", true);
      endScreen.hidden = false;
      if (fsElement() === box) toggleFullscreen();   // bitiş ekranını sayfada göster
      $(".tlf-replay").focus({ preventScroll: true });
    });

    video.addEventListener("error", () => {
      if (tryNextQuality()) return;
      showError(video.error);
    });
    function showError(err) {
      setState("is-loading", false);
      setState("is-error", true);
      $(".tlf-error-msg").textContent = (err && typeof err.code !== "number") || docked ? err.message : errorText(err);
      const link = $(".tlf-source");
      link.hidden = !(err && err.link);
      if (!link.hidden) link.href = err.link;
      errorScreen.hidden = false;
      renderPlayState();
    }
    // YouTube API'si yüklenemedi: YouTube'un kendi kontrolleri kullanılır, bizim çubuk gizlenir
    video.addEventListener("nativecontrols", () => {
      setState("is-loading", false);
      controls.hidden = true;
    });
    video.addEventListener("playblocked", () => {
      setState("is-loading", false);
      flash("Başlatmak için videoya dokun", 5000);
    });

    // YouTube'un penceresine tıklanınca klavye oraya geçer; kısayollar çalışsın diye geri al
    // (Tab tuşuyla bilerek girildiyse dokunma)
    if (docked && window.matchMedia("(hover: hover)").matches) {
      let viaTab = false;
      document.addEventListener("keydown", e => { viaTab = e.key === "Tab"; }, true);
      document.addEventListener("pointerdown", () => { viaTab = false; }, true);
      window.addEventListener("blur", () => setTimeout(() => {
        const a = document.activeElement;
        if (!viaTab && a && a.tagName === "IFRAME" && box.contains(a)) box.focus({ preventScroll: true });
      }, 0));
      el.addEventListener("pointerenter", () => { viaTab = false; });
    }

    /* ---------- Videoya tıklama ve dokunma ----------
       Fare:      tıkla = oynat/duraklat, çift tıkla = tam ekran
       Dokunmatik: kontroller gizliyken dokun = kontrolleri göster, görünürken dokun = oynat/duraklat,
                   sol/sağ tarafa çift dokun = 10 sn geri/ileri */
    let lastPointer = "mouse";
    let wasIdle = false;
    let tapTimer = null;
    let lastTap = { time: 0, side: 0 };

    stage.addEventListener("pointerdown", e => {
      lastPointer = e.pointerType;
      wasIdle = box.classList.contains("is-idle");   // dokunuş kontrolleri açmadan önceki durum
    });
    stage.addEventListener("click", () => { if (lastPointer !== "touch") toggle(); });
    stage.addEventListener("dblclick", () => { if (lastPointer !== "touch") toggleFullscreen(); });

    stage.addEventListener("pointerup", e => {
      if (e.pointerType !== "touch") return;
      const r = box.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width;
      const side = x < 0.35 ? -1 : x > 0.65 ? 1 : 0;
      const now = Date.now();

      // Aynı tarafa hızlı ikinci dokunuş: 10 sn sar (art arda dokundukça sarmaya devam eder)
      if (side !== 0 && side === lastTap.side && now - lastTap.time < DOUBLE_TAP_MS) {
        clearTimeout(tapTimer);
        tapTimer = null;
        seekBy(side * SEEK_STEP);
        lastTap = { time: now, side };
        return;
      }
      lastTap = { time: now, side };

      const idleAtTap = wasIdle;
      clearTimeout(tapTimer);
      // Kenarlarda çift dokunuşu bekle; ortada hemen tepki ver
      tapTimer = setTimeout(() => {
        tapTimer = null;
        if (idleAtTap && !video.paused) wake();
        else toggle();
      }, side === 0 ? 0 : DOUBLE_TAP_MS);
    });

    /* ---------- Düğmeler ---------- */
    bigPlay.addEventListener("click", play);
    playBtn.addEventListener("click", toggle);
    $(".tlf-rew").addEventListener("click", () => seekBy(-SEEK_STEP));
    $(".tlf-fwd").addEventListener("click", () => seekBy(SEEK_STEP));

    $(".tlf-replay").addEventListener("click", () => {
      video.currentTime = 0;
      play();
    });

    $(".tlf-retry").addEventListener("click", () => {
      const resumeAt = video.currentTime || 0;
      hideScreens();
      setState("is-loading", true);
      if (docked) { video.load({ start: resumeAt, autoplay: true }); return; }
      video.addEventListener("loadedmetadata", () => {
        if (resumeAt) video.currentTime = resumeAt;
        play();
      }, { once: true });
      if (opts.reload) opts.reload();           // HLS: yayını baştan bağla
      else video.load();
    });

    /* ---------- Zaman çizelgesi: tıkla, sürükle, klavye ---------- */
    let dragging = false;

    const ratioAt = clientX => {
      const r = timeline.getBoundingClientRect();
      return Math.min(1, Math.max(0, (clientX - r.left) / r.width));
    };
    const showTip = ratio => {
      tip.textContent = fmt(ratio * duration());
      // İpucu kutusu kenarlardan taşmasın
      const w = timeline.clientWidth, half = tip.offsetWidth / 2;
      tip.style.left = Math.min(w - half, Math.max(half, ratio * w)) + "px";
    };

    timeline.addEventListener("pointerdown", e => {
      if (!duration() || e.button > 0) return;
      dragging = true;
      timeline.classList.add("is-dragging");
      timeline.setPointerCapture(e.pointerId);
      const r = ratioAt(e.clientX);
      renderTime(r * duration());
      showTip(r);
    });
    timeline.addEventListener("pointermove", e => {
      if (!duration()) return;
      const r = ratioAt(e.clientX);
      showTip(r);
      if (dragging) renderTime(r * duration());
    });
    const endDrag = e => {
      if (!dragging) return;
      dragging = false;
      timeline.classList.remove("is-dragging");
      video.currentTime = ratioAt(e.clientX) * duration();
      if (video.ended || !endScreen.hidden) hideScreens();
    };
    timeline.addEventListener("pointerup", endDrag);
    timeline.addEventListener("pointercancel", () => { dragging = false; timeline.classList.remove("is-dragging"); renderTime(); });

    timeline.addEventListener("keydown", e => {
      const d = duration();
      if (!d) return;
      const step = { ArrowRight: 5, ArrowLeft: -5, PageUp: 30, PageDown: -30 }[e.key];
      if (step) video.currentTime = Math.min(d, Math.max(0, video.currentTime + step));
      else if (e.key === "Home") video.currentTime = 0;
      else if (e.key === "End") video.currentTime = Math.max(0, d - 1);
      else return;
      e.preventDefault();
      e.stopPropagation();
    });

    /* ---------- Klavye kısayolları (sayfanın tamamında) ---------- */
    document.addEventListener("keydown", e => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target;
      // Yorum yazarken ya da arama yaparken kısayollar çalışmasın
      if (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      if (adShowing() || !errorScreen.hidden) return;
      if (e.key === "Escape" && pseudo) { setPseudo(false); return; }
      // Oynatıcı ekranda görünmüyorsa (ör. yorumları okurken) oklar ve boşluk sayfayı kaydırsın
      const r = box.getBoundingClientRect();
      if (!isFullscreen() && (r.bottom < 60 || r.top > window.innerHeight - 60)) return;

      const onButton = /^(BUTTON|A)$/.test(t.tagName);
      const k = e.key;
      const lower = k.length === 1 ? k.toLocaleLowerCase("tr") : k;

      if ((k === " " && !onButton) || lower === "k") { const starting = video.paused || video.ended; toggle(); flash(starting ? "Oynatılıyor" : "Duraklatıldı"); }
      else if (k === "ArrowLeft" || lower === "j") seekBy(-SEEK_STEP);
      else if (k === "ArrowRight" || lower === "l") seekBy(SEEK_STEP);
      else if (k === "ArrowUp" || k === "ArrowDown") {
        const base = video.muted ? 0 : video.volume;
        setVolume(base + (k === "ArrowUp" ? 0.05 : -0.05));
        flash("Ses %" + Math.round((video.muted ? 0 : video.volume) * 100));
      }
      else if (lower === "m") { toggleMute(); flash(video.muted ? "Ses kapalı" : "Ses açık"); }
      else if (lower === "f") toggleFullscreen();
      else if (lower === "c") toggleSubtitles();
      else if (k === ">" || k === ".") stepSpeed(1);
      else if (k === "<" || k === ",") stepSpeed(-1);
      else if (/^[0-9]$/.test(k) && duration()) { video.currentTime = duration() * Number(k) / 10; hideScreens(); }
      else return;

      e.preventDefault();
      wake();
    });

    renderTime();
    renderPlayState();
    renderVolume();
    renderSpeed();
    renderFullscreen();
    // Video zaten yükleniyorsa (src önceden verildiyse) animasyonu göster
    if (video.networkState === 2 && video.readyState < 1) setState("is-loading", true);

    // startSrc: birden fazla kalite varsa oynatıcının seçtiği dosya (watch.html bunu video.src yapar)
    return { video, play, toggle, showError, startSrc: currentQ ? currentQ.src : null };
  }

  return { mount };
})();
