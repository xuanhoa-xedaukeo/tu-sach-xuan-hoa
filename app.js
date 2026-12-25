(function () {
  const books = Array.isArray(window.BOOKS_DATA) ? window.BOOKS_DATA : [];
  let activeTag = "ALL";
  let searchQuery = "";
  let sortBy = "featured";

  // Trang thai sach noi (Web Speech API)
  const synth = window.speechSynthesis || null;
  let audioBook = null;
  let isPlaying = false;
  let isPaused = false;
  let playbackRate = 1.0;
  let currentUtterance = null;
  let currentModalBookId = null;
  let currentFlipPage = 0;
  let currentChapterIdx = 0;
  let autoNextBook = true;
  let speechSessionId = 0;
  let activePath = "";

  // Luu yeu thich & da doc tren trinh duyet nguoi xem
  const FAV_KEY = "tu-sach-favs-v1";
  const READ_KEY = "tu-sach-read-v1";
  const favSet = new Set(JSON.parse(localStorage.getItem(FAV_KEY) || "[]"));
  const readSet = new Set(JSON.parse(localStorage.getItem(READ_KEY) || "[]"));

  function saveUserState() {
    localStorage.setItem(FAV_KEY, JSON.stringify(Array.from(favSet)));
    localStorage.setItem(READ_KEY, JSON.stringify(Array.from(readSet)));
    updateProgressUI();
  }

  function updateProgressUI() {
    const progressText = document.getElementById("progressText");
    const favCountText = document.getElementById("favCountText");
    const progressFill = document.getElementById("progressFill");
    const pct = books.length ? Math.round((readSet.size / books.length) * 100) : 0;
    if (progressText) {
      progressText.innerHTML = `Tiến độ đọc của bạn: <strong>${readSet.size} / ${books.length}</strong> cuốn (${pct}%)`;
    }
    if (favCountText) {
      favCountText.innerHTML = `❤️ <strong>${favSet.size}</strong> yêu thích`;
    }
    if (progressFill) {
      progressFill.style.width = `${pct}%`;
    }
  }

  const PATH_IDS = {
    business: [1, 2, 4, 5, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63, 64, 65, 107],
    spiritual: [106, 114, 115, 116, 117, 118, 119, 120, 121, 122, 123, 124, 125, 126, 127, 128, 129, 130],
    beginner: [1, 2, 3, 4, 5, 29, 36, 38, 39, 40, 107],
  };

  function renderSpotlight(specificBook) {
    const spotEl = document.getElementById("spotlightCard");
    if (!spotEl || !books.length) return;
    let b = specificBook;
    if (!b) {
      const todayIdx = Math.floor(Date.now() / 86400000) % books.length;
      b = books[todayIdx];
    }
    const plain = stripHtml(b.description);
    const excerpt = plain.length > 210 ? plain.slice(0, 210).trim() + "…" : plain;
    spotEl.innerHTML = `
      <div class="spotlight-cover" id="spotCover" title="Bấm để lật mở 3D">
        <img src="${escapeHtml(b.cover)}" alt="Bìa sách ${escapeHtml(b.title)}" />
      </div>
      <div class="spotlight-info">
        <span class="spotlight-badge">✦ CUỐN SÁCH CỦA NGÀY</span>
        <h2>${escapeHtml(b.title)}</h2>
        <p class="spotlight-author">${escapeHtml((b.authors || []).join(", "))} • <span class="stars">${renderStars(b.rating)}</span> ${b.rating}/5</p>
        <p class="spotlight-excerpt">${escapeHtml(excerpt)}</p>
        <div class="spotlight-actions">
          <button type="button" class="btn-gold" id="spotOpenBtn">📖 Lật mở sách 3D</button>
          <button type="button" class="btn-navy" id="spotAudioBtn">🎧 Nghe Sách Nói</button>
          <button type="button" class="btn-outline" id="spotRandomBtn" style="color:#fae39c;border-color:rgba(243,210,122,0.4);background:rgba(255,255,255,0.08);">🎲 Hôm nay đọc gì?</button>
        </div>
      </div>
    `;
    document.getElementById("spotCover").addEventListener("click", () => openModal(b.id));
    document.getElementById("spotOpenBtn").addEventListener("click", () => openModal(b.id));
    document.getElementById("spotAudioBtn").addEventListener("click", () => {
      openModal(b.id, true);
      playBookAudio(b, 0);
    });
    document.getElementById("spotRandomBtn").addEventListener("click", () => {
      const rnd = books[Math.floor(Math.random() * books.length)];
      renderSpotlight(rnd);
      showToast(`🎲 Gợi ý hôm nay: ${rnd.title}`);
    });
  }

  const speeds = [0.85, 1.0, 1.25, 1.5];

  const bookGrid = document.getElementById("bookGrid");
  const tagBar = document.getElementById("tagBar");
  const searchInput = document.getElementById("searchInput");
  const clearSearch = document.getElementById("clearSearch");
  const sortSelect = document.getElementById("sortSelect");
  const resultCount = document.getElementById("resultCount");
  const emptyState = document.getElementById("emptyState");
  const resetFilters = document.getElementById("resetFilters");
  const bookModal = document.getElementById("bookModal");
  const modalBody = document.getElementById("modalBody");
  const modalClose = document.getElementById("modalClose");
  const themeToggle = document.getElementById("themeToggle");
  const themeIcon = document.getElementById("themeIcon");
  const toastEl = document.getElementById("toast");
  const randomAudioBtn = document.getElementById("randomAudioBtn");
  const statTotal = document.getElementById("statTotal");
  const statCategories = document.getElementById("statCategories");

  // Audio dock elements
  const audioDock = document.getElementById("audioDock");
  const dockCover = document.getElementById("dockCover");
  const dockTitle = document.getElementById("dockTitle");
  const dockAuthor = document.getElementById("dockAuthor");
  const dockEq = document.getElementById("dockEq");
  const dockPlayPause = document.getElementById("dockPlayPause");
  const dockSpeed = document.getElementById("dockSpeed");
  const dockAutoNext = document.getElementById("dockAutoNext");
  const dockOpenBook = document.getElementById("dockOpenBook");
  const dockStop = document.getElementById("dockStop");

  function normalize(str) {
    return (str || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d");
  }

  function stripHtml(html) {
    const tmp = document.createElement("div");
    tmp.innerHTML = html || "";
    return (tmp.textContent || tmp.innerText || "").replace(/\s+/g, " ").trim();
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function renderStars(rating) {
    const full = Math.floor(rating);
    const half = rating - full >= 0.5 ? 1 : 0;
    const empty = Math.max(0, 5 - full - half);
    return "★".repeat(full) + (half ? "★" : "") + "☆".repeat(empty);
  }

  function formatDate(iso) {
    if (!iso || iso.length < 10) return "—";
    const [y, m, d] = iso.slice(0, 10).split("-");
    return `${d}/${m}/${y}`;
  }

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => {
      toastEl.hidden = true;
    }, 2600);
  }

  // ===== SÁCH NÓI (VIETNAMESE WEB SPEECH) =====
  function pickVietnameseVoice() {
    if (!synth) return null;
    const voices = synth.getVoices() || [];
    return (
      voices.find((v) => v.lang && v.lang.toLowerCase().startsWith("vi-vn")) ||
      voices.find((v) => v.lang && v.lang.toLowerCase().startsWith("vi")) ||
      null
    );
  }

  function buildChapters(book) {
    const author = (book.authors || []).join(", ");
    const plain = stripHtml(book.description);
    const noteIdx = plain.indexOf("Ghi chú cảm nhận");
    const intro = noteIdx > 0 ? plain.slice(0, noteIdx).trim() : plain;
    const note = noteIdx > 0 ? plain.slice(noteIdx).trim() : "Một cuốn sách giá trị rất đáng để lắng nghe và suy ngẫm.";
    const tagsText = (book.tags || []).join(", ");
    return [
      {
        label: "Phần 1: Giới thiệu",
        text: `Cuốn sách ${book.title}, tác giả ${author}. ${intro}`,
      },
      {
        label: "Phần 2: Điểm nhấn",
        text: `Điểm nhấn của cuốn sách. Được đánh giá ${book.rating} trên 5 sao. Thuộc chủ đề: ${tagsText || "Tuyển chọn"}. Đây là cuốn sách phù hợp để bạn nghe khi thư giãn cuối ngày hoặc trên những chặng đường dài.`,
      },
      {
        label: "Phần 3: Cảm nhận",
        text: `${note}. Mỗi cuốn sách hay là một người bạn đồng hành tin cậy giúp mình vững tâm và sáng suốt hơn.`,
      },
      {
        label: "Phần 4: Xuất bản",
        text: `Thông tin xuất bản. Nhà xuất bản: ${book.publisher || "Đang cập nhật"}. Ngày phát hành: ${formatDate(book.pubdate)}. Cảm ơn bạn đã lắng nghe tại Tủ Sách Xuân Hoà Xe Đầu Kéo.`,
      },
    ];
  }

  function updateAudioUI() {
    if (audioBook) {
      audioDock.hidden = false;
      document.body.classList.add("audio-active");
      dockCover.src = audioBook.cover || "";
      dockTitle.textContent = audioBook.title;
      dockAuthor.textContent =
        isPlaying && !isPaused
          ? `Phần ${currentChapterIdx + 1}/4 • ${(audioBook.authors || []).join(", ")}`
          : `Đang tạm dừng • Phần ${currentChapterIdx + 1}/4`;
      dockPlayPause.textContent = isPlaying && !isPaused ? "⏸" : "▶";
      dockSpeed.textContent = `${playbackRate.toFixed(playbackRate === 1 || playbackRate === 1.5 ? 1 : 2)}x`;
      if (dockAutoNext) dockAutoNext.classList.toggle("is-active", autoNextBook);
      dockEq.classList.toggle("paused", !isPlaying || isPaused);
    } else {
      audioDock.hidden = true;
      document.body.classList.remove("audio-active");
    }

    document.querySelectorAll(".btn-card-audio").forEach((btn) => {
      const id = Number(btn.getAttribute("data-audio-id"));
      const active = audioBook && audioBook.id === id && isPlaying && !isPaused;
      btn.classList.toggle("playing", Boolean(active));
      btn.innerHTML = active ? "⏸ Đang đọc" : "🎧 Nghe";
    });

    const modalBtn = document.getElementById("modalAudioPlay");
    const modalStatus = document.getElementById("modalAudioStatus");
    const modalSpeedBtn = document.getElementById("modalAudioSpeed");
    if (modalBtn && currentModalBookId) {
      const thisActive = audioBook && audioBook.id === currentModalBookId && isPlaying && !isPaused;
      const thisPaused = audioBook && audioBook.id === currentModalBookId && isPaused;
      modalBtn.textContent = thisActive
        ? `⏸ Tạm dừng (Phần ${currentChapterIdx + 1}/4)`
        : thisPaused
        ? `▶ Tiếp tục (Phần ${currentChapterIdx + 1}/4)`
        : "▶ Nghe trọn 4 phần";
      if (modalStatus) {
        modalStatus.textContent = thisActive
          ? `🔊 Đang đọc Phần ${currentChapterIdx + 1}/4 (tự lật trang)`
          : thisPaused
          ? `⏸ Đã tạm dừng ở Phần ${currentChapterIdx + 1}/4`
          : "Tự động đọc liền mạch & lật trang 3D";
      }
      if (modalSpeedBtn) {
        modalSpeedBtn.textContent = `Tốc độ ${playbackRate}x`;
      }
      document.querySelectorAll(".chapter-btn").forEach((cbtn) => {
        const ci = Number(cbtn.getAttribute("data-chapter-idx"));
        cbtn.classList.toggle("active", Boolean(audioBook && audioBook.id === currentModalBookId && ci === currentChapterIdx));
      });
    }
  }

  function stopAudio() {
    speechSessionId++;
    if (synth) {
      try {
        synth.cancel();
      } catch (e) {}
    }
    currentUtterance = null;
    audioBook = null;
    isPlaying = false;
    isPaused = false;
    currentChapterIdx = 0;
    updateAudioUI();
  }

  function speakChapter(book, chapterIdx, mySession) {
    if (mySession !== speechSessionId) return;
    const chapters = buildChapters(book);
    if (chapterIdx >= chapters.length) {
      if (autoNextBook && books.length > 1) {
        const idx = books.findIndex((b) => b.id === book.id);
        const nextBook = books[(idx + 1) % books.length];
        showToast(`🔁 Tự chuyển sang: ${nextBook.title}`);
        if (currentModalBookId === book.id) {
          openModal(nextBook.id, true);
        }
        playBookAudio(nextBook, 0);
      } else {
        isPlaying = false;
        isPaused = false;
        updateAudioUI();
      }
      return;
    }

    currentChapterIdx = chapterIdx;
    // Tu dong lat trang sach 3D theo dung chuong dang doc
    if (currentModalBookId === book.id) {
      const flipBook = document.getElementById("flipBook");
      if (flipBook && !flipBook.classList.contains("is-open")) {
        flipBook.classList.add("is-open");
      }
      if (currentFlipPage !== chapterIdx) {
        const dir = chapterIdx > currentFlipPage ? "next" : "prev";
        currentFlipPage = chapterIdx;
        renderFlipPageContent(book, dir);
      }
    }

    const utter = new SpeechSynthesisUtterance(chapters[chapterIdx].text);
    utter.lang = "vi-VN";
    utter.rate = playbackRate;
    const viVoice = pickVietnameseVoice();
    if (viVoice) utter.voice = viVoice;

    utter.onend = () => {
      if (mySession !== speechSessionId) return;
      speakChapter(book, chapterIdx + 1, mySession);
    };
    utter.onerror = () => {
      if (mySession !== speechSessionId) return;
      isPlaying = false;
      isPaused = false;
      updateAudioUI();
    };

    currentUtterance = utter;
    synth.speak(utter);
    updateAudioUI();
  }

  function playBookAudio(book, startChapter = null) {
    if (!synth) {
      showToast("Trình duyệt chưa hỗ trợ giọng đọc tự động.");
      return;
    }

    if (startChapter === null && audioBook && audioBook.id === book.id && isPlaying) {
      if (isPaused) {
        synth.resume();
        isPaused = false;
      } else {
        synth.pause();
        isPaused = true;
      }
      updateAudioUI();
      return;
    }

    speechSessionId++;
    const mySession = speechSessionId;
    try {
      synth.cancel();
    } catch (e) {}

    audioBook = book;
    isPlaying = true;
    isPaused = false;
    const chap = startChapter !== null ? startChapter : 0;
    speakChapter(book, chap, mySession);
    showToast(`🎧 Đang phát Phần ${chap + 1}/4: ${book.title}`);
  }

  function cycleSpeed() {
    const idx = speeds.indexOf(playbackRate);
    playbackRate = speeds[(idx + 1) % speeds.length];
    if (audioBook && isPlaying) {
      const targetBook = audioBook;
      const chap = currentChapterIdx;
      playBookAudio(targetBook, chap);
    } else {
      updateAudioUI();
    }
  }

  if (synth && typeof synth.onvoiceschanged !== "undefined") {
    synth.onvoiceschanged = () => pickVietnameseVoice();
  }

  dockPlayPause.addEventListener("click", () => {
    if (audioBook) playBookAudio(audioBook);
  });
  dockSpeed.addEventListener("click", cycleSpeed);
  if (dockAutoNext) {
    dockAutoNext.classList.toggle("is-active", autoNextBook);
    dockAutoNext.addEventListener("click", () => {
      autoNextBook = !autoNextBook;
      dockAutoNext.classList.toggle("is-active", autoNextBook);
      showToast(autoNextBook ? "🔁 Đã bật tự chuyển cuốn tiếp theo" : "⏹ Đã tắt tự chuyển cuốn tiếp theo");
    });
  }
  dockOpenBook.addEventListener("click", () => {
    if (audioBook) openModal(audioBook.id);
  });
  dockStop.addEventListener("click", stopAudio);

  randomAudioBtn.addEventListener("click", () => {
    if (!books.length) return;
    const b = books[Math.floor(Math.random() * books.length)];
    openModal(b.id, true);
    playBookAudio(b);
  });

  // ===== THEME =====
  function initTheme() {
    const saved = localStorage.getItem("tu-sach-theme") || "light";
    document.documentElement.setAttribute("data-theme", saved);
    themeIcon.textContent = saved === "dark" ? "☀️" : "🌙";
  }

  themeToggle.addEventListener("click", () => {
    const cur = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", cur);
    localStorage.setItem("tu-sach-theme", cur);
    themeIcon.textContent = cur === "dark" ? "☀️" : "🌙";
  });

  // ===== TAGS & STATS =====
  function buildTags() {
    const tagCounts = new Map();
    books.forEach((b) =>
      (b.tags || []).forEach((t) => tagCounts.set(t, (tagCounts.get(t) || 0) + 1))
    );
    const tags = Array.from(tagCounts.keys()).sort((a, b) => a.localeCompare(b, "vi"));

    if (statTotal) statTotal.textContent = String(books.length);
    if (statCategories) statCategories.textContent = String(tags.length);

    tagBar.innerHTML = "";
    const specials = [
      { key: "ALL", label: `Tất cả (${books.length})` },
      { key: "__FAV__", label: `❤️ Yêu thích (${favSet.size})` },
      { key: "__READ__", label: `✅ Đã đọc (${readSet.size})` },
    ];
    specials.forEach((sp) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "tag-pill" + (activeTag === sp.key ? " active" : "");
      btn.textContent = sp.label;
      btn.addEventListener("click", () => {
        activeTag = sp.key;
        activePath = "";
        document.querySelectorAll(".path-card").forEach((c) => c.classList.remove("active"));
        buildTags();
        render();
      });
      tagBar.appendChild(btn);
    });

    tags.forEach((t) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "tag-pill" + (activeTag === t ? " active" : "");
      btn.textContent = `${t} (${tagCounts.get(t)})`;
      btn.addEventListener("click", () => {
        activeTag = activeTag === t ? "ALL" : t;
        activePath = "";
        document.querySelectorAll(".path-card").forEach((c) => c.classList.remove("active"));
        buildTags();
        render();
      });
      tagBar.appendChild(btn);
    });
  }

  function getFilteredBooks() {
    const q = normalize(searchQuery.trim());
    let list = books.filter((b) => {
      if (activePath === "business") {
        const isBiz = (b.tags || []).some((t) => ["Kinh doanh", "Tài chính cá nhân", "Lãnh đạo", "Chiến lược"].includes(t)) || PATH_IDS.business.includes(b.id);
        if (!isBiz) return false;
      } else if (activePath === "spiritual") {
        const isSpi = (b.tags || []).some((t) => ["Tâm linh & Tỉnh thức", "Triết học", "Sống khoẻ"].includes(t)) || PATH_IDS.spiritual.includes(b.id);
        if (!isSpi) return false;
      } else if (activePath === "beginner") {
        if (!PATH_IDS.beginner.includes(b.id)) return false;
      } else if (activeTag === "__FAV__") {
        if (!favSet.has(b.id)) return false;
      } else if (activeTag === "__READ__") {
        if (!readSet.has(b.id)) return false;
      } else if (activeTag !== "ALL" && !(b.tags || []).includes(activeTag)) {
        return false;
      }
      if (!q) return true;
      const haystack = normalize(
        [b.title, (b.authors || []).join(" "), b.publisher, (b.tags || []).join(" "), stripHtml(b.description)].join(" ")
      );
      return haystack.includes(q);
    });

    list = list.slice();
    if (sortBy === "rating") {
      list.sort((a, b) => b.rating - a.rating || a.title.localeCompare(b.title, "vi"));
    } else if (sortBy === "newest") {
      list.sort((a, b) => (b.pubdate || "").localeCompare(a.pubdate || ""));
    } else if (sortBy === "title") {
      list.sort((a, b) => a.title.localeCompare(b.title, "vi"));
    } else {
      list.sort((a, b) => a.id - b.id);
    }
    return list;
  }

  function render() {
    const list = getFilteredBooks();
    resultCount.innerHTML = `Hiển thị <strong>${list.length} / ${books.length}</strong> cuốn sách`;

    if (list.length === 0) {
      bookGrid.innerHTML = "";
      emptyState.hidden = false;
      return;
    }

    emptyState.hidden = true;
    bookGrid.innerHTML = list
      .map((b, i) => {
        const author = escapeHtml((b.authors || []).join(", "));
        const tagsHtml = (b.tags || [])
          .slice(0, 2)
          .map((t) => `<span class="mini-tag">${escapeHtml(t)}</span>`)
          .join("");
        const delay = Math.min(i * 18, 280);
        const isThisPlaying = audioBook && audioBook.id === b.id && isPlaying && !isPaused;
        const isFav = favSet.has(b.id);
        const isRead = readSet.has(b.id);
        return `
          <article class="book-card" style="animation-delay:${delay}ms">
            <div class="card-quick-badges">
              <button type="button" class="badge-toggle-btn${isFav ? " is-fav" : ""}" data-fav-id="${b.id}" title="Lưu yêu thích">${isFav ? "♥" : "♡"}</button>
              <button type="button" class="badge-toggle-btn${isRead ? " is-read" : ""}" data-read-id="${b.id}" title="Đánh dấu đã đọc">${isRead ? "✓" : "○"}</button>
            </div>
            <button type="button" class="card-cover-btn" data-id="${b.id}" aria-label="Lật mở sách ${escapeHtml(b.title)}">
              <div class="cover-3d-wrap">
                <img src="${escapeHtml(b.cover)}" alt="Bìa sách ${escapeHtml(b.title)}" loading="lazy" />
              </div>
              <span class="cover-hover-badge">📖 Lật trang 3D</span>
            </button>
            <div class="card-body">
              <h3 class="card-title" data-id="${b.id}">${escapeHtml(b.title)}</h3>
              <div class="card-author">${author}</div>
              <div class="card-rating">
                <span class="stars" aria-hidden="true">${renderStars(b.rating)}</span>
                <span class="rating-num">${b.rating}/5</span>
              </div>
              <div class="card-tags">${tagsHtml}</div>
              <div class="card-footer-actions">
                <button type="button" class="btn-card-read" data-id="${b.id}">📖 Mở sách</button>
                <button type="button" class="btn-card-audio${isThisPlaying ? " playing" : ""}" data-audio-id="${b.id}">${isThisPlaying ? "⏸ Đang đọc" : "🎧 Nghe"}</button>
              </div>
            </div>
          </article>
        `;
      })
      .join("");

    bookGrid.querySelectorAll("[data-id]").forEach((el) => {
      el.addEventListener("click", () => {
        openModal(Number(el.getAttribute("data-id")));
      });
    });

    bookGrid.querySelectorAll("[data-audio-id]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const id = Number(btn.getAttribute("data-audio-id"));
        const book = books.find((x) => x.id === id);
        if (book) playBookAudio(book);
      });
    });

    bookGrid.querySelectorAll("[data-fav-id]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const id = Number(btn.getAttribute("data-fav-id"));
        if (favSet.has(id)) {
          favSet.delete(id);
          showToast("Đã bỏ khỏi Yêu thích");
        } else {
          favSet.add(id);
          showToast("❤️ Đã lưu vào Yêu thích");
        }
        saveUserState();
        buildTags();
        render();
      });
    });

    bookGrid.querySelectorAll("[data-read-id]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const id = Number(btn.getAttribute("data-read-id"));
        if (readSet.has(id)) {
          readSet.delete(id);
          showToast("Đã bỏ đánh dấu Đã đọc");
        } else {
          readSet.add(id);
          showToast("✅ Đã đánh dấu hoàn thành cuốn sách!");
        }
        saveUserState();
        buildTags();
        render();
      });
    });
  }

  // ===== MODAL LẬT TRANG SÁCH 3D =====
  function getFlipPages(book) {
    const plain = stripHtml(book.description);
    const noteIdx = plain.indexOf("Ghi chú cảm nhận");
    const intro = noteIdx > 0 ? plain.slice(0, noteIdx).trim() : plain;
    const note = noteIdx > 0 ? plain.slice(noteIdx).trim() : "Một cuốn sách giá trị rất đáng để đọc và suy ngẫm.";
    return [
      {
        kicker: "Trang 1 • Giới thiệu",
        title: book.title,
        text: `<p>${escapeHtml(intro)}</p>`,
      },
      {
        kicker: "Trang 2 • Đánh giá",
        title: "Điểm nhấn cuốn sách",
        text: `<p style="font-size:1.15rem;color:#c9972c;letter-spacing:2px;margin:0 0 8px;">${renderStars(book.rating)} <strong style="font-size:0.95rem;color:#162032;">${book.rating}/5</strong></p>
               <p><strong>Chủ đề nổi bật:</strong> ${escapeHtml((book.tags || []).join(" • "))}</p>
               <p>Rất phù hợp để đọc thư giãn cuối ngày hoặc nghe <strong>Sách Nói</strong> khi đang di chuyển.</p>`,
      },
      {
        kicker: "Trang 3 • Cảm nhận",
        title: "XUÂN HOÀ XE ĐẦU KÉO",
        text: `<p style="font-style:italic;border-left:3px solid #c9972c;padding-left:10px;">${escapeHtml(note)}</p>
               <p>Mỗi cuốn sách hay là một người bạn đồng hành tin cậy trên những chặng đường dài.</p>`,
      },
      {
        kicker: "Trang 4 • Xuất bản",
        title: "Thông tin chi tiết",
        text: `<p><strong>Tác giả:</strong> ${escapeHtml((book.authors || []).join(", "))}<br/>
               <strong>Nhà xuất bản:</strong> ${escapeHtml(book.publisher || "—")}<br/>
               <strong>Phát hành:</strong> ${formatDate(book.pubdate)}<br/>
               <strong>Ngôn ngữ:</strong> ${escapeHtml(book.language || "Tiếng Việt")}<br/>
               <strong>Mã sách:</strong> #${book.id}</p>`,
      },
    ];
  }

  function renderFlipPageContent(book, direction) {
    const pages = getFlipPages(book);
    const p = pages[currentFlipPage];
    const pageEl = document.getElementById("insidePageArea");
    const leafEl = document.getElementById("flipLeafAnim");
    const pillEl = document.getElementById("viewerPagePill");
    const prevBtn = document.getElementById("prevFlipPage");
    const nextBtn = document.getElementById("nextFlipPage");
    if (!pageEl) return;

    if (leafEl && direction) {
      leafEl.classList.remove("turn-next", "turn-prev");
      void leafEl.offsetWidth;
      leafEl.classList.add(direction === "prev" ? "turn-prev" : "turn-next");
    }

    pageEl.classList.remove("page-turn-indicator");
    void pageEl.offsetWidth;
    pageEl.classList.add("page-turn-indicator");
    pageEl.innerHTML = `
      <div class="inside-page-kicker">${p.kicker}</div>
      <h4 class="inside-page-title">${escapeHtml(p.title)}</h4>
      <div class="inside-page-text">${p.text}</div>
      <div class="inside-page-footer">
        <span>Trang ${currentFlipPage + 1} / ${pages.length}</span>
        <span>XUÂN HOÀ</span>
      </div>
    `;

    if (pillEl) pillEl.textContent = `Trang ${currentFlipPage + 1} / ${pages.length}`;
    if (prevBtn) prevBtn.disabled = currentFlipPage === 0;
    if (nextBtn) nextBtn.disabled = currentFlipPage === pages.length - 1;
    document.querySelectorAll(".viewer-dot").forEach((dot, i) => {
      dot.classList.toggle("active", i === currentFlipPage);
    });
  }

  function openModal(bookId, autoOpenCover = true) {
    const idx = books.findIndex((b) => b.id === bookId);
    if (idx === -1) return;
    const b = books[idx];
    const pages = getFlipPages(b);
    currentModalBookId = b.id;
    currentFlipPage = 0;

    const prevBook = books[(idx - 1 + books.length) % books.length];
    const nextBook = books[(idx + 1) % books.length];
    const tagsHtml = (b.tags || [])
      .map((t) => `<span class="detail-tag">${escapeHtml(t)}</span>`)
      .join("");
    const dotsHtml = pages
      .map((_, i) => `<button type="button" class="viewer-dot${i === 0 ? " active" : ""}" data-page-idx="${i}" aria-label="Trang ${i + 1}"></button>`)
      .join("");

    const modalCardEl = bookModal.querySelector(".modal-card");
    if (modalCardEl) modalCardEl.classList.remove("is-zoomed");

    const chapters = buildChapters(b);
    const chaptersHtml = chapters
      .map((ch, i) => `<button type="button" class="chapter-btn" data-chapter-idx="${i}">▶ ${escapeHtml(ch.label)}</button>`)
      .join("");
    const ytSearchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(
      `${b.title} ${(b.authors || []).join(" ")} sách nói full`
    )}`;
    const mp3Html = b.audioUrl
      ? `<audio class="audio-mp3-player" controls preload="none" src="${escapeHtml(b.audioUrl)}"></audio>`
      : "";
    const ytEmbedHtml = b.youtubeEmbed
      ? `<div class="audio-embed-wrap"><iframe src="${escapeHtml(b.youtubeEmbed)}" allowfullscreen loading="lazy"></iframe></div>`
      : "";

    modalBody.innerHTML = `
      <div class="modal-layout">
        <div class="flip-stage">
          <div class="flip-book" id="flipBook" title="Bấm để lật mở hoặc gấp bìa sách">
            <div class="flip-pages-inside" id="insidePageArea"></div>
            <div class="flip-leaf-anim" id="flipLeafAnim" aria-hidden="true"></div>
            <div class="flip-cover">
              <div class="flip-face flip-front">
                <img src="${escapeHtml(b.cover)}" alt="Bìa sách ${escapeHtml(b.title)}" />
              </div>
              <div class="flip-face flip-back">
                <span style="font-size:1.5rem;">✦</span>
                <p class="flip-back-quote">“Đọc một trang sách hay hôm nay, mở ra một chân trời mới ngày mai.”</p>
                <small style="letter-spacing:0.12em;font-weight:700;">XUÂN HOÀ XE ĐẦU KÉO</small>
              </div>
            </div>
          </div>

          <div class="viewer-toolbar">
            <div class="viewer-nav-row">
              <button type="button" class="viewer-nav-btn" id="prevFlipPage" title="Lật về trang trước">◀ Trước</button>
              <span class="viewer-page-pill" id="viewerPagePill">Trang 1 / ${pages.length}</span>
              <button type="button" class="viewer-nav-btn" id="nextFlipPage" title="Lật sang trang sau">Sau ▶</button>
            </div>
            <div class="viewer-dots">${dotsHtml}</div>
            <div class="viewer-extra-row">
              <button type="button" class="viewer-nav-btn" id="toggleFlipCover">📖 Lật mở bìa</button>
              <button type="button" class="viewer-nav-btn" id="toggleTilt3D" title="Xoay 3D trưng bày sách">↺ Xoay 3D</button>
              <button type="button" class="viewer-nav-btn" id="toggleZoomBook" title="Phóng to sách để đọc rõ hơn">🔍 Phóng to</button>
            </div>
            <div class="viewer-kbd-hint">Mẹo: Bấm vào bìa sách hoặc phím ← / → để lật trang</div>
          </div>
        </div>

        <div class="detail-info">
          <h2 id="modalTitle">${escapeHtml(b.title)}</h2>
          <p class="detail-author">${escapeHtml((b.authors || []).join(", "))}</p>
          <div class="detail-rating">
            <span class="stars">${renderStars(b.rating)}</span>
            <strong>${b.rating} / 5</strong>
          </div>

          <div class="audiobook-box">
            <div class="audiobook-head">
              <strong>🎧 SÁCH NÓI TRỌN BỘ</strong>
              <span class="audiobook-status" id="modalAudioStatus">Tự động đọc liền mạch &amp; lật trang 3D</span>
            </div>
            <div class="audiobook-controls">
              <button type="button" class="btn-gold" id="modalAudioPlay">▶ Nghe trọn 4 phần</button>
              <button type="button" class="audio-speed-btn" id="modalAudioSpeed">Tốc độ ${playbackRate}x</button>
              <button type="button" class="audio-speed-btn" id="modalAudioStop">⏹ Dừng</button>
            </div>
            <div class="audio-chapters">${chaptersHtml}</div>
            ${mp3Html}
            ${ytEmbedHtml}
            <div class="audio-external-row">
              <a class="btn-youtube-search" href="${ytSearchUrl}" target="_blank" rel="noopener noreferrer">▶ Tìm sách nói full trên YouTube</a>
            </div>
          </div>

          <div class="detail-meta">
            <div><span>Nhà xuất bản</span><strong>${escapeHtml(b.publisher || "—")}</strong></div>
            <div><span>Ngày phát hành</span><strong>${formatDate(b.pubdate)}</strong></div>
            <div><span>Ngôn ngữ</span><strong>${escapeHtml(b.language || "Tiếng Việt")}</strong></div>
          </div>

          <div class="detail-tags">${tagsHtml}</div>
          <div class="detail-desc">${b.description || "<p>Chưa có mô tả.</p>"}</div>

          <div class="detail-actions">
            <button type="button" class="btn-navy" id="copyBookLink">🔗 Sao chép link</button>
            <button type="button" class="share-btn share-fb" id="modalShareFb">📘 Facebook</button>
            <button type="button" class="share-btn share-zalo" id="modalShareZalo">💬 Zalo</button>
            <button type="button" class="btn-outline" id="prevBookBtn">← ${escapeHtml(prevBook.title)}</button>
            <button type="button" class="btn-outline" id="nextBookBtn">${escapeHtml(nextBook.title)} →</button>
          </div>
        </div>
      </div>
    `;

    renderFlipPageContent(b, null);
    updateAudioUI();

    bookModal.hidden = false;
    document.body.classList.add("modal-open");
    history.replaceState(null, "", `#sach-${b.id}`);

    const flipBook = document.getElementById("flipBook");
    const toggleBtn = document.getElementById("toggleFlipCover");
    const prevPageBtn = document.getElementById("prevFlipPage");
    const nextPageBtn = document.getElementById("nextFlipPage");
    const tiltBtn = document.getElementById("toggleTilt3D");
    const zoomBtn = document.getElementById("toggleZoomBook");

    function setOpenState(open) {
      flipBook.classList.remove("is-tilted");
      if (tiltBtn) tiltBtn.classList.remove("is-active");
      flipBook.classList.toggle("is-open", open);
      toggleBtn.textContent = open ? "📕 Gấp bìa" : "📖 Lật mở bìa";
    }

    flipBook.addEventListener("click", () => setOpenState(!flipBook.classList.contains("is-open")));
    toggleBtn.addEventListener("click", () => setOpenState(!flipBook.classList.contains("is-open")));

    prevPageBtn.addEventListener("click", () => {
      if (!flipBook.classList.contains("is-open")) {
        setOpenState(true);
        return;
      }
      if (currentFlipPage > 0) {
        currentFlipPage--;
        renderFlipPageContent(b, "prev");
      }
    });

    nextPageBtn.addEventListener("click", () => {
      if (!flipBook.classList.contains("is-open")) {
        setOpenState(true);
        return;
      }
      if (currentFlipPage < pages.length - 1) {
        currentFlipPage++;
        renderFlipPageContent(b, "next");
      }
    });

    document.querySelectorAll(".viewer-dot").forEach((dot) => {
      dot.addEventListener("click", () => {
        const targetIdx = Number(dot.getAttribute("data-page-idx"));
        if (!flipBook.classList.contains("is-open")) setOpenState(true);
        if (targetIdx === currentFlipPage) return;
        const dir = targetIdx > currentFlipPage ? "next" : "prev";
        currentFlipPage = targetIdx;
        renderFlipPageContent(b, dir);
      });
    });

    tiltBtn.addEventListener("click", () => {
      const active = !flipBook.classList.contains("is-tilted");
      if (active) {
        flipBook.classList.remove("is-open");
        toggleBtn.textContent = "📖 Lật mở bìa";
      }
      flipBook.classList.toggle("is-tilted", active);
      tiltBtn.classList.toggle("is-active", active);
    });

    zoomBtn.addEventListener("click", () => {
      if (!modalCardEl) return;
      const zoomed = modalCardEl.classList.toggle("is-zoomed");
      zoomBtn.classList.toggle("is-active", zoomed);
      zoomBtn.textContent = zoomed ? "🗗 Thu nhỏ" : "🔍 Phóng to";
    });

    if (autoOpenCover) {
      setTimeout(() => {
        if (currentModalBookId === b.id) setOpenState(true);
      }, 360);
    }

    document.getElementById("modalAudioPlay").addEventListener("click", () => playBookAudio(b));
    document.getElementById("modalAudioSpeed").addEventListener("click", cycleSpeed);
    document.getElementById("modalAudioStop").addEventListener("click", stopAudio);
    document.querySelectorAll(".chapter-btn").forEach((cbtn) => {
      cbtn.addEventListener("click", () => {
        const ci = Number(cbtn.getAttribute("data-chapter-idx"));
        playBookAudio(b, ci);
      });
    });

    document.getElementById("copyBookLink").addEventListener("click", () => {
      const url = `${window.location.origin}${window.location.pathname}#sach-${b.id}`;
      copyShareText(`📚 ${b.title} — ${(b.authors || []).join(", ")}\nXem sách 3D & nghe Sách Nói tại Tủ Sách XUÂN HOÀ XE ĐẦU KÉO:\n${url}`);
    });
    document.getElementById("modalShareFb").addEventListener("click", () => {
      const url = `${window.location.origin}${window.location.pathname}#sach-${b.id}`;
      shareToFacebook(url, b.title);
    });
    document.getElementById("modalShareZalo").addEventListener("click", () => {
      const url = `${window.location.origin}${window.location.pathname}#sach-${b.id}`;
      shareToZalo(url, `📚 ${b.title} — Tủ Sách XUÂN HOÀ XE ĐẦU KÉO`);
    });
    document.getElementById("prevBookBtn").addEventListener("click", () => openModal(prevBook.id));
    document.getElementById("nextBookBtn").addEventListener("click", () => openModal(nextBook.id));
  }

  function closeModal() {
    bookModal.hidden = true;
    currentModalBookId = null;
    document.body.classList.remove("modal-open");
    if (window.location.hash.startsWith("#sach-")) {
      history.replaceState(null, "", window.location.pathname + window.location.search);
    }
  }

  modalClose.addEventListener("click", closeModal);
  bookModal.addEventListener("click", (e) => {
    if (e.target === bookModal) closeModal();
  });
  document.addEventListener("keydown", (e) => {
    if (bookModal.hidden) return;
    if (e.key === "Escape") {
      closeModal();
    } else if (e.key === "ArrowRight") {
      const nextBtn = document.getElementById("nextFlipPage");
      if (nextBtn) nextBtn.click();
    } else if (e.key === "ArrowLeft") {
      const prevBtn = document.getElementById("prevFlipPage");
      if (prevBtn) prevBtn.click();
    }
  });

  const searchForm = document.getElementById("searchForm");
  const searchDropdown = document.getElementById("searchDropdown");

  function renderSearchDropdown() {
    if (!searchDropdown) return;
    const q = normalize(searchQuery.trim());
    if (!q) {
      searchDropdown.hidden = true;
      searchDropdown.innerHTML = "";
      return;
    }
    const matches = books
      .filter((b) => {
        const hay = normalize([b.title, (b.authors || []).join(" "), b.publisher, (b.tags || []).join(" ")].join(" "));
        return hay.includes(q);
      })
      .slice(0, 6);

    if (!matches.length) {
      searchDropdown.innerHTML = `<div class="search-dd-empty">Không thấy sách khớp “${escapeHtml(searchQuery)}”</div>`;
      searchDropdown.hidden = false;
      return;
    }

    searchDropdown.innerHTML = matches
      .map(
        (b) => `
        <button type="button" class="search-dd-item" data-dd-id="${b.id}">
          <img src="${escapeHtml(b.cover)}" alt="" />
          <div>
            <strong>${escapeHtml(b.title)}</strong>
            <small>${escapeHtml((b.authors || []).join(", "))} • ${b.rating}/5 ★</small>
          </div>
        </button>`
      )
      .join("");
    searchDropdown.hidden = false;
    searchDropdown.querySelectorAll("[data-dd-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = Number(btn.getAttribute("data-dd-id"));
        searchDropdown.hidden = true;
        openModal(id, true);
      });
    });
  }

  function runFullSearchAndScroll() {
    searchQuery = searchInput.value;
    clearSearch.hidden = !searchQuery;
    if (searchQuery.trim()) {
      activeTag = "ALL";
      activePath = "";
      document.querySelectorAll(".path-card").forEach((c) => c.classList.remove("active"));
      buildTags();
    }
    if (searchDropdown) searchDropdown.hidden = true;
    render();
    const meta = document.querySelector(".catalog-meta");
    if (meta) meta.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  if (searchForm) {
    searchForm.addEventListener("submit", (e) => {
      e.preventDefault();
      runFullSearchAndScroll();
    });
  }

  searchInput.addEventListener("input", (e) => {
    searchQuery = e.target.value;
    clearSearch.hidden = !searchQuery;
    renderSearchDropdown();
    render();
  });

  searchInput.addEventListener("focus", () => {
    if (searchQuery.trim()) renderSearchDropdown();
  });

  document.addEventListener("click", (e) => {
    if (searchDropdown && searchForm && !searchForm.contains(e.target)) {
      searchDropdown.hidden = true;
    }
  });

  clearSearch.addEventListener("click", () => {
    searchQuery = "";
    searchInput.value = "";
    clearSearch.hidden = true;
    if (searchDropdown) searchDropdown.hidden = true;
    searchInput.focus();
    render();
  });

  sortSelect.addEventListener("change", (e) => {
    sortBy = e.target.value;
    render();
  });

  resetFilters.addEventListener("click", () => {
    activeTag = "ALL";
    searchQuery = "";
    searchInput.value = "";
    clearSearch.hidden = true;
    sortBy = "featured";
    sortSelect.value = "featured";
    buildTags();
    render();
  });

  initTheme();
  buildTags();
  updateProgressUI();
  renderSpotlight();
  render();

  // Su kien chon Lo trinh doc
  document.querySelectorAll(".path-card").forEach((card) => {
    card.addEventListener("click", () => {
      const p = card.getAttribute("data-path");
      activePath = activePath === p ? "" : p;
      activeTag = "ALL";
      document.querySelectorAll(".path-card").forEach((c) => c.classList.toggle("active", c.getAttribute("data-path") === activePath));
      buildTags();
      render();
      if (activePath) {
        const meta = document.querySelector(".catalog-meta");
        if (meta) meta.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    });
  });

  const match = window.location.hash.match(/^#sach-(\d+)$/);
  if (match) {
    openModal(Number(match[1]));
  }

  // ===== v900: CHIA SẺ ZALO / FACEBOOK =====
  function copyShareText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => showToast("Đã sao chép link & lời giới thiệu để dán vào Zalo/Facebook!"));
    } else {
      showToast("Hãy sao chép đường link trên thanh trình duyệt nhé!");
    }
  }

  function shareToFacebook(url, title) {
    if (navigator.share) {
      navigator.share({ title, text: title, url }).catch(() => {
        window.open(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`, "_blank", "noopener");
      });
      return;
    }
    window.open(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`, "_blank", "noopener");
  }

  function shareToZalo(url, text) {
    if (navigator.share) {
      navigator.share({ title: text, text, url }).catch(() => {
        copyShareText(`${text}\n${url}`);
        window.open(`https://zalo.me/share?url=${encodeURIComponent(url)}`, "_blank", "noopener");
      });
      return;
    }
    copyShareText(`${text}\n${url}`);
    window.open(`https://zalo.me/share?url=${encodeURIComponent(url)}`, "_blank", "noopener");
  }

  const siteUrl = () => `${window.location.origin}${window.location.pathname}`;
  const backToTop = document.getElementById("backToTop");
  if (backToTop) {
    window.addEventListener("scroll", () => {
      backToTop.classList.toggle("show", window.scrollY > 360);
    }, { passive: true });
    backToTop.addEventListener("click", () => {
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  }
  const shareFbSite = document.getElementById("shareFbSite");
  const shareZaloSite = document.getElementById("shareZaloSite");
  const shareCopySite = document.getElementById("shareCopySite");
  if (shareFbSite) shareFbSite.addEventListener("click", () => shareToFacebook(siteUrl(), "Tủ Sách & Giới Thiệu Sách — XUÂN HOÀ XE ĐẦU KÉO"));
  if (shareZaloSite) shareZaloSite.addEventListener("click", () => shareToZalo(siteUrl(), `📚 Mời cả nhóm ghé Tủ Sách & Sách Nói (${books.length} cuốn) — XUÂN HOÀ XE ĐẦU KÉO:`));
  if (shareCopySite) shareCopySite.addEventListener("click", () => copyShareText(`📚 Tủ Sách & Giới Thiệu Sách — XUÂN HOÀ XE ĐẦU KÉO (${books.length} cuốn, lật trang 3D & Sách Nói miễn phí):\n${siteUrl()}`));

  // ===== v900: TRỢ LÝ AI TƯ VẤN SÁCH =====
  const aiFab = document.getElementById("aiFab");
  const aiPanel = document.getElementById("aiPanel");
  const aiClose = document.getElementById("aiClose");
  const aiMessages = document.getElementById("aiMessages");
  const aiForm = document.getElementById("aiForm");
  const aiInput = document.getElementById("aiInput");
  let aiGreeted = false;

  const AI_STOP = new Set(["sach", "cuon", "cho", "toi", "minh", "ban", "voi", "cua", "ve", "la", "co", "khong", "hay", "nhat", "mot", "nhung", "cac", "giup", "muon", "tim", "goi", "y", "tu", "van", "doc", "nghe", "de", "va", "trong", "na", "nao", "gi", "the", "a", "oi"]);

  function addAiMessage(role, html) {
    if (!aiMessages) return;
    const div = document.createElement("div");
    div.className = `ai-msg ${role === "user" ? "ai-msg-user" : "ai-msg-bot"}`;
    div.innerHTML = html;
    aiMessages.appendChild(div);
    aiMessages.scrollTop = aiMessages.scrollHeight;

    div.querySelectorAll("[data-ai-open]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = Number(btn.getAttribute("data-ai-open"));
        openModal(id, true);
      });
    });
  }

  function answerAiQuery(query) {
    const qNorm = normalize(query);
    if (!qNorm) return;

    // 1. Truong hop hoi tom tat cuon sach cu the
    if (qNorm.includes("tom tat") || qNorm.includes("noi dung")) {
      const cleaned = qNorm.replace(/tom tat|noi dung|sach|cuon|ve/g, "").trim();
      const hit = books.find((b) => cleaned && normalize(b.title).includes(cleaned));
      if (hit) {
        const plain = stripHtml(hit.description);
        addAiMessage(
          "bot",
          `<strong>📖 ${escapeHtml(hit.title)}</strong> (${escapeHtml((hit.authors || []).join(", "))})<br/>${escapeHtml(plain.slice(0, 340))}${plain.length > 340 ? "…" : ""}<div class="ai-book-list"><button type="button" class="ai-book-item" data-ai-open="${hit.id}"><img src="${escapeHtml(hit.cover)}" alt=""/><div><strong>Mở sách 3D &amp; Nghe Sách Nói</strong><small>${hit.rating}/5 ★ • ${escapeHtml((hit.tags || []).slice(0, 2).join(", "))}</small></div></button></div>`
        );
        return;
      }
    }

    // 2. Truong hop hoi goi y ngau nhien
    if (qNorm.includes("ngau nhien") || (qNorm.includes("goi y") && qNorm.includes("hay nhat"))) {
      const top = books.filter((b) => b.rating >= 5);
      const pool = top.length ? top : books;
      const picks = [];
      while (picks.length < Math.min(3, pool.length)) {
        const cand = pool[Math.floor(Math.random() * pool.length)];
        if (!picks.some((x) => x.id === cand.id)) picks.push(cand);
      }
      renderAiBookRecs("Mình gợi ý 3 cuốn rất đáng đọc hôm nay:", picks);
      return;
    }

    // 3. Mo rong tu khoa theo ngu nghia thuong gap
    let expanded = qNorm;
    if (/tien|giau|tai chinh|dau tu|tiet kiem|von/.test(qNorm)) expanded += " tai chinh kinh doanh tien giau dau tu";
    if (/ngu|met|suc khoe|benh|an uong|khoe/.test(qNorm)) expanded += " song khoe suc khoe ngu enzyme";
    if (/lo au|buon|binh an|stress|cang thang|chua lanh|tam linh|thien|tinh thuc/.test(qNorm)) expanded += " tam linh tinh thuc binh an hien tai hieu ve trai tim lo au";
    if (/van tai|xe|lai|lam an|khach hang|dam phan|ban hang|lanh dao|kinh doanh/.test(qNorm)) expanded += " kinh doanh lanh dao dam phan thuyet phuc giao tiep tu huyet cam xuc";
    if (/thoi quen|ky luat|tap trung|hieu suat|tri hoan/.test(qNorm)) expanded += " thoi quen ky luat tap trung hieu suat phat trien ban than";
    if (/giao tiep|ung xu|an noi|quan he/.test(qNorm)) expanded += " giao tiep dac nhan tam thuyet phuc tu huyet cam xuc";

    const tokens = expanded.split(/[^a-z0-9]+/).filter((w) => w.length >= 2 && !AI_STOP.has(w));
    const scored = books
      .map((b) => {
        const hay = normalize([b.title, (b.authors || []).join(" "), (b.tags || []).join(" "), stripHtml(b.description)].join(" "));
        const titleNorm = normalize(b.title);
        let score = 0;
        tokens.forEach((tk) => {
          if (titleNorm.includes(tk)) score += 6;
          if (hay.includes(tk)) score += 2;
        });
        if (b.rating >= 5) score += 0.5;
        return { book: b, score };
      })
      .filter((x) => x.score > 1)
      .sort((a, b) => b.score - a.score || b.book.rating - a.book.rating)
      .slice(0, 4)
      .map((x) => x.book);

    if (scored.length) {
      renderAiBookRecs(`Mình tìm được <strong>${scored.length} cuốn phù hợp nhất</strong> với nhu cầu của bạn:`, scored);
    } else {
      const fallback = books.slice(0, 3);
      renderAiBookRecs("Chưa thấy từ khóa khớp chính xác, bạn thử tham khảo 3 cuốn nổi bật này nhé:", fallback);
    }
  }

  function renderAiBookRecs(introHtml, list) {
    const items = list
      .map(
        (b) => `
        <button type="button" class="ai-book-item" data-ai-open="${b.id}">
          <img src="${escapeHtml(b.cover)}" alt="" />
          <div>
            <strong>${escapeHtml(b.title)}</strong>
            <small>${escapeHtml((b.authors || []).join(", "))} • ${b.rating}/5 ★</small>
          </div>
        </button>`
      )
      .join("");
    addAiMessage("bot", `${introHtml}<div class="ai-book-list">${items}</div>`);
  }

  function openAiPanel() {
    if (!aiPanel) return;
    aiPanel.hidden = false;
    if (!aiGreeted) {
      aiGreeted = true;
      addAiMessage(
        "bot",
        "Xin chào! 👋 Mình là <strong>Trợ Lý Sách Xuân Hoà</strong>.<br/>Bạn đang muốn tìm sách về chủ đề gì? (ví dụ: <em>quản lý tiền, ngủ ngon, giao tiếp, sống bình an</em> — hoặc bấm nhanh các nút gợi ý bên dưới nhé!)"
      );
    }
    if (aiInput) aiInput.focus();
  }

  if (aiFab) {
    aiFab.addEventListener("click", () => {
      if (aiPanel.hidden) openAiPanel();
      else aiPanel.hidden = true;
    });
  }
  if (aiClose) aiClose.addEventListener("click", () => (aiPanel.hidden = true));
  if (aiForm) {
    aiForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const q = aiInput.value.trim();
      if (!q) return;
      addAiMessage("user", escapeHtml(q));
      aiInput.value = "";
      setTimeout(() => answerAiQuery(q), 220);
    });
  }
  document.querySelectorAll(".ai-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      const q = chip.getAttribute("data-q");
      addAiMessage("user", escapeHtml(q));
      setTimeout(() => answerAiQuery(q), 200);
    });
  });
})();
