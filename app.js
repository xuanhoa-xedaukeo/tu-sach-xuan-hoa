(function () {
  const books = Array.isArray(window.BOOKS_DATA) ? window.BOOKS_DATA : [];
  let activeTag = "ALL";
  let searchQuery = "";
  let sortBy = "featured";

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

  function normalize(str) {
    return (str || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d");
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
    }, 2400);
  }

  function initTheme() {
    const saved = localStorage.getItem("tu-sach-theme");
    const theme = saved || "light";
    document.documentElement.setAttribute("data-theme", theme);
    themeIcon.textContent = theme === "dark" ? "☀️" : "🌙";
  }

  themeToggle.addEventListener("click", () => {
    const cur = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", cur);
    localStorage.setItem("tu-sach-theme", cur);
    themeIcon.textContent = cur === "dark" ? "☀️" : "🌙";
  });

  function buildTags() {
    const tagSet = new Set();
    books.forEach((b) => (b.tags || []).forEach((t) => tagSet.add(t)));
    const tags = Array.from(tagSet).sort((a, b) => a.localeCompare(b, "vi"));

    tagBar.innerHTML = "";
    const allBtn = document.createElement("button");
    allBtn.type = "button";
    allBtn.className = "tag-pill" + (activeTag === "ALL" ? " active" : "");
    allBtn.textContent = `Tất cả (${books.length})`;
    allBtn.addEventListener("click", () => {
      activeTag = "ALL";
      buildTags();
      render();
    });
    tagBar.appendChild(allBtn);

    tags.forEach((t) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "tag-pill" + (activeTag === t ? " active" : "");
      btn.textContent = t;
      btn.addEventListener("click", () => {
        activeTag = activeTag === t ? "ALL" : t;
        buildTags();
        render();
      });
      tagBar.appendChild(btn);
    });
  }

  function getFilteredBooks() {
    const q = normalize(searchQuery.trim());
    let list = books.filter((b) => {
      if (activeTag !== "ALL" && !(b.tags || []).includes(activeTag)) return false;
      if (!q) return true;
      const haystack = normalize(
        [b.title, (b.authors || []).join(" "), b.publisher, (b.tags || []).join(" "), b.description].join(" ")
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

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function render() {
    const list = getFilteredBooks();
    resultCount.textContent = `Hiển thị ${list.length} / ${books.length} cuốn sách`;

    if (list.length === 0) {
      bookGrid.innerHTML = "";
      emptyState.hidden = false;
      return;
    }

    emptyState.hidden = true;
    bookGrid.innerHTML = list
      .map((b) => {
        const author = escapeHtml((b.authors || []).join(", "));
        const tagsHtml = (b.tags || [])
          .slice(0, 3)
          .map((t) => `<span class="mini-tag">${escapeHtml(t)}</span>`)
          .join("");
        return `
          <button type="button" class="book-card" data-id="${b.id}" aria-label="Xem chi tiết ${escapeHtml(b.title)}">
            <div class="cover-wrap">
              <img src="${escapeHtml(b.cover)}" alt="Bìa sách ${escapeHtml(b.title)}" loading="lazy" />
            </div>
            <div class="card-body">
              <h3 class="card-title">${escapeHtml(b.title)}</h3>
              <div class="card-author">${author}</div>
              <div class="card-rating">
                <span class="stars" aria-hidden="true">${renderStars(b.rating)}</span>
                <span class="rating-num">${b.rating}/5</span>
              </div>
              <div class="card-tags">${tagsHtml}</div>
            </div>
          </button>
        `;
      })
      .join("");

    bookGrid.querySelectorAll(".book-card").forEach((card) => {
      card.addEventListener("click", () => {
        const id = Number(card.getAttribute("data-id"));
        openModal(id);
      });
    });
  }

  function openModal(bookId) {
    const idx = books.findIndex((b) => b.id === bookId);
    if (idx === -1) return;
    const b = books[idx];
    const prevBook = books[(idx - 1 + books.length) % books.length];
    const nextBook = books[(idx + 1) % books.length];

    const tagsHtml = (b.tags || [])
      .map((t) => `<span class="detail-tag">${escapeHtml(t)}</span>`)
      .join("");

    modalBody.innerHTML = `
      <div class="detail-grid">
        <div class="detail-cover">
          <img src="${escapeHtml(b.cover)}" alt="Bìa sách ${escapeHtml(b.title)}" />
        </div>
        <div class="detail-info">
          <h2 id="modalTitle">${escapeHtml(b.title)}</h2>
          <p class="detail-author">${escapeHtml((b.authors || []).join(", "))}</p>
          <div class="detail-rating">
            <span class="stars">${renderStars(b.rating)}</span>
            <strong>${b.rating} / 5</strong>
          </div>
          <div class="detail-meta">
            <div><span>Nhà xuất bản</span><strong>${escapeHtml(b.publisher || "—")}</strong></div>
            <div><span>Ngày phát hành</span><strong>${formatDate(b.pubdate)}</strong></div>
            <div><span>Ngôn ngữ</span><strong>${escapeHtml(b.language || "Tiếng Việt")}</strong></div>
            <div><span>ISBN</span><strong>${escapeHtml(b.isbn || "—")}</strong></div>
          </div>
          <div class="detail-tags">${tagsHtml}</div>
          <div class="detail-desc">${b.description || "<p>Chưa có mô tả.</p>"}</div>
          <div class="detail-actions">
            <button type="button" class="btn-primary" id="copyBookLink">🔗 Sao chép link cuốn này</button>
            <button type="button" class="btn-secondary" id="prevBookBtn">← ${escapeHtml(prevBook.title)}</button>
            <button type="button" class="btn-secondary" id="nextBookBtn">${escapeHtml(nextBook.title)} →</button>
          </div>
        </div>
      </div>
    `;

    bookModal.hidden = false;
    document.body.classList.add("modal-open");
    history.replaceState(null, "", `#sach-${b.id}`);

    document.getElementById("copyBookLink").addEventListener("click", () => {
      const url = `${window.location.origin}${window.location.pathname}#sach-${b.id}`;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(() => showToast("Đã sao chép link cuốn sách!"));
      } else {
        showToast(url);
      }
    });
    document.getElementById("prevBookBtn").addEventListener("click", () => openModal(prevBook.id));
    document.getElementById("nextBookBtn").addEventListener("click", () => openModal(nextBook.id));
  }

  function closeModal() {
    bookModal.hidden = true;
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
    if (e.key === "Escape" && !bookModal.hidden) closeModal();
  });

  searchInput.addEventListener("input", (e) => {
    searchQuery = e.target.value;
    clearSearch.hidden = !searchQuery;
    render();
  });

  clearSearch.addEventListener("click", () => {
    searchQuery = "";
    searchInput.value = "";
    clearSearch.hidden = true;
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
  render();

  // Mo thang cuon sach neu co hash #sach-ID
  const match = window.location.hash.match(/^#sach-(\d+)$/);
  if (match) {
    openModal(Number(match[1]));
  }
})();
