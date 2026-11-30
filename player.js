// =====================================================================
// THE LAST FRAME — Özel medya oynatıcısı
// Saf HTML5 Video API ile yazılmıştır; dış kütüphane kullanılmaz.
//
// Kullanım (watch.html içinde):
//   TLFPlayer.mount(videoElemanı, { title: "Film adı" });
//
// Video elemanının bulunduğu kutuya (.video-box) kontroller, yükleme animasyonu,
// hata ekranı ve bitiş ekranı eklenir. JavaScript çalışmazsa video, tarayıcının
// standart oynatıcısıyla (controls) oynamaya devam eder.
//
// AŞAMA 1: oynat/duraklat, zaman çizelgesi, yükleme, hata ve bitiş ekranları.
// =====================================================================

const TLFPlayer = (() => {
  const BRAND = "THE LAST FRAME";
  const LOGO = "media/logo-256.webp";

  // Simgeler (sabit metin; kullanıcı verisi içermez)
  const ICON = {
    play:   '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M7 4.6v14.8L19.6 12z"/></svg>',
    pause:  '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M6.5 4.5h3.8v15H6.5zm7.2 0h3.8v15h-3.8z"/></svg>',
    replay: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 5V2L7 6l5 4V7a5 5 0 1 1-5 5H5a7 7 0 1 0 7-7z"/></svg>',
    back:   '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M20 11H7.8l5.6-5.6L12 4l-8 8 8 8 1.4-1.4L7.8 13H20z"/></svg>'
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

  function mount(video, opts = {}) {
    const box = video.parentElement;
    const title = opts.title || BRAND;

    box.classList.add("tlf-player", "is-paused");
    video.controls = false;
    video.removeAttribute("controls");
    video.setAttribute("tabindex", "-1");

    /* ---------- Arayüzü oluştur ---------- */
    const ui = document.createElement("div");
    ui.className = "tlf-ui";
    ui.innerHTML = `
      <div class="tlf-stage" aria-hidden="true"></div>

      <div class="tlf-loading" aria-hidden="true">
        <div class="tlf-spinner"><img src="${LOGO}" alt=""></div>
      </div>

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
          <span class="tlf-time"><b class="tlf-cur">0:00</b> / <span class="tlf-dur">0:00</span></span>
          <span class="tlf-spacer"></span>
          <span class="tlf-mark"><img src="${LOGO}" alt=""><span>${BRAND}</span></span>
        </div>
      </div>

      <div class="tlf-screen tlf-error" role="alert" hidden>
        <img src="${LOGO}" alt="">
        <p class="tlf-eyebrow">Oynatma hatası</p>
        <h3>Film şu an oynatılamıyor</h3>
        <p class="tlf-error-msg"></p>
        <div class="tlf-actions">
          <button type="button" class="tlf-action is-primary tlf-retry">${ICON.replay} Tekrar dene</button>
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
    video.after(...ui.children);

    const $ = sel => box.querySelector(sel);
    const stage = $(".tlf-stage");
    const bigPlay = $(".tlf-bigplay");
    const playBtn = $(".tlf-play");
    const timeline = $(".tlf-timeline");
    const buffered = $(".tlf-buffered");
    const progress = $(".tlf-progress");
    const thumb = $(".tlf-thumb");
    const tip = $(".tlf-tip");
    const curEl = $(".tlf-cur");
    const durEl = $(".tlf-dur");
    const errorScreen = $(".tlf-error");
    const endScreen = $(".tlf-end");

    $(".tlf-end-title").textContent = title;   // film adı her zaman metin olarak yazılır

    /* ---------- Durum yardımcıları ---------- */
    const setState = (name, on) => box.classList.toggle(name, on);
    const duration = () => (isFinite(video.duration) ? video.duration : 0);

    function play() {
      hideScreens();
      const p = video.play();
      if (p && p.catch) p.catch(() => {});      // tarayıcı engellerse sessizce bekle
    }
    function toggle() {
      if (video.paused || video.ended) play();
      else video.pause();
    }
    function hideScreens() {
      errorScreen.hidden = true;
      endScreen.hidden = true;
      setState("is-error", false);
      setState("is-ended", false);
    }

    function renderPlayState() {
      const playing = !video.paused && !video.ended;
      setState("is-playing", playing);
      setState("is-paused", !playing);
      playBtn.innerHTML = playing ? ICON.pause : ICON.play;
      playBtn.setAttribute("aria-label", playing ? "Duraklat" : "Oynat");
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
      setState("is-ended", true);
      endScreen.hidden = false;
      $(".tlf-replay").focus({ preventScroll: true });
    });

    video.addEventListener("error", () => {
      setState("is-loading", false);
      setState("is-error", true);
      $(".tlf-error-msg").textContent = errorText(video.error);
      errorScreen.hidden = false;
      renderPlayState();
    });

    /* ---------- Düğmeler ---------- */
    stage.addEventListener("click", toggle);
    bigPlay.addEventListener("click", play);
    playBtn.addEventListener("click", toggle);

    $(".tlf-replay").addEventListener("click", () => {
      video.currentTime = 0;
      play();
    });

    $(".tlf-retry").addEventListener("click", () => {
      const resumeAt = video.currentTime || 0;
      hideScreens();
      setState("is-loading", true);
      video.load();
      video.addEventListener("loadedmetadata", () => {
        if (resumeAt) video.currentTime = resumeAt;
        play();
      }, { once: true });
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

    renderTime();
    renderPlayState();
    // Video zaten yükleniyorsa (src önceden verildiyse) animasyonu göster
    if (video.networkState === 2 && video.readyState < 1) setState("is-loading", true);

    return { video, play, toggle };
  }

  return { mount };
})();
