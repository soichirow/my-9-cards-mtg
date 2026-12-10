(function () {
  "use strict";

  var MAX_CARDS = 9;
  var MAX_RESULTS = 30;
  var API_BASE = "https://api.scryfall.com";

  // ── i18n ──
  var defaultLang = {
    slotChange: function (n) { return "スロット " + n + " を変更"; },
    slotAdd: function (n) { return "スロット " + n + " にカードを追加"; },
    versionsOf: function (name) { return name + " のバージョン"; },
    loadingVersions: "バージョンを取得中...",
    fetchError: "取得エラー",
    versionsCount: function (n) { return n + "件のバージョン"; },
    networkError: function (msg) { return "通信エラー: " + msg; },
    canPickMore: function (remaining, count) { return "あと" + remaining + "枚選べます（" + count + "枚でもシェア可能）"; },
    allSelected: "9枚揃いました！",
    select: "選択",
    change: "変更",
    altVer: "他Ver",
    remove: "解除",
    confirmNew: "現在の選択をクリアして新しく作りますか？",
    confirmClear: "すべてのカードをクリアしますか？",
    noResults: "検索結果がありません",
    add: "追加",
    verOpen: "▲ 他Ver",
    verClosed: "▼ 他Ver",
    verLoading: "読込中",
    verNone: "バージョンなし",
    enterQuery: "検索クエリを入力してください",
    searching: "検索中...",
    showingOf: function (shown, total) { return total + "件中 " + shown + "件を表示"; },
    showMore: function (shown, total) { return "さらに表示（" + shown + " / " + total + "）"; },
    loading: "読み込み中...",
    loadError: "読み込みエラー。タップで再試行",
    sourceLink: "リンク",
    sourceLocal: "前回の作業",
    restoringFrom: function (src) { return src + "からカードを復元中..."; },
    restoredPartial: function (ok, fail) { return ok + "枚を復元（" + fail + "枚は取得できませんでした）"; },
    restoredAll: function (n) { return n + "枚を復元しました"; },
    restoreError: function (msg) { return "復元通信エラー: " + msg; },
    linkCopied: "リンクをコピーしました！",
    copyFailed: "コピーに失敗しました。URLを手動でコピーしてください。",
    shareText: function (url) { return "私を作ったマジック9枚\n#私を作ったマジック9枚 #My9MTGCards\n" + url; },
    imageTitle: "私を作ったマジック9枚",
    generating: "生成中...",
    shared: "共有しました！",
    sharedWithImage: "画像とURLを共有しました！",
    imageCopiedForPost: "画像をコピーしました！投稿欄で Ctrl+V / Cmd+V で貼り付けできます",
    imageSavedForPost: "画像を保存しました！投稿欄に添付してシェアしてください",
    openPostComposer: "投稿画面を開く",
    imageSaved: "画像を保存しました！",
    imageError: function (msg) { return "画像の生成に失敗しました: " + msg; },
    saveAsImage: "画像で保存",
    searchError: function (msg) { return "検索エラー: " + msg; },
    selectedLabel: "選択済み",
    langFilterLabel: "日本語・英語以外のカードも表示"
  };

  var CONFIG = (typeof window.SITE_CONFIG === "object" && window.SITE_CONFIG) ? window.SITE_CONFIG : {};
  var THEME_NAME = CONFIG.theme || "classic";
  var DOWNLOAD_FILENAME = CONFIG.downloadFilename || "my-9-cards.png";
  var RELEASE_YEAR = CONFIG.releaseYear || "";

  var T = Object.assign({}, defaultLang, (typeof window.SITE_LANG === "object" && window.SITE_LANG) ? window.SITE_LANG : {});

  // ── Analytics (GA4) ──
  function track(eventName, params) {
    if (typeof window.trackEvent !== "function") return;
    var lang = (document.documentElement.lang === "en") ? "en" : "ja";
    var payload = Object.assign({ lang: lang, theme: THEME_NAME }, params || {});
    window.trackEvent(eventName, payload);
  }

  // ── Share Log ──
  var GAS_ENDPOINT = "https://script.google.com/macros/s/AKfycbxgt89hM12PZMQRsIzySr_FpQ16DIo0PAz69256fZQZKy_kHaqlOCCf8kVlY1FAqsxiEw/exec";
  var lastLogKey = "";
  var lastLogTime = 0;
  var LOG_DEDUP_MS = 10000; // 同一内容は10秒以内に再送しない

  function logShare(platform) {
    var cards = selected.filter(Boolean).map(function (card) {
      return getDisplayName(card);
    });
    track("share_cards", {
      method: platform,
      card_count: cards.length
    });
    if (!GAS_ENDPOINT) return;
    var baseLang = (document.documentElement.lang === "en") ? "en" : "ja";
    var lang = (THEME_NAME && THEME_NAME !== "classic") ? (baseLang + "-" + THEME_NAME) : baseLang;
    var url = buildShareUrl();
    var key = platform + "|" + lang + "|" + cards.join(",");
    var now = Date.now();
    if (key === lastLogKey && now - lastLogTime < LOG_DEDUP_MS) return;
    lastLogKey = key;
    lastLogTime = now;
    var body = JSON.stringify({ lang: lang, platform: platform, cards: cards, url: url });
    try {
      fetch(GAS_ENDPOINT, {
        method: "POST",
        body: body
      }).catch(function () { /* ログ送信失敗は無視 */ });
    } catch (e) { /* ignore */ }
  }

  // ── State ──
  var selected = new Array(MAX_CARDS).fill(null);
  var activeSlotIndex = -1;
  var isViewingShared = false; // 共有URLからの閲覧中はlocalStorage保存しない

  // URL params を renderGrid→updateUrl が消す前に退避
  var initialSearch = location.search;

  // ── DOM refs ──
  var gridEl = document.getElementById("grid");
  var countLabel = document.getElementById("countLabel");
  var newBtn = document.getElementById("newBtn");
  var clearBtn = document.getElementById("clearBtn");
  var copyBtn = document.getElementById("copyBtn");
  var tweetBtn = document.getElementById("tweetBtn");
  var bskyBtn = document.getElementById("bskyBtn");
  var redditBtn = document.getElementById("redditBtn");
  var saveImgBtn = document.getElementById("saveImgBtn");
  var warnEl = document.getElementById("warn");
  var restoreStatusEl = document.getElementById("restoreStatus");

  var modalOverlay = document.getElementById("modalOverlay");
  var modalTitle = document.getElementById("modalTitle");
  var modalClose = document.getElementById("modalClose");
  var searchInput = document.getElementById("searchInput");
  var searchBtn = document.getElementById("searchBtn");
  var allLangCheck = document.getElementById("allLangCheck");
  var yearFilterCheck = document.getElementById("yearFilterCheck");
  var statusEl = document.getElementById("status");
  var resultsEl = document.getElementById("results");

  // ════════════════════════════════════════
  //  Helpers
  // ════════════════════════════════════════

  function getImageUrl(card) {
    if (card.image_uris && card.image_uris.normal) return card.image_uris.normal;
    if (card.card_faces && card.card_faces[0] && card.card_faces[0].image_uris) {
      return card.card_faces[0].image_uris.normal;
    }
    return null;
  }

  function getDisplayName(card) {
    if (card.printed_name) return card.printed_name;
    if (card.card_faces && card.card_faces[0] && card.card_faces[0].printed_name) {
      return card.card_faces[0].printed_name;
    }
    return card.name;
  }

  function setStatus(msg, isError) {
    statusEl.textContent = msg;
    statusEl.className = "modal-status" + (isError ? " error" : "");
  }

  function setRestoreStatus(msg, isError) {
    restoreStatusEl.textContent = msg;
    restoreStatusEl.className = "restore-status" + (isError ? " error" : "");
  }

  function filledCount() {
    return selected.filter(Boolean).length;
  }

  // ════════════════════════════════════════
  //  URL / Share
  // ════════════════════════════════════════

  // カードを "set:collector_number:lang" 形式でエンコード
  function encodeCard(card) {
    return card.set + ":" + card.collector_number + ":" + card.lang;
  }

  function buildShareUrl() {
    var url = new URL(location.href.split("?")[0]);
    var codes = selected.filter(Boolean).map(encodeCard);
    if (codes.length > 0) {
      url.searchParams.set("c", codes.join(","));
    }
    return url.toString();
  }

  var STORAGE_KEY = CONFIG.storageKey || "my9cards_ids";

  function updateUrl() {
    history.replaceState(null, "", buildShareUrl());
    // 共有URL閲覧中はlocalStorageを上書きしない
    if (isViewingShared) return;
    var codes = selected.filter(Boolean).map(encodeCard);
    try {
      if (codes.length > 0) {
        localStorage.setItem(STORAGE_KEY, codes.join(","));
      } else {
        localStorage.removeItem(STORAGE_KEY);
      }
    } catch (e) { /* storage unavailable */ }
  }

  // ════════════════════════════════════════
  //  Modal
  // ════════════════════════════════════════

  function openModal(index) {
    activeSlotIndex = index;
    var card = selected[index];
    if (card) {
      modalTitle.textContent = T.slotChange(index + 1);
    } else {
      modalTitle.textContent = T.slotAdd(index + 1);
    }
    modalOverlay.classList.add("open");
    searchInput.value = "";
    statusEl.textContent = "";
    resultsEl.innerHTML = "";
    searchInput.focus();
  }

  function closeModal() {
    activeSlotIndex = -1;
    modalOverlay.classList.remove("open");
  }

  async function openVersionModal(index) {
    var card = selected[index];
    if (!card || !card.prints_search_uri) return;

    activeSlotIndex = index;
    modalTitle.textContent = T.versionsOf(getDisplayName(card));
    modalOverlay.classList.add("open");
    searchInput.value = "";
    statusEl.textContent = "";
    resultsEl.innerHTML = '<div class="loading"><span class="spinner"></span>' + T.loadingVersions + '</div>';

    try {
      var resp = await fetch(card.prints_search_uri + "&include_multilingual=true");
      if (!resp.ok) {
        setStatus(T.fetchError, true);
        resultsEl.innerHTML = "";
        return;
      }
      var data = await resp.json();
      var versions = data.data || [];
      if (!allLangCheck.checked) {
        versions = versions.filter(function (v) { return v.lang === "ja" || v.lang === "en"; });
      }
      setStatus(T.versionsCount(versions.length));
      renderResults(versions);
    } catch (err) {
      setStatus(T.networkError(err.message), true);
      resultsEl.innerHTML = "";
    }
  }

  // ════════════════════════════════════════
  //  3×3 Grid
  // ════════════════════════════════════════

  var dragSourceIndex = -1;
  var didDrag = false;

  function renderGrid() {
    gridEl.innerHTML = "";

    for (var i = 0; i < MAX_CARDS; i++) {
      var slot = document.createElement("div");
      slot.className = "grid-slot";

      if (selected[i]) {
        renderFilledSlot(slot, i);
      } else {
        renderEmptySlot(slot, i);
      }
      gridEl.appendChild(slot);
    }

    // UI state
    var count = filledCount();
    countLabel.textContent = count;
    clearBtn.disabled = count === 0;
    copyBtn.disabled = count === 0;
    tweetBtn.disabled = count === 0;
    bskyBtn.disabled = count === 0;
    redditBtn.disabled = count === 0;
    saveImgBtn.disabled = count === 0;

    if (count > 0 && count < MAX_CARDS) {
      warnEl.textContent = T.canPickMore(MAX_CARDS - count, count);
    } else if (count === MAX_CARDS) {
      warnEl.textContent = T.allSelected;
    } else {
      warnEl.textContent = "";
    }

    updateUrl();
  }

  function renderEmptySlot(slot, index) {
    slot.className += " empty";

    var numBadge = document.createElement("div");
    numBadge.className = "slot-number";
    numBadge.textContent = index + 1;
    slot.appendChild(numBadge);

    var label = document.createElement("span");
    label.className = "slot-label";
    label.textContent = T.select;
    slot.appendChild(label);

    slot.addEventListener("click", function () {
      openModal(index);
    });
  }

  function renderFilledSlot(slot, index) {
    var card = selected[index];
    var imgUrl = getImageUrl(card);

    slot.className += " filled";
    slot.draggable = true;
    slot.dataset.index = index;

    if (imgUrl) {
      var img = document.createElement("img");
      img.src = imgUrl;
      img.alt = getDisplayName(card);
      img.loading = "lazy";
      slot.appendChild(img);
    } else {
      var placeholder = document.createElement("div");
      placeholder.style.cssText = "width:100%;height:100%;display:flex;align-items:center;justify-content:center;font-size:0.7rem;padding:8px;text-align:center;color:#64748b;";
      placeholder.textContent = getDisplayName(card);
      slot.appendChild(placeholder);
    }

    // Number badge
    var numBadge = document.createElement("div");
    numBadge.className = "slot-number";
    numBadge.textContent = index + 1;
    slot.appendChild(numBadge);

    // Hover overlay
    var overlay = document.createElement("div");
    overlay.className = "card-hover";

    var changeBtn = document.createElement("button");
    changeBtn.className = "card-hover-btn change";
    changeBtn.textContent = T.change;
    changeBtn.addEventListener("click", function (e) {
      e.stopPropagation();
      openModal(index);
    });

    var verBtn = document.createElement("button");
    verBtn.className = "card-hover-btn version";
    verBtn.textContent = T.altVer;
    verBtn.addEventListener("click", function (e) {
      e.stopPropagation();
      openVersionModal(index);
    });

    var removeBtn = document.createElement("button");
    removeBtn.className = "card-hover-btn remove";
    removeBtn.textContent = T.remove;
    removeBtn.addEventListener("click", function (e) {
      e.stopPropagation();
      removeCard(index);
    });

    overlay.appendChild(changeBtn);
    overlay.appendChild(verBtn);
    overlay.appendChild(removeBtn);
    slot.appendChild(overlay);

    // Touch: tap to show/hide overlay on mobile
    slot.addEventListener("click", function (e) {
      if (didDrag) { didDrag = false; return; }
      // Toggle overlay on touch devices
      var allOverlays = gridEl.querySelectorAll(".card-hover.active");
      allOverlays.forEach(function (o) {
        if (o !== overlay) o.classList.remove("active");
      });
      overlay.classList.toggle("active");
    });

    attachDragEvents(slot, index);
  }

  function attachDragEvents(slot, index) {
    slot.addEventListener("dragstart", function (e) {
      dragSourceIndex = index;
      didDrag = false;
      this.classList.add("dragging");
      e.dataTransfer.effectAllowed = "move";
    });

    slot.addEventListener("dragend", function () {
      this.classList.remove("dragging");
      dragSourceIndex = -1;
    });

    slot.addEventListener("dragover", function (e) {
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      if (dragSourceIndex !== -1 && dragSourceIndex !== index) {
        this.classList.add("drag-over");
      }
    });

    slot.addEventListener("dragleave", function () {
      this.classList.remove("drag-over");
    });

    slot.addEventListener("drop", function (e) {
      e.preventDefault();
      this.classList.remove("drag-over");
      if (dragSourceIndex !== -1 && dragSourceIndex !== index) {
        var temp = selected[dragSourceIndex];
        selected[dragSourceIndex] = selected[index];
        selected[index] = temp;
        didDrag = true;
        renderGrid();
      }
    });
  }

  // Touch drag support for mobile
  var touchSourceIndex = -1;
  var touchClone = null;
  var touchStartX = 0;
  var touchStartY = 0;
  var touchMoved = false;

  gridEl.addEventListener("touchstart", function (e) {
    var slot = e.target.closest(".grid-slot.filled");
    if (!slot) return;
    touchSourceIndex = parseInt(slot.dataset.index);
    touchMoved = false;
    var touch = e.touches[0];
    touchStartX = touch.clientX;
    touchStartY = touch.clientY;
  }, { passive: true });

  gridEl.addEventListener("touchmove", function (e) {
    if (touchSourceIndex === -1) return;
    var touch = e.touches[0];
    var dx = touch.clientX - touchStartX;
    var dy = touch.clientY - touchStartY;

    if (!touchMoved && Math.abs(dx) + Math.abs(dy) > 10) {
      touchMoved = true;
      // Create drag clone
      var sourceSlot = gridEl.children[touchSourceIndex];
      touchClone = sourceSlot.cloneNode(true);
      touchClone.style.cssText = "position:fixed;pointer-events:none;opacity:0.7;z-index:200;width:" + sourceSlot.offsetWidth + "px;height:" + sourceSlot.offsetHeight + "px;";
      document.body.appendChild(touchClone);
      sourceSlot.classList.add("dragging");
    }

    if (touchMoved && touchClone) {
      e.preventDefault();
      touchClone.style.left = (touch.clientX - touchClone.offsetWidth / 2) + "px";
      touchClone.style.top = (touch.clientY - touchClone.offsetHeight / 2) + "px";

      // Highlight drop target
      Array.from(gridEl.children).forEach(function (s) { s.classList.remove("drag-over"); });
      var target = document.elementFromPoint(touch.clientX, touch.clientY);
      var targetSlot = target && target.closest(".grid-slot");
      if (targetSlot && targetSlot.parentNode === gridEl) {
        var targetIndex = Array.from(gridEl.children).indexOf(targetSlot);
        if (targetIndex !== touchSourceIndex) {
          targetSlot.classList.add("drag-over");
        }
      }
    }
  }, { passive: false });

  gridEl.addEventListener("touchend", function (e) {
    if (touchSourceIndex === -1) return;

    Array.from(gridEl.children).forEach(function (s) {
      s.classList.remove("dragging");
      s.classList.remove("drag-over");
    });

    if (touchMoved) {
      // Find drop target
      var touch = e.changedTouches[0];
      if (touchClone) {
        touchClone.style.display = "none";
      }
      var target = document.elementFromPoint(touch.clientX, touch.clientY);
      if (touchClone) {
        document.body.removeChild(touchClone);
        touchClone = null;
      }
      var targetSlot = target && target.closest(".grid-slot");
      if (targetSlot && targetSlot.parentNode === gridEl) {
        var targetIndex = Array.from(gridEl.children).indexOf(targetSlot);
        if (targetIndex !== touchSourceIndex) {
          var temp = selected[touchSourceIndex];
          selected[touchSourceIndex] = selected[targetIndex];
          selected[targetIndex] = temp;
          renderGrid();
        }
      }
    }

    touchSourceIndex = -1;
    touchMoved = false;
  });

  // ════════════════════════════════════════
  //  Add / Remove
  // ════════════════════════════════════════

  function selectCard(card) {
    if (activeSlotIndex < 0 || activeSlotIndex >= MAX_CARDS) return;
    var prevCount = filledCount();
    var slotIndex = activeSlotIndex;
    selected[activeSlotIndex] = card;
    closeModal();
    renderGrid();
    var nextCount = filledCount();
    track("select_card", {
      slot_index: slotIndex + 1,
      filled_count: nextCount,
      card_set: card.set || "",
      card_lang: card.lang || ""
    });
    if (prevCount < MAX_CARDS && nextCount === MAX_CARDS) {
      track("complete_9_cards", { filled_count: MAX_CARDS });
    }
  }

  function removeCard(index) {
    if (index < 0 || index >= MAX_CARDS) return;
    selected[index] = null;
    // Compact: shift cards left to fill gaps
    var cards = selected.filter(Boolean);
    selected = new Array(MAX_CARDS).fill(null);
    cards.forEach(function (c, i) { selected[i] = c; });
    renderGrid();
  }

  function createNew() {
    if (filledCount() > 0 && !confirm(T.confirmNew)) return;
    selected = new Array(MAX_CARDS).fill(null);
    isViewingShared = false;
    try { localStorage.removeItem(STORAGE_KEY); } catch (e) { /* */ }
    renderGrid();
    warnEl.textContent = "";
    restoreStatusEl.textContent = "";
    track("reset_cards", { action: "new" });
  }

  function clearAll() {
    if (!confirm(T.confirmClear)) return;
    selected = new Array(MAX_CARDS).fill(null);
    isViewingShared = false;
    try { localStorage.removeItem(STORAGE_KEY); } catch (e) { /* */ }
    renderGrid();
    track("reset_cards", { action: "clear" });
  }

  // ════════════════════════════════════════
  //  Search & Results
  // ════════════════════════════════════════

  function renderResults(cards, clearFirst) {
    if (clearFirst !== false) resultsEl.innerHTML = "";
    if (cards.length === 0 && currentShownCards === 0) {
      setStatus(T.noResults);
      return;
    }

    cards.forEach(function (card) {
      var el = document.createElement("div");
      el.className = "result-card";
      el.dataset.cardId = card.id;

      // Image
      var imgUrl = getImageUrl(card);
      if (imgUrl) {
        var img = document.createElement("img");
        img.className = "result-img";
        img.src = imgUrl;
        img.alt = getDisplayName(card);
        img.loading = "lazy";
        el.appendChild(img);
      } else {
        var noImg = document.createElement("div");
        noImg.className = "no-image";
        noImg.textContent = "No Image";
        el.appendChild(noImg);
      }

      // Info
      var info = document.createElement("div");
      info.className = "result-info";

      var nameEl = document.createElement("div");
      nameEl.className = "result-name";
      nameEl.textContent = getDisplayName(card);
      info.appendChild(nameEl);

      var meta = document.createElement("div");
      meta.className = "result-meta";
      meta.textContent = (card.set || "").toUpperCase() + " #" + (card.collector_number || "?");
      if (card.type_line) meta.textContent += " · " + card.type_line.split("—")[0].trim();
      info.appendChild(meta);

      el.appendChild(info);

      // Action buttons
      var actions = document.createElement("div");
      actions.className = "result-actions";

      var addBtn = document.createElement("button");
      addBtn.className = "result-add-btn";
      addBtn.textContent = T.add;
      (function (c) {
        addBtn.addEventListener("click", function (e) {
          e.stopPropagation();
          selectCard(c);
        });
      })(card);
      actions.appendChild(addBtn);

      // Version button
      if (card.prints_search_uri) {
        var verBtn = createVersionButton(card, el);
        actions.appendChild(verBtn);
      }

      el.appendChild(actions);
      resultsEl.appendChild(el);
    });
  }

  function createVersionButton(card, parentEl) {
    var verBtn = document.createElement("button");
    verBtn.className = "result-ver-btn";
    verBtn.textContent = T.verClosed;

    var versionsRow = null;

    verBtn.addEventListener("click", function (e) {
      e.stopPropagation();

      if (versionsRow) {
        var visible = versionsRow.style.display !== "none";
        versionsRow.style.display = visible ? "none" : "flex";
        verBtn.textContent = visible ? T.verClosed : T.verOpen;
        verBtn.classList.toggle("open", !visible);
        return;
      }

      // Create row and fetch
      versionsRow = document.createElement("div");
      versionsRow.className = "versions-row";
      versionsRow.innerHTML = '<div class="ver-loading"><span class="spinner"></span>' + T.verLoading + '</div>';
      // Insert after the result-card
      parentEl.parentNode.insertBefore(versionsRow, parentEl.nextSibling);
      verBtn.textContent = T.verOpen;
      verBtn.classList.add("open");

      fetch(card.prints_search_uri + "&include_multilingual=true")
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (data) {
          versionsRow.innerHTML = "";
          var vers = (data && data.data) ? data.data : [];
          if (!allLangCheck.checked) {
            vers = vers.filter(function (v) { return v.lang === "ja" || v.lang === "en"; });
          }
          if (vers.length === 0) {
            versionsRow.innerHTML = '<div class="ver-loading">' + T.verNone + '</div>';
            return;
          }
          vers.forEach(function (ver) {
            versionsRow.appendChild(createVersionItem(ver));
          });
        })
        .catch(function () {
          versionsRow.innerHTML = '<div class="ver-loading">' + T.fetchError + '</div>';
        });
    });

    return verBtn;
  }

  function createVersionItem(ver) {
    var item = document.createElement("div");
    item.className = "ver-item";
    item.title = getDisplayName(ver) + " (" + (ver.set_name || ver.set) + ")";

    var vImg = getImageUrl(ver);
    if (vImg) {
      var imgEl = document.createElement("img");
      imgEl.src = vImg;
      imgEl.alt = getDisplayName(ver);
      imgEl.loading = "lazy";
      item.appendChild(imgEl);
    }

    var label = document.createElement("div");
    label.className = "ver-label";
    label.textContent = (ver.set || "").toUpperCase() + " " + (ver.lang || "").toUpperCase();
    item.appendChild(label);

    item.addEventListener("click", function () { selectCard(ver); });
    return item;
  }

  var currentTotalCards = 0;
  var currentShownCards = 0;

  async function doSearch() {
    var query = searchInput.value.trim();
    if (!query) { setStatus(T.enterQuery); return; }

    searchBtn.disabled = true;
    setStatus(T.searching);
    resultsEl.innerHTML = '<div class="loading"><span class="spinner"></span>' + T.searching + '</div>';
    currentTotalCards = 0;
    currentShownCards = 0;

    try {
      var filterYear = Boolean(yearFilterCheck && yearFilterCheck.checked && RELEASE_YEAR);
      track("search_cards", { include_all_langs: Boolean(allLangCheck.checked), release_year_only: filterYear });
      var queryParts = [];
      if (!allLangCheck.checked) {
        queryParts.push("(lang:ja OR lang:en)");
      }
      if (filterYear) {
        queryParts.push("year=" + RELEASE_YEAR);
      }
      queryParts.push(query);
      var fullQuery = queryParts.join(" ");
      var url = API_BASE + "/cards/search?q=" + encodeURIComponent(fullQuery) + "&include_multilingual=true";
      await fetchAndAppendResults(url, true);
    } catch (err) {
      setStatus(T.networkError(err.message), true);
      resultsEl.innerHTML = "";
    } finally {
      searchBtn.disabled = false;
    }
  }

  async function fetchAndAppendResults(url, isFirstPage) {
    if (isFirstPage) {
      resultsEl.innerHTML = '<div class="loading"><span class="spinner"></span>' + T.searching + '</div>';
    }

    var resp = await fetch(url);
    if (!resp.ok) {
      var errBody = null;
      try { errBody = await resp.json(); } catch (e) { /* ignore */ }
      var errMsg = (errBody && errBody.details) ? errBody.details : "HTTP " + resp.status;
      setStatus(T.searchError(errMsg), true);
      if (isFirstPage) resultsEl.innerHTML = "";
      return;
    }

    var data = await resp.json();
    var cards = data.data || [];

    if (isFirstPage) {
      currentTotalCards = data.total_cards || 0;
      currentShownCards = 0;
      resultsEl.innerHTML = "";
    }

    // Remove existing "load more" button
    var existingMore = resultsEl.querySelector(".load-more-btn");
    if (existingMore) existingMore.remove();

    currentShownCards += cards.length;
    setStatus(T.showingOf(currentShownCards, currentTotalCards));
    renderResults(cards, false);

    // Add "load more" button if there are more pages
    if (data.has_more && data.next_page) {
      var moreBtn = document.createElement("button");
      moreBtn.className = "load-more-btn";
      moreBtn.textContent = T.showMore(currentShownCards, currentTotalCards);
      (function (nextUrl) {
        moreBtn.addEventListener("click", async function () {
          moreBtn.disabled = true;
          moreBtn.textContent = T.loading;
          try {
            await fetchAndAppendResults(nextUrl, false);
          } catch (err) {
            moreBtn.textContent = T.loadError;
            moreBtn.disabled = false;
          }
        });
      })(data.next_page);
      resultsEl.appendChild(moreBtn);
    }
  }

  // ════════════════════════════════════════
  //  Restore from URL
  // ════════════════════════════════════════

  // "set:number:lang" → API URL
  function cardCodeToUrl(code) {
    var parts = code.split(":");
    if (parts.length === 3) {
      return API_BASE + "/cards/" + encodeURIComponent(parts[0]) + "/" + encodeURIComponent(parts[1]) + "/" + encodeURIComponent(parts[2]);
    }
    // 旧形式(UUID)フォールバック
    return API_BASE + "/cards/" + encodeURIComponent(code);
  }

  async function restoreCards() {
    var params = new URLSearchParams(initialSearch);
    // 新形式 ?c= 優先、旧形式 ?ids= にも対応
    var codesParam = params.get("c") || params.get("ids");
    var source = T.sourceLink;

    if (codesParam) {
      isViewingShared = true;
    } else {
      try {
        codesParam = localStorage.getItem(STORAGE_KEY);
        source = T.sourceLocal;
      } catch (e) { /* storage unavailable */ }
    }
    if (!codesParam) return;

    var codes = codesParam.split(",").map(function (s) { return s.trim(); }).filter(Boolean).slice(0, MAX_CARDS);
    if (codes.length === 0) return;

    setRestoreStatus(T.restoringFrom(source));

    try {
      var promises = codes.map(function (code) {
        return fetch(cardCodeToUrl(code))
          .then(function (resp) { return resp.ok ? resp.json() : null; })
          .catch(function () { return null; });
      });
      var results = await Promise.all(promises);

      var notFound = 0;
      results.forEach(function (card, i) {
        if (card) {
          selected[i] = card;
        } else {
          notFound++;
        }
      });

      renderGrid();

      var restored = filledCount();
      if (isViewingShared && restored > 0) {
        track("restore_shared_link", { restored_count: restored });
      }
      if (notFound > 0) {
        setRestoreStatus(T.restoredPartial(restored, notFound), true);
      } else {
        setRestoreStatus(T.restoredAll(restored));
      }
    } catch (err) {
      setRestoreStatus(T.restoreError(err.message), true);
    }
  }

  // ════════════════════════════════════════
  //  Clipboard
  // ════════════════════════════════════════

  async function copyShareLink() {
    var url = buildShareUrl();
    try {
      await navigator.clipboard.writeText(url);
      warnEl.textContent = T.linkCopied;
      logShare("copy_link");
    } catch (e) {
      try {
        var ta = document.createElement("textarea");
        ta.value = url;
        ta.style.cssText = "position:fixed;opacity:0;";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
        warnEl.textContent = T.linkCopied;
        logShare("copy_link");
      } catch (e2) {
        warnEl.textContent = T.copyFailed;
      }
    }
  }

  var cachedBlobKey = "";
  var cachedBlob = null;

  function getSelectionKey() {
    return selected.map(function (c) { return c ? encodeCard(c) : ""; }).join(",");
  }

  async function getCardBlobCached() {
    var key = getSelectionKey();
    if (cachedBlob && cachedBlobKey === key) {
      return cachedBlob;
    }
    var blob = await generateCardBlob();
    if (blob) {
      cachedBlobKey = key;
      cachedBlob = blob;
    }
    return blob;
  }

  function downloadCardBlob(blob) {
    var link = document.createElement("a");
    link.download = DOWNLOAD_FILENAME;
    link.href = URL.createObjectURL(blob);
    link.click();
    setTimeout(function () { URL.revokeObjectURL(link.href); }, 10000);
  }

  async function tryCopyImageBlob(blob) {
    if (!blob || !navigator.clipboard || typeof navigator.clipboard.write !== "function" || typeof window.ClipboardItem !== "function") {
      return false;
    }
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      return true;
    } catch (e) {
      return false;
    }
  }

  function showShareNotice(message, fallbackUrl) {
    warnEl.textContent = "";
    warnEl.appendChild(document.createTextNode(message));
    if (fallbackUrl) {
      warnEl.appendChild(document.createTextNode(" "));
      var a = document.createElement("a");
      a.href = fallbackUrl;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.textContent = T.openPostComposer;
      a.style.color = "#3b82f6";
      a.style.textDecoration = "underline";
      warnEl.appendChild(a);
    }
  }

  async function shareToSocialWithImage(platform, intentUrl, triggerBtn) {
    if (filledCount() === 0) return;

    var shareUrl = buildShareUrl();
    var text = T.shareText(shareUrl);
    var originalLabel = triggerBtn ? triggerBtn.textContent : "";

    if (triggerBtn) {
      triggerBtn.disabled = true;
      triggerBtn.textContent = T.generating;
    }

    try {
      var blob = await getCardBlobCached();
      var isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);

      // モバイル: Web Share API で 3×3 画像＋本文＋URL を一括共有
      if (isMobile && blob && navigator.canShare && typeof navigator.share === "function") {
        try {
          var file = new File([blob], DOWNLOAD_FILENAME, { type: "image/png" });
          if (navigator.canShare({ files: [file] })) {
            // iOS版アプリ等で text が落ちる場合の保険として本文をクリップボードへコピー
            try {
              if (navigator.clipboard && navigator.clipboard.writeText) {
                await navigator.clipboard.writeText(text);
              }
            } catch (ce) { /* ignore */ }
            await navigator.share({ files: [file], text: text });
            warnEl.textContent = T.sharedWithImage;
            logShare(platform);
            return;
          }
        } catch (e) {
          if (e && e.name === "AbortError") {
            return;
          }
          // 共有シート非対応・失敗時は下の投稿画面オープンへフォールバック
        }
      }

      // PC 等: 画像をクリップボードへ自動コピー（非対応なら保存）＋ 投稿画面オープン
      var copiedImage = false;
      var savedImage = false;
      if (blob) {
        copiedImage = await tryCopyImageBlob(blob);
        if (!copiedImage) {
          downloadCardBlob(blob);
          savedImage = true;
        }
      }

      var win = window.open(intentUrl, "_blank");
      var notice = copiedImage ? T.imageCopiedForPost : (savedImage ? T.imageSavedForPost : "");
      if (notice) {
        showShareNotice(notice, win ? null : intentUrl);
      } else if (!win) {
        showShareNotice("", intentUrl);
      }
      logShare(platform);
    } catch (err) {
      window.open(intentUrl, "_blank");
      logShare(platform);
    } finally {
      if (triggerBtn) {
        triggerBtn.disabled = filledCount() === 0;
        triggerBtn.textContent = originalLabel;
      }
    }
  }

  function shareOnX() {
    var shareUrl = buildShareUrl();
    var text = T.shareText(shareUrl);
    var tweetUrl = "https://x.com/intent/tweet?text=" + encodeURIComponent(text);
    shareToSocialWithImage("x", tweetUrl, tweetBtn);
  }

  function shareOnBluesky() {
    var shareUrl = buildShareUrl();
    var text = T.shareText(shareUrl);
    var bskyUrl = "https://bsky.app/intent/compose?text=" + encodeURIComponent(text);
    shareToSocialWithImage("bluesky", bskyUrl, bskyBtn);
  }

  function shareOnReddit() {
    var shareUrl = buildShareUrl();
    var redditUrl = "https://www.reddit.com/submit?url=" + encodeURIComponent(shareUrl) + "&title=" + encodeURIComponent(T.imageTitle);
    window.open(redditUrl, "_blank");
    logShare("reddit");
  }

  // ════════════════════════════════════════
  //  Save as Image
  // ════════════════════════════════════════

  function loadImage(url) {
    // wsrv.nl 画像プロキシ経由でCORSを回避
    var proxyUrl = "https://wsrv.nl/?url=" + encodeURIComponent(url);
    return new Promise(function (resolve) {
      var img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = function () { resolve(img); };
      img.onerror = function () {
        console.error("Image load failed:", proxyUrl);
        resolve(null);
      };
      img.src = proxyUrl;
    });
  }

  // 共通: カード画像を生成して Blob を返す
  async function generateCardBlob() {
    var CARD_W = 200;
    var CARD_H = 279;
    var GAP = 8;
    var COLS = 3;
    var PADDING = 20;
    var HEADER_H = 44;
    var FOOTER_H = 12;

    var gridW = COLS * CARD_W + (COLS - 1) * GAP;
    var rows = 3;
    var gridH = rows * CARD_H + (rows - 1) * GAP;

    var canvasW = gridW + PADDING * 2;
    var canvasH = HEADER_H + gridH + FOOTER_H + PADDING;

    var canvas = document.createElement("canvas");
    canvas.width = canvasW;
    canvas.height = canvasH;
    var ctx = canvas.getContext("2d");

    // Background
    ctx.fillStyle = "#f3f6fb";
    ctx.fillRect(0, 0, canvasW, canvasH);

    // Title
    ctx.fillStyle = "#1e293b";
    ctx.font = "bold 16px 'Noto Sans JP', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(T.imageTitle, canvasW / 2, PADDING + 18);

    // Load and draw card images
    var imagePromises = selected.map(function (card, idx) {
      if (!card) return Promise.resolve(null);
      var url = getImageUrl(card);
      if (!url) {
        console.warn("Slot " + idx + ": no image URL", card.name);
        return Promise.resolve(null);
      }
      console.log("Slot " + idx + ": loading", url);
      return loadImage(url).then(function (img) {
        console.log("Slot " + idx + ":", img ? "OK" : "FAILED");
        return img;
      });
    });

    var images = await Promise.all(imagePromises);
    var loaded = images.filter(Boolean).length;
    console.log("Images loaded: " + loaded + " / " + filledCount());

    for (var i = 0; i < MAX_CARDS; i++) {
      var col = i % COLS;
      var row = Math.floor(i / COLS);
      var x = PADDING + col * (CARD_W + GAP);
      var y = HEADER_H + row * (CARD_H + GAP);

      if (images[i]) {
        // Round corners via clipping
        var r = 8;
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.lineTo(x + CARD_W - r, y);
        ctx.quadraticCurveTo(x + CARD_W, y, x + CARD_W, y + r);
        ctx.lineTo(x + CARD_W, y + CARD_H - r);
        ctx.quadraticCurveTo(x + CARD_W, y + CARD_H, x + CARD_W - r, y + CARD_H);
        ctx.lineTo(x + r, y + CARD_H);
        ctx.quadraticCurveTo(x, y + CARD_H, x, y + CARD_H - r);
        ctx.lineTo(x, y + r);
        ctx.quadraticCurveTo(x, y, x + r, y);
        ctx.closePath();
        ctx.clip();
        ctx.drawImage(images[i], x, y, CARD_W, CARD_H);
        ctx.restore();
      } else {
        // Empty slot placeholder
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(x, y, CARD_W, CARD_H);
        ctx.strokeStyle = "#cbd5e1";
        ctx.lineWidth = 3;
        ctx.setLineDash([10, 6]);
        ctx.strokeRect(x + 1.5, y + 1.5, CARD_W - 3, CARD_H - 3);
        ctx.setLineDash([]);
      }
    }

    return new Promise(function (resolve) {
      canvas.toBlob(function (b) { resolve(b); }, "image/png");
    });
  }

  async function saveAsImage() {
    if (filledCount() === 0) return;

    saveImgBtn.disabled = true;
    saveImgBtn.textContent = T.generating;

    try {
      var blob = await getCardBlobCached();

      var isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
      var shared = false;

      if (isMobile && navigator.canShare) {
        try {
          var file = new File([blob], DOWNLOAD_FILENAME, { type: "image/png" });
          if (navigator.canShare({ files: [file] })) {
            await navigator.share({ files: [file] });
            shared = true;
            warnEl.textContent = T.shared;
            logShare("image_share");
          }
        } catch (e) {
          // ユーザーキャンセルなど — ダウンロードにフォールバック
        }
      }

      if (!shared) {
        downloadCardBlob(blob);
        warnEl.textContent = T.imageSaved;
        logShare("image_save");
      }
    } catch (err) {
      warnEl.textContent = T.imageError(err.message);
    } finally {
      saveImgBtn.disabled = false;
      saveImgBtn.textContent = T.saveAsImage;
    }
  }

  // ════════════════════════════════════════
  //  Events & Init
  // ════════════════════════════════════════

  // Modal events
  modalClose.addEventListener("click", closeModal);
  modalOverlay.addEventListener("click", function (e) {
    if (e.target === modalOverlay) closeModal();
  });

  // Search
  searchBtn.addEventListener("click", doSearch);
  searchInput.addEventListener("keydown", function (e) {
    if (e.key === "Enter") doSearch();
  });

  // Actions
  newBtn.addEventListener("click", createNew);
  clearBtn.addEventListener("click", clearAll);
  copyBtn.addEventListener("click", copyShareLink);
  tweetBtn.addEventListener("click", shareOnX);
  bskyBtn.addEventListener("click", shareOnBluesky);
  redditBtn.addEventListener("click", shareOnReddit);
  saveImgBtn.addEventListener("click", saveAsImage);

  // Dismiss active overlays on outside click
  document.addEventListener("click", function (e) {
    if (!e.target.closest(".grid-slot.filled")) {
      gridEl.querySelectorAll(".card-hover.active").forEach(function (o) {
        o.classList.remove("active");
      });
    }
  });

  // Init
  renderGrid();
  restoreCards();
})();
