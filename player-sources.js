// =====================================================================
// THE LAST FRAME — Video kaynakları
// Film adresine bakıp kaynağı algılar ve player.js'teki ortak kontrol paneline bağlar:
//
//   YouTube linki   → YouTube IFrame Player API   (YouTubeMedia)
//   .m3u8 (HLS)     → Safari: kendi desteği, diğerleri: HLS.js (attachHls)
//   .mp4 ve diğer   → HTML5 video
//   Vimeo / Dailymotion / archive.org sayfası → o sitenin kendi oynatıcısı (embed.js)
//
// YouTube kuralları (developers.google.com/youtube/terms/required-minimum-functionality):
//   • Oynatıcının ÜZERİNE hiçbir öğe konmaz; kontroller videonun altında durur.
//   • Reklamlar, YouTube logosu ve bağlantıları engellenmez.
//   • Oynatıcı en az 200×200 pikseldir ve film kendiliğinden başlamaz.
//   • Yalnızca belgelenmiş API işlevleri kullanılır; video indirilmez.
// =====================================================================

const MediaSources = (() => {
  const HLS_URL = "https://cdn.jsdelivr.net/npm/hls.js@1.5.20/dist/hls.min.js";
  const YT_API_URL = "https://www.youtube.com/iframe_api";
  const LOAD_TIMEOUT = 15000;
  const YT_CAPTION_KEY = "tlf_yt_caption";

  /* ---------- Kaynağı algıla ---------- */
  function detect(raw) {
    const embed = Embed.parse(raw);
    if (embed) return { type: embed.youtubeId ? "youtube" : "embed", embed };
    let url;
    try { url = new URL(String(raw || "").trim(), window.location.href); } catch (e) { return { type: "invalid" }; }
    if (!/^https?:$/.test(url.protocol)) return { type: "invalid" };
    // Tanınmayan YouTube adresi (kanal, arama, eksik kimlik) video dosyası sanılmasın
    if (/(^|\.)(youtube\.com|youtube-nocookie\.com|youtu\.be)$/i.test(url.hostname)) return { type: "invalid" };
    return { type: /\.m3u8$/i.test(url.pathname) ? "hls" : "file", src: url.href };
  }

  /* ---------- Dış betikleri yalnızca gerektiğinde yükle ---------- */
  function loadScript(url) {
    return new Promise((resolve, reject) => {
      const s = document.createElement("script");
      const timer = setTimeout(() => { s.remove(); reject(new Error("timeout")); }, LOAD_TIMEOUT);
      s.src = url;
      s.async = true;
      s.onload = () => { clearTimeout(timer); resolve(); };
      s.onerror = () => { clearTimeout(timer); s.remove(); reject(new Error("load")); };
      document.head.append(s);
    });
  }

  let ytApi = null;
  function loadYouTubeApi() {
    if (window.YT && window.YT.Player) return Promise.resolve(window.YT);
    if (!ytApi) {
      ytApi = new Promise((resolve, reject) => {
        const previous = window.onYouTubeIframeAPIReady;
        window.onYouTubeIframeAPIReady = () => {
          if (typeof previous === "function") previous();
          resolve(window.YT);
        };
        setTimeout(() => reject(new Error("timeout")), LOAD_TIMEOUT);
        loadScript(YT_API_URL).catch(reject);
      });
      ytApi.catch(() => { ytApi = null; });      // "Tekrar dene" yeniden yükleyebilsin
    }
    return ytApi;
  }

  /* ---------- YouTube ----------
     HTML5 <video> ile aynı özellik ve olayları sunar; böylece player.js iki kaynağı da
     aynı kodla yönetir. */
  function ytErrorText(code) {
    switch (code) {
      case 2: return "YouTube bağlantısı geçersiz görünüyor.";
      case 5: return "YouTube bu videoyu tarayıcında oynatamadı. Tekrar dene ya da başka bir tarayıcı kullan.";
      case 100: return "Bu video YouTube'dan kaldırılmış ya da gizlenmiş.";
      case 101:
      case 150: return "Video kaldırılmış olabilir ya da sahibi başka sitelerde oynatılmasına izin vermiyor.";
      case 153: return "YouTube bu sayfayı tanıyamadı. Gizlilik eklentisi kullanıyorsan bu site için kapatıp tekrar dene.";
      case "api": return "YouTube'a ulaşılamadı. İnternet bağlantını ya da reklam engelleyicini kontrol edip tekrar dene.";
      default: return "YouTube videosu oynatılamadı. Biraz sonra tekrar dene.";
    }
  }

  class YouTubeMedia extends EventTarget {
    constructor(host, { id, start = 0, title = "Film" }) {
      super();
      this.docked = true;                        // player.js: kontroller videonun altında dursun
      this.host = host;
      this.id = id;
      this.title = title;
      this.watchUrl = "https://www.youtube.com/watch?v=" + id;
      this.textTracks = Object.assign(new EventTarget(), { length: 0, [Symbol.iterator]: () => [][Symbol.iterator]() });
      // YouTube çalışma anında altyazı listesi vermez; dil yalnızca yüklenirken istenebilir
      this.captionChoices = [["", "YouTube ayarı"], ["tr", "Türkçe"], ["en", "İngilizce"]]
        .map(([code, label]) => ({ code, label }));
      this.caption = "";
      try {
        const saved = localStorage.getItem(YT_CAPTION_KEY) || "";
        if (this.captionChoices.some(c => c.code === saved)) this.caption = saved;
      } catch (e) {}

      this._start = start;
      this._state = -1;
      this._ready = false;
      this._wantPlay = false;
      this._seek = null;
      this._volume = 1;
      this._muted = false;
      this._rate = 1;
      this._duration = 0;
      this._run = 0;                             // eski oynatıcıdan geç gelen olayları ayırt eder
      this.error = null;
    }

    _emit(name) { this.dispatchEvent(new Event(name)); }
    _call(name, ...args) {
      try { if (this._ready && this._yt && this._yt[name]) return this._yt[name](...args); } catch (e) {}
      return undefined;
    }

    /* Yükle (ilk açılış, "Tekrar dene" ve altyazı dili değişimi) */
    async load({ start = this._start, autoplay = false } = {}) {
      const run = ++this._run;
      // Film sayfalarında çerçeve HTML'de hazır gelir (arama motorları görsün diye); ilk yüklemede o kullanılır
      let ready = run === 1 && !this.caption && !this._start ? this.host.querySelector("iframe[id]") : null;
      // Çerçeve yalnızca hazırlandığı alan adında API ile konuşur; başka adreste yeniden kurulur
      if (ready && new URL(ready.src).searchParams.get("origin") !== window.location.origin) ready = null;
      if (!ready) this._destroy();
      this._readyFrame = ready;
      this.error = null;
      this._start = Math.max(0, Math.floor(start));
      this._wantPlay = autoplay;
      this._emit("loadstart");

      let YT;
      try { YT = await loadYouTubeApi(); } catch (e) { if (run === this._run) this._fail("api"); return; }
      if (run !== this._run) return;

      const slot = ready || document.createElement("div");
      if (!ready) this.host.append(slot);
      const vars = {
        controls: 0, disablekb: 1, fs: 0, playsinline: 1, rel: 0, iv_load_policy: 3, hl: "tr",
        enablejsapi: 1, origin: window.location.origin
      };
      if (this._start) vars.start = this._start;
      if (this.caption) { vars.cc_load_policy = 1; vars.cc_lang_pref = this.caption; }

      this._yt = new YT.Player(slot, {
        ...(ready ? {} : {
          width: "100%",
          height: "100%",
          host: "https://www.youtube-nocookie.com",
          videoId: this.id,
          playerVars: vars
        }),
        events: {
          onReady: () => { if (run === this._run) this._onReady(); },
          onStateChange: e => { if (run === this._run) this._onState(e.data); },
          onPlaybackRateChange: e => { if (run === this._run) { this._rate = e.data; this._emit("ratechange"); } },
          onError: e => { if (run === this._run) this._fail(e.data); },
          onAutoplayBlocked: () => { if (run === this._run) this._blocked(); }
        }
      });
      const frame = this.host.querySelector("iframe");
      if (frame) {
        frame.title = this.title + " (YouTube)";
        frame.classList.add("embed-frame");
        frame.referrerPolicy = "strict-origin-when-cross-origin";
      }
      // Oynatıcı hiç hazır olmazsa sonsuza kadar bekletme
      this._readyTimer = setTimeout(() => { if (run === this._run && !this._ready) this._fail("api"); }, LOAD_TIMEOUT);
    }

    _destroy() {
      clearInterval(this._poll);
      clearTimeout(this._readyTimer);
      clearTimeout(this._playTimer);
      this._ready = false;
      this._state = -1;
      this._seek = null;
      try { if (this._yt) this._yt.destroy(); } catch (e) {}
      this._yt = null;
      this.host.querySelectorAll("iframe").forEach(f => f.remove());
      [...this.host.children].forEach(c => { if (!c.classList.contains("tlf-loading")) c.remove(); });
    }

    _fail(code) {
      // API'ye ulaşılamadı ama hazır çerçeve sayfada: filmi YouTube'un kendi kontrolleriyle oynat
      const frame = this._readyFrame;
      this._readyFrame = null;
      if (code === "api" && frame && frame.isConnected) {
        this._run++;
        clearTimeout(this._readyTimer);
        const url = new URL(frame.src);
        ["controls", "disablekb", "fs", "enablejsapi"].forEach(k => url.searchParams.delete(k));
        frame.src = url.href;
        this._emit("nativecontrols");
        return;
      }
      this._destroy();                           // hata ekranı YouTube oynatıcısının üstüne binmesin
      this._wantPlay = false;
      this.error = { code, message: ytErrorText(code), link: code === "api" ? "" : this.watchUrl };
      this._emit("error");
    }

    _blocked() {
      this._wantPlay = false;
      clearTimeout(this._playTimer);
      this._emit("pause");
      this._emit("canplay");
      this._emit("playblocked");
    }

    _onReady() {
      clearTimeout(this._readyTimer);
      this._ready = true;
      this._readyFrame = null;
      this._call("setVolume", Math.round(this._volume * 100));
      this._call(this._muted ? "mute" : "unMute");
      if (this._rate !== 1) this._call("setPlaybackRate", this._rate);
      this._duration = this._call("getDuration") || 0;
      this._emit("loadedmetadata");
      this._emit("canplay");
      this._poll = setInterval(() => this._tick(), 250);
      if (this._wantPlay) this.play();
    }

    _tick() {
      const d = this._call("getDuration") || 0;
      if (d !== this._duration) { this._duration = d; this._emit("durationchange"); }
      // Ses, YouTube tarafında değişmiş olabilir (kendi ayarımızın yerleşmesi için kısa süre bekle)
      const v = this._call("getVolume"), m = this._call("isMuted");
      if (typeof v === "number" && Date.now() - (this._volAt || 0) > 1000 &&
          (Math.abs(v / 100 - this._volume) > 0.011 || m !== this._muted)) {
        this._volume = v / 100;
        this._muted = !!m;
        this._emit("volumechange");
      }
      this._emit("timeupdate");
    }

    _onState(state) {
      const before = this._state;
      this._state = state;
      if (state === 1) {
        clearTimeout(this._playTimer);
        this._wantPlay = false;
        this._emit("play");
        this._emit("playing");
      } else if (state === 2) {
        this._wantPlay = false;
        this._emit("pause");
        this._emit("canplay");
      } else if (state === 3) {
        this._emit("waiting");
      } else if (state === 0) {
        this._wantPlay = false;
        this._emit("ended");
      } else if (state === 5 && before !== 5) {
        this._emit("canplay");
      }
    }

    play() {
      this._wantPlay = true;
      if (!this._ready) return;
      this._call("playVideo");
      // Bazı telefonlar ilk oynatmayı yalnızca videoya dokunulunca başlatır
      clearTimeout(this._playTimer);
      this._playTimer = setTimeout(() => {
        if (this._wantPlay && (this._state === -1 || this._state === 5)) this._emit("playblocked");
      }, 4000);
    }
    pause() { this._wantPlay = false; this._call("pauseVideo"); }

    get paused() { return this._state !== 1 && this._state !== 3; }
    get ended() { return this._state === 0; }
    get seeking() { return false; }
    get networkState() { return this._ready ? 1 : 2; }
    get readyState() { return this._ready ? 4 : 0; }
    get duration() { return this._duration || NaN; }

    get currentTime() {
      // Sarma komutundan hemen sonra YouTube bir süre eski zamanı bildirir
      if (this._seek && Date.now() - this._seek.at < 1200) return this._seek.t;
      return this._call("getCurrentTime") || (this._ready ? 0 : this._start);
    }
    set currentTime(t) {
      this._seek = { t, at: Date.now() };
      this._call("seekTo", t, true);
      this._emit("timeupdate");
    }

    get buffered() {
      const end = (this._call("getVideoLoadedFraction") || 0) * (this._duration || 0);
      return { length: end ? 1 : 0, start: () => 0, end: () => end };
    }

    get volume() { return this._volume; }
    set volume(v) {
      this._volume = v;
      this._volAt = Date.now();
      this._call("setVolume", Math.round(v * 100));
      this._emit("volumechange");
    }
    get muted() { return this._muted; }
    set muted(m) {
      this._muted = !!m;
      this._volAt = Date.now();
      this._call(m ? "mute" : "unMute");
      this._emit("volumechange");
    }

    get playbackRate() { return this._rate; }
    set playbackRate(r) {
      this._rate = r;
      this._call("setPlaybackRate", r);
      this._emit("ratechange");
    }

    // Belgelenmiş tek yol: oynatıcıyı istenen dille, kalınan yerden yeniden yüklemek
    setCaption(code) {
      if (code === this.caption) return;
      this.caption = code;
      try { localStorage.setItem(YT_CAPTION_KEY, code); } catch (e) {}
      this.load({ start: this.currentTime, autoplay: !this.paused });
    }
  }

  /* ---------- HLS (.m3u8) ----------
     onFatal({ code, message }) yalnızca kurtarılamayan hatalarda çağrılır.
     Geri dönen işlev yayını baştan yükler ("Tekrar dene" düğmesi için). */
  function attachHls(video, url, onFatal) {
    let hls = null;
    let run = 0;

    const nativeHls = () => !!video.canPlayType("application/vnd.apple.mpegurl");
    const isApple = /Apple/.test(navigator.vendor || "");

    async function start() {
      const mine = ++run;
      if (hls) { hls.destroy(); hls = null; }
      if (isApple && nativeHls()) { video.src = url; video.load(); return; }

      try { if (!window.Hls) await loadScript(HLS_URL); } catch (e) {}
      if (mine !== run) return;
      if (!window.Hls || !window.Hls.isSupported()) {
        if (nativeHls()) { video.src = url; video.load(); return; }
        return onFatal({ code: "hls", message: window.Hls
          ? "Tarayıcın bu yayın biçimini (HLS) desteklemiyor. Güncel bir tarayıcı dene."
          : "Oynatıcının bir parçası yüklenemedi. İnternet bağlantını kontrol edip tekrar dene." });
      }

      let networkTries = 0, mediaTries = 0;
      hls = new window.Hls({ capLevelToPlayerSize: true });   // kalite ekrana ve hıza göre kendiliğinden seçilir
      hls.on(window.Hls.Events.FRAG_LOADED, () => { networkTries = 0; });
      hls.on(window.Hls.Events.ERROR, (event, data) => {
        if (!data.fatal) return;
        const T = window.Hls.ErrorTypes;
        const manifest = /manifest/i.test(data.details || "");
        if (data.type === T.NETWORK_ERROR && !manifest && networkTries++ < 3) return hls.startLoad();
        if (data.type === T.MEDIA_ERROR && mediaTries++ < 2) return hls.recoverMediaError();
        hls.destroy();
        hls = null;
        onFatal({ code: "hls", message: data.type === T.NETWORK_ERROR
          ? "Yayına ulaşılamadı. Dosya taşınmış olabilir ya da bağlantında sorun var."
          : "Yayın çözümlenemedi. Dosya bozuk olabilir ya da tarayıcın bu biçimi desteklemiyor." });
      });
      hls.loadSource(url);
      hls.attachMedia(video);
    }

    start();
    return start;
  }

  return { detect, YouTubeMedia, attachHls };
})();
