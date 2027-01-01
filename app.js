
const grid = document.querySelector("#film-grid");
const search = document.querySelector("#search");
const count = document.querySelector("#count");
const empty = document.querySelector("#empty");

let activeFilter = "all";
let selectedFilm = null;

// Afişler: küçük ekranda küçük dosya, ekranda görünmeyenler sonra yüklenir (seo-olustur.py'deki poster_img ile aynı)
function posterAttrs(image, src, index) {
  image.width = 500;
  image.height = 750;
  if (index >= 4) image.loading = "lazy";
  else image.decoding = "sync";   // ilk sıradaki afişler kartla aynı anda çizilsin
  if (src.includes("image.tmdb.org/t/p/w500/")) {
    image.sizes = "(max-width: 580px) 46vw, (max-width: 900px) 30vw, 280px";
    image.srcset = `${src.replace("/w500/", "/w342/")} 342w, ${src} 500w`;
  }
}

// FİLM KATALOĞUNU OLUŞTUR
function render() {
  const q = search.value.trim().toLocaleLowerCase("tr");

  const list = films.filter(f =>
    (activeFilter === "all" || filmCategories(f).includes(activeFilter)) &&
    [f.title, f.director, filmCategories(f).join(" "), f.year]
      .join(" ")
      .toLocaleLowerCase("tr")
      .includes(q)
  );

  grid.innerHTML = "";

  list.forEach((f, index) => {
    const card = document.createElement("article");
    card.className = "film-card";

    const poster = document.createElement("div");
    poster.className = "poster";
    poster.style.setProperty("--c1", f.colors[0]);
    poster.style.setProperty("--c2", f.colors[1]);

    if (f.poster) {
      const image = document.createElement("img");
      posterAttrs(image, f.poster, index);
      image.src = f.poster;
      image.alt = f.title + " film afişi";

      image.onerror = () => image.remove();

      poster.append(image);
    }

    const year = document.createElement("span");
    year.className = "poster-year";
    year.textContent = f.year;

    const title = document.createElement("span");
    title.className = "poster-title";
    title.innerHTML = f.posterTitle;

    poster.append(year, title);

    const heading = document.createElement("h3");
    if (f.pageSlug) {
      // Google'ın film sayfasını bulabilmesi için gerçek bağlantı; tıklamada yine detay penceresi açılır
      const link = document.createElement("a");
      link.href = "film/" + f.pageSlug;
      link.textContent = f.title;
      link.addEventListener("click", (e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) { e.stopPropagation(); return; }   // yeni sekmede açma serbest
        e.preventDefault();
      });
      heading.append(link);
    } else {
      heading.textContent = f.title;
    }

    const small = document.createElement("small");
    small.textContent = f.director + " · " + f.category;

    card.append(poster, heading, small);

    card.addEventListener("click", () => openFilm(f));

    grid.append(card);
  });

  count.textContent = `${list.length} kayıt gösteriliyor`;
  empty.hidden = list.length > 0;
}

// FİLM DETAY EKRANI
function openFilm(f) {
  selectedFilm = f;

  document.querySelector("#dialog-title").textContent = f.title;

  document.querySelector("#dialog-meta").textContent =
    `${f.year} · ${f.director} · ${f.category}`;

  document.querySelector("#dialog-facts").textContent =
    `Süre: ${f.duration || "—"} · Ülke: ${f.country || "—"} · Dil: ${f.language || "—"}`;

  document.querySelector("#dialog-description").textContent =
    f.description;

  const video = document.querySelector("#film-player");
  const playerSection = document.querySelector("#player-section");
  const playerWrap = document.querySelector("#player-wrap");
  const note = document.querySelector("#player-note");
  const watchButton = document.querySelector("#watch-button");

  if (video.hlsInstance) {
    video.hlsInstance.destroy();
    video.hlsInstance = null;
  }

  video.pause();
  video.removeAttribute("src");
  video.load();

  playerSection.hidden = true;
  playerWrap.hidden = false;
  note.hidden = true;

  watchButton.disabled = !(f.hls || f.video);

  watchButton.textContent = (f.hls || f.video)
    ? "▶ ŞİMDİ İZLE"
    : "YAYIN HAZIR DEĞİL";

  updateFavButton();

  document.querySelector("#film-dialog").showModal();
}

// FAVORİ (LİSTEME EKLE) DÜĞMESİ
function updateFavButton() {
  const btn = document.querySelector("#fav-button");
  const on = !!selectedFilm && Auth.isFavorite(selectedFilm.id);
  btn.classList.toggle("on", on);
  btn.textContent = on ? "♥ LİSTEMDE" : "♡ LİSTEME EKLE";
}

document.querySelector("#fav-button").addEventListener("click", async () => {
  if (!selectedFilm) return;
  if (!Auth.current()) {
    window.location.href = "giris.html?next=arsiv.html";
    return;
  }
  try {
    await Auth.toggleFavorite(selectedFilm.id);
    updateFavButton();
  } catch (err) {
    alert("İşlem yapılamadı: " + err.message);
  }
});


/// ŞİMDİ İZLE DÜĞMESİ
document.querySelector("#watch-button").addEventListener("click", () => {
  const f = selectedFilm;

  if (!f || !f.video) {
    alert("Video dosyası bulunamadı.");
    return;
  }

  const videoPath = encodeURIComponent(f.video);
  const filmTitle = encodeURIComponent(f.title);
  const filmId = encodeURIComponent(f.id);

  window.location.href =
    `watch.html?video=${videoPath}&title=${filmTitle}&id=${filmId}`;
});


// DETAY EKRANINI KAPAT: çarpı işaretine ya da pencerenin dışındaki karanlık boşluğa dokununca
document.querySelector("#dialog-close").addEventListener("click", () => {
  document.querySelector("#film-dialog").close();
});

document.querySelector("#film-dialog").addEventListener("click", (e) => {
  const dialog = e.currentTarget;
  if (e.target !== dialog) return;   // pencerenin içine yapılan dokunuşlar kapatmaz
  const r = dialog.getBoundingClientRect();
  const outside = e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  if (outside) dialog.close();
});

// EKRAN KAPANINCA VİDEOYU DURDUR
document.querySelector("#film-dialog").addEventListener("close", () => {
  const video = document.querySelector("#film-player");

  video.pause();

  if (video.hlsInstance) {
    video.hlsInstance.destroy();
    video.hlsInstance = null;
  }

  video.removeAttribute("src");
  video.load();

  document.querySelector("#player-section").hidden = true;
  document.querySelector("#player-note").hidden = true;

  selectedFilm = null;
});

// ARAMA
search.addEventListener("input", render);

// KATEGORİ FİLTRELERİ (düğmeler kategori listesinden yeniden çizilebildiği için tıklama kutuda dinlenir)
const filterBox = document.querySelector(".filters");
filterBox.addEventListener("click", (e) => {
  const button = e.target.closest(".filter");
  if (!button) return;
  filterBox.querySelectorAll(".filter").forEach(item => item.classList.remove("active"));
  button.classList.add("active");
  activeFilter = button.dataset.filter;
  render();
});

// Veritabanındaki kategorilerden filtre düğmelerini oluştur (sıra ve adlar film ekleme aracından yönetilir)
function renderFilterButtons() {
  const used = new Set(films.flatMap(filmCategories));   // içinde film olmayan kategori düğme olarak görünmesin
  const buttons = [["all", "TÜMÜ"], ...categoryList.filter(c => used.has(c.name)).map(c => [c.name, c.name.toLocaleUpperCase("tr")])];
  if (!buttons.some(([value]) => value === activeFilter)) activeFilter = "all";
  filterBox.replaceChildren(...buttons.map(([value, text]) => {
    const b = document.createElement("button");
    b.className = "filter" + (value === activeFilter ? " active" : "");
    b.dataset.filter = value;
    b.textContent = text;
    return b;
  }));
}

// ALT BİLGİDEKİ YIL
document.querySelector("#year").textContent = new Date().getFullYear();

// DİĞER SAYFALARDAN GELEN ARAMA (?q=...) VE KATEGORİ (?filter=...)
const incomingParams = new URLSearchParams(window.location.search);
const incomingQuery = incomingParams.get("q");
if (incomingQuery) search.value = incomingQuery;

const incomingFilter = incomingParams.get("filter");
if (incomingFilter) {
  const match = [...document.querySelectorAll(".filter")]
    .find(b => b.dataset.filter === incomingFilter);
  if (match) {
    document.querySelectorAll(".filter").forEach(b => b.classList.remove("active"));
    match.classList.add("active");
    activeFilter = incomingFilter;
  }
}

// SAYFAYI BAŞLAT
// Kartlar sayfada hazır gelir; arama ya da filtre yoksa liste yüklenene kadar onlar kalır
const prerendered = grid.children.length > 0 && !incomingQuery && !incomingFilter;
if (!prerendered) render();
Promise.all([Auth.ready, loadRemoteFilms()]).then(() => {
  if (incomingFilter && categoryList.some(c => c.name === incomingFilter)) activeFilter = incomingFilter;
  renderFilterButtons();
  if (!prerendered || films.some(f => f.remote)) render();   // bağlantı kurulamazsa hazır kartlar kalsın
});
