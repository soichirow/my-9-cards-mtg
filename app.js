(function () {
  "use strict";

  var Core = window.My9Core;
  var MAX_CARDS = Core.MAX_CARDS;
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
    inSlotBadge: function (n) { return "スロット#" + n + "に配置中"; },
    verOpen: "▲ 他Ver",
    verClosed: "▼ 他Ver",
    verLoading: "読込中",
    verNone: "バージョンなし",
    enterQuery: "カード名を入力するか、色を選んで検索してください",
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
    restoredFromCache: function (n) { return "前回の作業（" + n + "枚）を復元しました"; },
    restoreMyDraft: "前回の自分の9枚に戻る",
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
    imageCopied: "画像をコピーしました！",
    imageCopyFailed: "画像のコピーに対応していない環境です。保存ボタンをお使いください。",
    imageError: function () { return "画像の生成に失敗しました。時間をおいてもう一度お試しください。"; },
    saveAsImage: "画像で保存",
    previewTitle: "画像プレビュー・保存",
    layoutTall: "縦長 3×3",
    layoutWide: "横長 5+4",
    downloadImage: "画像を保存",
    copyImage: "画像をコピー",
    previewGenerating: "画像を生成中...",
    previewHint: "スマホは画像を長押ししても保存できます",
    searchError: function (msg) { return "検索エラー: " + msg; },
    selectedLabel: "選択済み",
    langFilterLabel: "日本語・英語以外のカードも表示"
  };

  var CONFIG = (typeof window.SITE_CONFIG === "object" && window.SITE_CONFIG) ? window.SITE_CONFIG : {};
  var THEME_NAME = CONFIG.theme || "classic";
  var DOWNLOAD_FILENAME = CONFIG.downloadFilename || "my-9-cards.png";
  var RELEASE_YEAR = CONFIG.releaseYear || "";
  var IS_EN_PAGE = document.documentElement.lang === "en";

  function isAllowedDefaultLang(langCode) {
    return Core.isAllowedDefaultLang(langCode, IS_EN_PAGE);
  }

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
  var colorFilterEl = document.getElementById("colorFilter");
  var allLangCheck = document.getElementById("allLangCheck");
  var yearFilterCheck = document.getElementById("yearFilterCheck");
  var statusEl = document.getElementById("status");
  var resultsEl = document.getElementById("results");
  var selectedColors = [];

  // ════════════════════════════════════════
  //  Helpers
  // ════════════════════════════════════════

  function getImageUrl(card) {
    return Core.getCardImageUrl(card);
  }

  function getDisplayName(card) {
    return Core.getCardDisplayName(card);
  }

  function createLoadingEl(text, className) {
    var wrap = document.createElement("div");
    wrap.className = className || "loading";
    var spinner = document.createElement("span");
    spinner.className = "spinner";
    wrap.appendChild(spinner);
    wrap.appendChild(document.createTextNode(text));
    return wrap;
  }

  function createTextEl(tag, className, text) {
    var el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined && text !== null) el.textContent = text;
    return el;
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
    return Core.encodeCard(card);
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
  var CACHE_KEY = STORAGE_KEY + "_cache_v1";
  var PREFS_KEY = STORAGE_KEY + "_prefs_v1";
  var hasInitialized = false;

  function serializeCardForCache(card) {
    return Core.serializeCardForCache(card);
  }

  function loadCachedSelection() {
    try {
      var raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      return Core.validateCachedSelection(JSON.parse(raw));
    } catch (e) {
      return null;
    }
  }

  function hasSavedDraft() {
    if (loadCachedSelection()) return true;
    try {
      return Boolean(localStorage.getItem(STORAGE_KEY));
    } catch (e) {
      return false;
    }
  }

  function saveDraftToStorage() {
    if (!hasInitialized || isViewingShared) return;
    var codes = selected.filter(Boolean).map(encodeCard);
    try {
      if (codes.length > 0) {
        localStorage.setItem(STORAGE_KEY, codes.join(","));
        localStorage.setItem(CACHE_KEY, JSON.stringify(selected.map(serializeCardForCache)));
      } else {
        localStorage.removeItem(STORAGE_KEY);
        localStorage.removeItem(CACHE_KEY);
      }
    } catch (e) { /* storage unavailable */ }
  }

  function clearDraftStorage() {
    try {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(CACHE_KEY);
    } catch (e) { /* storage unavailable */ }
  }

  function loadPrefs() {
    try {
      var raw = localStorage.getItem(PREFS_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch (e) {
      return {};
    }
  }

  function savePrefs(patch) {
    try {
      var next = Object.assign(loadPrefs(), patch || {});
      localStorage.setItem(PREFS_KEY, JSON.stringify(next));
    } catch (e) { /* storage unavailable */ }
  }

  function updateUrl() {
    if (hasInitialized) {
      history.replaceState(null, "", buildShareUrl());
    }
    saveDraftToStorage();
  }

  // ════════════════════════════════════════
  //  Modal
  // ════════════════════════════════════════

  var searchController = null;
  var searchRequestToken = 0;
  var modalLastFocusedEl = null;
  var previewLastFocusedEl = null;

  function abortActiveSearch() {
    searchRequestToken++;
    if (searchController) {
      try { searchController.abort(); } catch (e) { /* ignore */ }
      searchController = null;
    }
    searchBtn.disabled = false;
  }

  function syncBodyModalState() {
    var anyOpen = modalOverlay.classList.contains("open") ||
      Boolean(previewModalEl && previewModalEl.classList.contains("open"));
    document.body.classList.toggle("modal-open", anyOpen);
  }

  function restoreFocus(el) {
    if (el && el.isConnected && typeof el.focus === "function") {
      try { el.focus(); } catch (e) { /* ignore */ }
    }
  }

  function syncColorChipsUI() {
    if (!colorFilterEl) return;
    colorFilterEl.querySelectorAll(".color-chip").forEach(function (btn) {
      var c = (btn.dataset.color || "").toLowerCase();
      var active = selectedColors.indexOf(c) !== -1;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });
  }

  function resetSelectedColors() {
    selectedColors = [];
    syncColorChipsUI();
  }

  function hasSearchCriteria() {
    var hasQuery = Boolean(searchInput.value.trim());
    var hasColors = selectedColors.length > 0;
    var hasYear = Boolean(yearFilterCheck && yearFilterCheck.checked && RELEASE_YEAR);
    return hasQuery || hasColors || hasYear;
  }

  function openModal(index) {
    abortActiveSearch();
    resetSelectedColors();
    modalLastFocusedEl = document.activeElement;
    activeSlotIndex = index;
    var card = selected[index];
    if (card) {
      modalTitle.textContent = T.slotChange(index + 1);
    } else {
      modalTitle.textContent = T.slotAdd(index + 1);
    }
    modalOverlay.classList.add("open");
    syncBodyModalState();
    searchInput.value = "";
    statusEl.textContent = "";
    resultsEl.replaceChildren();
    searchInput.focus();
  }

  function closeModal() {
    abortActiveSearch();
    resetSelectedColors();
    activeSlotIndex = -1;
    modalOverlay.classList.remove("open");
    syncBodyModalState();
    var target = modalLastFocusedEl;
    modalLastFocusedEl = null;
    restoreFocus(target);
  }

  async function openVersionModal(index) {
    var card = selected[index];
    if (!card || !card.prints_search_uri) return;

    abortActiveSearch();
    resetSelectedColors();
    var token = searchRequestToken;
    var controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    searchController = controller;

    modalLastFocusedEl = document.activeElement;
    activeSlotIndex = index;
    modalTitle.textContent = T.versionsOf(getDisplayName(card));
    modalOverlay.classList.add("open");
    syncBodyModalState();
    searchInput.value = "";
    statusEl.textContent = "";
    resultsEl.replaceChildren(createLoadingEl(T.loadingVersions, "loading"));

    try {
      var fetchOpts = controller ? { signal: controller.signal } : undefined;
      var resp = await fetch(card.prints_search_uri + "&include_multilingual=true", fetchOpts);
      if (token !== searchRequestToken) return;
      if (!resp.ok) {
        setStatus(T.fetchError, true);
        resultsEl.replaceChildren();
        return;
      }
      var data = await resp.json();
      if (token !== searchRequestToken) return;
      var versions = data.data || [];
      if (!allLangCheck.checked) {
        versions = versions.filter(function (v) { return isAllowedDefaultLang(v.lang); });
      }
      setStatus(T.versionsCount(versions.length));
      renderResults(versions);
    } catch (err) {
      if (token !== searchRequestToken || (err && err.name === "AbortError")) return;
      setStatus(Core.formatNetworkError(IS_EN_PAGE), true);
      resultsEl.replaceChildren();
    } finally {
      if (searchController === controller) {
        searchController = null;
      }
    }
  }

  // ════════════════════════════════════════
  //  3×3 Grid
  // ════════════════════════════════════════

  var dragSourceIndex = -1;
  var didDrag = false;

  function renderGrid() {
    gridEl.replaceChildren();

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
        isViewingShared = false;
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
          isViewingShared = false;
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
    isViewingShared = false;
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
    isViewingShared = false;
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
    clearDraftStorage();
    renderGrid();
    warnEl.textContent = "";
    restoreStatusEl.textContent = "";
    track("reset_cards", { action: "new" });
  }

  function clearAll() {
    if (!confirm(T.confirmClear)) return;
    selected = new Array(MAX_CARDS).fill(null);
    isViewingShared = false;
    clearDraftStorage();
    renderGrid();
    track("reset_cards", { action: "clear" });
  }

  // ════════════════════════════════════════
  //  Search & Results
  // ════════════════════════════════════════

  function renderResults(cards, clearFirst) {
    if (clearFirst !== false) resultsEl.replaceChildren();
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
      var metaText = (card.set || "").toUpperCase() + " #" + (card.collector_number || "?");
      if (card.type_line) metaText += " · " + card.type_line.split("—")[0].trim();
      meta.appendChild(document.createTextNode(metaText));

      // 重複選択は仕様として常に許可しつつ、配置済みスロットのみさりげなく案内
      var existingIdx = Core.findCardSlotIndex(selected, card);
      if (existingIdx !== -1 && typeof T.inSlotBadge === "function") {
        var badge = createTextEl("span", "result-in-slot", T.inSlotBadge(existingIdx + 1));
        meta.appendChild(badge);
      }
      info.appendChild(meta);

      el.appendChild(info);

      // Action buttons
      var actions = document.createElement("div");
      actions.className = "result-actions";

      var addBtn = document.createElement("button");
      addBtn.type = "button";
      addBtn.className = "result-add-btn";
      addBtn.textContent = T.add;
      (function (c) {
        addBtn.addEventListener("click", function (e) {
          e.stopPropagation();
          selectCard(c);
        });
        el.addEventListener("click", function () {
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
    verBtn.type = "button";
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
      var token = searchRequestToken;
      versionsRow = document.createElement("div");
      versionsRow.className = "versions-row";
      versionsRow.appendChild(createLoadingEl(T.verLoading, "ver-loading"));
      // Insert after the result-card
      parentEl.parentNode.insertBefore(versionsRow, parentEl.nextSibling);
      verBtn.textContent = T.verOpen;
      verBtn.classList.add("open");

      fetch(card.prints_search_uri + "&include_multilingual=true")
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (data) {
          if (token !== searchRequestToken || !versionsRow.isConnected) return;
          versionsRow.replaceChildren();
          var vers = (data && data.data) ? data.data : [];
          if (!allLangCheck.checked) {
            vers = vers.filter(function (v) { return isAllowedDefaultLang(v.lang); });
          }
          if (vers.length === 0) {
            versionsRow.appendChild(createTextEl("div", "ver-loading", T.verNone));
            return;
          }
          vers.forEach(function (ver) {
            versionsRow.appendChild(createVersionItem(ver));
          });
        })
        .catch(function () {
          if (token !== searchRequestToken || !versionsRow.isConnected) return;
          versionsRow.replaceChildren(createTextEl("div", "ver-loading", T.fetchError));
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
    var filterYear = Boolean(yearFilterCheck && yearFilterCheck.checked && RELEASE_YEAR);
    var fullQuery = Core.buildUserSearchQuery({
      query: query,
      colors: selectedColors,
      includeAllLangs: Boolean(allLangCheck.checked),
      isEnPage: IS_EN_PAGE,
      filterYear: filterYear,
      releaseYear: RELEASE_YEAR
    });
    if (!fullQuery) { setStatus(T.enterQuery); return; }

    abortActiveSearch();
    var token = searchRequestToken;
    var controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    searchController = controller;

    searchBtn.disabled = true;
    setStatus(T.searching);
    resultsEl.replaceChildren(createLoadingEl(T.searching, "loading"));
    currentTotalCards = 0;
    currentShownCards = 0;

    try {
      track("search_cards", {
        include_all_langs: Boolean(allLangCheck.checked),
        release_year_only: filterYear,
        color_filter: selectedColors.join("") || "any"
      });
      var url = API_BASE + "/cards/search?q=" + encodeURIComponent(fullQuery) + "&include_multilingual=true";
      await fetchAndAppendResults(url, true, token, controller);
    } catch (err) {
      if (token !== searchRequestToken || (err && err.name === "AbortError")) return;
      setStatus(Core.formatNetworkError(IS_EN_PAGE), true);
      resultsEl.replaceChildren();
    } finally {
      if (searchController === controller) {
        searchController = null;
      }
      if (token === searchRequestToken) {
        searchBtn.disabled = false;
      }
    }
  }

  async function fetchAndAppendResults(url, isFirstPage, token, controller) {
    if (isFirstPage) {
      resultsEl.replaceChildren(createLoadingEl(T.searching, "loading"));
    }

    var fetchOpts = controller ? { signal: controller.signal } : undefined;
    var resp = await fetch(url, fetchOpts);
    if (token !== searchRequestToken) return;

    if (!resp.ok) {
      var errBody = null;
      try { errBody = await resp.json(); } catch (e) { /* ignore */ }
      if (token !== searchRequestToken) return;
      var isNotFound = resp.status === 404 || (errBody && errBody.code === "not_found");
      setStatus(Core.formatSearchHttpError(resp.status, errBody, IS_EN_PAGE), !isNotFound);
      if (isFirstPage) resultsEl.replaceChildren();
      return;
    }

    var data = await resp.json();
    if (token !== searchRequestToken) return;
    var cards = data.data || [];

    if (isFirstPage) {
      currentTotalCards = data.total_cards || 0;
      currentShownCards = 0;
      resultsEl.replaceChildren();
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
      moreBtn.type = "button";
      moreBtn.className = "load-more-btn";
      moreBtn.textContent = T.showMore(currentShownCards, currentTotalCards);
      (function (nextUrl, expectedToken) {
        moreBtn.addEventListener("click", async function () {
          if (expectedToken !== searchRequestToken) return;
          moreBtn.disabled = true;
          moreBtn.textContent = T.loading;
          var pageController = typeof AbortController !== "undefined" ? new AbortController() : null;
          searchController = pageController;
          try {
            await fetchAndAppendResults(nextUrl, false, expectedToken, pageController);
          } catch (err) {
            if (expectedToken !== searchRequestToken || (err && err.name === "AbortError")) return;
            moreBtn.textContent = T.loadError;
            moreBtn.disabled = false;
          } finally {
            if (searchController === pageController) {
              searchController = null;
            }
          }
        });
      })(data.next_page, token);
      resultsEl.appendChild(moreBtn);
    }
  }

  // ════════════════════════════════════════
  //  Restore from URL
  // ════════════════════════════════════════

  // "set:number:lang" → API URL (フォールバック用)
  function cardCodeToUrl(code) {
    var parts = code.split(":");
    if (parts.length === 3) {
      return API_BASE + "/cards/" + encodeURIComponent(parts[0]) + "/" + encodeURIComponent(parts[1]) + "/" + encodeURIComponent(parts[2]);
    }
    // 旧形式(UUID)フォールバック
    return API_BASE + "/cards/" + encodeURIComponent(code);
  }

  function normalizeCodeKey(code) {
    var parts = code.split(":");
    if (parts.length === 3) {
      return parts[0].toLowerCase() + ":" + parts[1] + ":" + parts[2].toLowerCase();
    }
    return code.toLowerCase();
  }

  async function fetchCardsByCodesBatch(codes) {
    var cardMap = Object.create(null);
    var codeItems = codes.filter(function (c) { return Core.CODE_RE.test(c); });
    var uuidItems = codes.filter(function (c) { return Core.UUID_RE.test(c); });
    var tasks = [];

    if (codeItems.length > 0) {
      var batchQuery = Core.buildBatchSearchQuery(codeItems);
      if (batchQuery) {
        var searchUrl = API_BASE + "/cards/search?unique=prints&include_multilingual=true&q=" + encodeURIComponent(batchQuery);
        tasks.push(
          fetch(searchUrl)
            .then(function (resp) { return resp.ok ? resp.json() : null; })
            .then(function (data) {
              if (!data || !Array.isArray(data.data)) return;
              data.data.forEach(function (card) {
                var key = (card.set || "").toLowerCase() + ":" + card.collector_number + ":" + (card.lang || "").toLowerCase();
                cardMap[key] = card;
              });
            })
            .catch(function () { /* fallback handled below */ })
        );
      }
    }

    if (uuidItems.length > 0) {
      var uniqueUuids = [];
      var seenUuid = Object.create(null);
      uuidItems.forEach(function (id) {
        var low = id.toLowerCase();
        if (!seenUuid[low]) {
          seenUuid[low] = true;
          uniqueUuids.push(id);
        }
      });
      tasks.push(
        fetch(API_BASE + "/cards/collection", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ identifiers: uniqueUuids.map(function (id) { return { id: id }; }) })
        })
          .then(function (resp) { return resp.ok ? resp.json() : null; })
          .then(function (data) {
            if (!data || !Array.isArray(data.data)) return;
            data.data.forEach(function (card) {
              if (card && card.id) {
                cardMap[card.id.toLowerCase()] = card;
              }
            });
          })
          .catch(function () { /* fallback handled below */ })
      );
    }

    await Promise.all(tasks);

    // バッチ検索で取りこぼしたカードが少数（3件以下）なら個別フォールバックで補完
    var missingUnique = [];
    var seenMissing = Object.create(null);
    codes.forEach(function (code) {
      var key = normalizeCodeKey(code);
      if (!cardMap[key] && !seenMissing[key]) {
        seenMissing[key] = true;
        missingUnique.push(code);
      }
    });

    if (missingUnique.length > 0 && missingUnique.length <= 3) {
      var fallbackResults = await Promise.all(missingUnique.map(function (code) {
        return fetch(cardCodeToUrl(code))
          .then(function (resp) { return resp.ok ? resp.json() : null; })
          .catch(function () { return null; });
      }));
      fallbackResults.forEach(function (card, idx) {
        if (card) {
          cardMap[normalizeCodeKey(missingUnique[idx])] = card;
        }
      });
    }

    return codes.map(function (code) {
      return cardMap[normalizeCodeKey(code)] || null;
    });
  }

  function appendRestoreDraftButton() {
    if (!isViewingShared || !hasSavedDraft()) return;
    restoreStatusEl.appendChild(document.createTextNode(" "));
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "restore-draft-btn";
    btn.textContent = T.restoreMyDraft;
    btn.addEventListener("click", function () {
      isViewingShared = false;
      initialSearch = "";
      restoreFromLocalDraft();
    });
    restoreStatusEl.appendChild(btn);
  }

  async function restoreFromLocalDraft() {
    var cachedCards = loadCachedSelection();
    if (cachedCards) {
      selected = cachedCards.slice(0, MAX_CARDS);
      hasInitialized = true;
      renderGrid();
      setRestoreStatus(T.restoredFromCache(filledCount()));
      return;
    }

    var savedCodes = null;
    try { savedCodes = localStorage.getItem(STORAGE_KEY); } catch (e) { /* */ }
    if (!savedCodes) {
      hasInitialized = true;
      renderGrid();
      return;
    }
    await restoreByCodes(savedCodes, T.sourceLocal);
  }

  async function restoreByCodes(codesParam, source) {
    var rawItems = codesParam.split(",").map(function (s) { return s.trim(); }).filter(Boolean).slice(0, MAX_CARDS);
    var codes = Core.parseCardCodes(codesParam);
    var invalidCount = Math.max(0, rawItems.length - codes.length);
    if (rawItems.length === 0) {
      hasInitialized = true;
      renderGrid();
      return;
    }
    if (codes.length === 0) {
      hasInitialized = true;
      renderGrid();
      setRestoreStatus(T.restoredPartial(0, invalidCount), true);
      appendRestoreDraftButton();
      return;
    }

    setRestoreStatus(T.restoringFrom(source));

    try {
      var results = await fetchCardsByCodesBatch(codes);

      selected = new Array(MAX_CARDS).fill(null);
      var notFound = invalidCount;
      results.forEach(function (card, i) {
        if (card) {
          selected[i] = card;
        } else {
          notFound++;
        }
      });

      hasInitialized = true;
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
      appendRestoreDraftButton();
    } catch (err) {
      hasInitialized = true;
      setRestoreStatus(Core.formatNetworkError(IS_EN_PAGE), true);
      appendRestoreDraftButton();
    }
  }

  async function restoreCards() {
    // 保存済みプリファレンス復元
    var prefs = loadPrefs();
    if (prefs.imageLayout === "wide" || prefs.imageLayout === "tall") {
      currentImageLayout = prefs.imageLayout;
    }
    if (yearFilterCheck && typeof prefs.yearFilter === "boolean") {
      yearFilterCheck.checked = prefs.yearFilter;
    }
    if (allLangCheck && typeof prefs.allLang === "boolean") {
      allLangCheck.checked = prefs.allLang;
    }

    var params = new URLSearchParams(initialSearch);
    // 新形式 ?c= 優先、旧形式 ?ids= にも対応
    var codesParam = params.get("c") || params.get("ids");

    if (codesParam) {
      isViewingShared = true;
      await restoreByCodes(codesParam, T.sourceLink);
      return;
    }

    await restoreFromLocalDraft();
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

  var IMAGE_LAYOUTS = Core.IMAGE_LAYOUTS;

  var currentImageLayout = "tall";
  var cachedBlobs = {};
  var previewObjectUrl = null;
  var previewRenderToken = 0;

  function getSelectionKey() {
    return selected.map(function (c) { return c ? encodeCard(c) : ""; }).join(",");
  }

  function getBgImagePath(layoutName) {
    var lang = (document.documentElement.lang === "en") ? "en" : "ja";
    var themePart = (THEME_NAME && THEME_NAME !== "classic") ? ("-" + THEME_NAME) : "";
    return "og-bg-" + layoutName + themePart + "-" + lang + ".png";
  }

  function getDownloadFilename(layoutName) {
    var base = DOWNLOAD_FILENAME.replace(/\.png$/i, "");
    return base + "-" + layoutName + ".png";
  }

  function loadSameOriginImage(src) {
    return new Promise(function (resolve) {
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { resolve(null); };
      img.src = src;
    });
  }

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

  // 共通: 指定レイアウト（tall / wide）のカード画像を生成して Blob を返す
  async function generateCardBlob(layoutName) {
    var layoutKey = (layoutName === "wide") ? "wide" : "tall";
    var cfg = IMAGE_LAYOUTS[layoutKey];

    var canvas = document.createElement("canvas");
    canvas.width = cfg.width;
    canvas.height = cfg.height;
    var ctx = canvas.getContext("2d");

    var bgPromise = loadSameOriginImage(getBgImagePath(layoutKey));
    var imagePromises = selected.map(function (card) {
      if (!card) return Promise.resolve(null);
      var url = getImageUrl(card);
      if (!url) return Promise.resolve(null);
      return loadImage(url);
    });

    var allLoaded = await Promise.all([bgPromise].concat(imagePromises));
    var bgImg = allLoaded[0];
    var images = allLoaded.slice(1);

    if (bgImg) {
      ctx.drawImage(bgImg, 0, 0, cfg.width, cfg.height);
    } else {
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(0, 0, cfg.width, cfg.height);
    }

    for (var i = 0; i < MAX_CARDS; i++) {
      if (!images[i]) continue;
      var col = i % cfg.cols;
      var row = Math.floor(i / cfg.cols);
      var x = cfg.left + col * (cfg.cardW + cfg.gapX);
      var y = cfg.top + row * (cfg.cardH + cfg.gapY);
      var r = cfg.radius;

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + cfg.cardW - r, y);
      ctx.quadraticCurveTo(x + cfg.cardW, y, x + cfg.cardW, y + r);
      ctx.lineTo(x + cfg.cardW, y + cfg.cardH - r);
      ctx.quadraticCurveTo(x + cfg.cardW, y + cfg.cardH, x + cfg.cardW - r, y + cfg.cardH);
      ctx.lineTo(x + r, y + cfg.cardH);
      ctx.quadraticCurveTo(x, y + cfg.cardH, x, y + cfg.cardH - r);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.closePath();
      ctx.clip();
      ctx.drawImage(images[i], x, y, cfg.cardW, cfg.cardH);
      ctx.restore();
    }

    return new Promise(function (resolve) {
      canvas.toBlob(function (b) { resolve(b); }, "image/png");
    });
  }

  async function getCardBlobCached(layoutName) {
    var layoutKey = (layoutName === "wide") ? "wide" : "tall";
    var cacheKey = getSelectionKey() + "|" + layoutKey;
    if (cachedBlobs[cacheKey]) {
      return cachedBlobs[cacheKey];
    }
    var blob = await generateCardBlob(layoutKey);
    if (blob) {
      // 古い選択キーのエントリが増えすぎないように整理
      if (Object.keys(cachedBlobs).length > 4) {
        cachedBlobs = {};
      }
      cachedBlobs[cacheKey] = blob;
    }
    return blob;
  }

  function downloadCardBlob(blob, layoutName) {
    var link = document.createElement("a");
    link.download = getDownloadFilename(layoutName || currentImageLayout);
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
      var blob = await getCardBlobCached(currentImageLayout);
      var isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);

      // モバイル: Web Share API で画像＋本文＋URL を一括共有
      if (isMobile && blob && navigator.canShare && typeof navigator.share === "function") {
        try {
          var file = new File([blob], getDownloadFilename(currentImageLayout), { type: "image/png" });
          if (navigator.canShare({ files: [file] })) {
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
        }
      }

      // PC 等: 画像をクリップボードへ自動コピー（非対応なら保存）＋ 投稿画面オープン
      var copiedImage = false;
      var savedImage = false;
      if (blob) {
        copiedImage = await tryCopyImageBlob(blob);
        if (!copiedImage) {
          downloadCardBlob(blob, currentImageLayout);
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
  //  Image Preview & Save Modal (Tall 3x3 / Wide 5+4)
  // ════════════════════════════════════════

  var previewModalEl = null;
  var previewImgEl = null;
  var previewStatusEl = null;
  var previewLoadingEl = null;
  var previewDownloadBtn = null;
  var previewCopyBtn = null;
  var previewTabTall = null;
  var previewTabWide = null;

  function ensurePreviewModal() {
    if (previewModalEl) return;

    var overlay = document.createElement("div");
    overlay.className = "modal-overlay preview-modal-overlay";
    overlay.id = "previewModalOverlay";

    var modal = document.createElement("div");
    modal.className = "modal preview-modal";

    var header = document.createElement("div");
    header.className = "modal-header";
    var titleEl = createTextEl("span", "modal-title", T.previewTitle);
    var closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "modal-close";
    closeBtn.id = "previewModalClose";
    closeBtn.setAttribute("aria-label", "Close");
    closeBtn.textContent = "\u00d7";
    header.appendChild(titleEl);
    header.appendChild(closeBtn);

    var tabs = document.createElement("div");
    tabs.className = "preview-tabs";
    tabs.setAttribute("role", "tablist");

    var tabTall = createTextEl("button", "preview-tab active", T.layoutTall);
    tabTall.type = "button";
    tabTall.dataset.layout = "tall";
    tabTall.setAttribute("role", "tab");
    tabTall.setAttribute("aria-selected", "true");

    var tabWide = createTextEl("button", "preview-tab", T.layoutWide);
    tabWide.type = "button";
    tabWide.dataset.layout = "wide";
    tabWide.setAttribute("role", "tab");
    tabWide.setAttribute("aria-selected", "false");

    tabs.appendChild(tabTall);
    tabs.appendChild(tabWide);

    var stage = document.createElement("div");
    stage.className = "preview-stage";
    var loadingEl = createLoadingEl(T.previewGenerating, "preview-loading");
    loadingEl.id = "previewLoading";
    var imgEl = document.createElement("img");
    imgEl.className = "preview-img";
    imgEl.id = "previewImg";
    imgEl.alt = "";
    imgEl.hidden = true;
    stage.appendChild(loadingEl);
    stage.appendChild(imgEl);

    var pStatus = document.createElement("div");
    pStatus.className = "preview-status";
    pStatus.id = "previewStatus";

    var actions = document.createElement("div");
    actions.className = "preview-actions";
    var downloadBtn = createTextEl("button", "btn-action btn-save", T.downloadImage);
    downloadBtn.type = "button";
    downloadBtn.id = "previewDownloadBtn";
    downloadBtn.disabled = true;

    var copyImgBtn = createTextEl("button", "btn-action btn-copy", T.copyImage);
    copyImgBtn.type = "button";
    copyImgBtn.id = "previewCopyBtn";
    copyImgBtn.disabled = true;

    actions.appendChild(downloadBtn);
    actions.appendChild(copyImgBtn);

    var hintEl = createTextEl("p", "preview-hint", T.previewHint);

    modal.appendChild(header);
    modal.appendChild(tabs);
    modal.appendChild(stage);
    modal.appendChild(pStatus);
    modal.appendChild(actions);
    modal.appendChild(hintEl);
    overlay.appendChild(modal);

    document.body.appendChild(overlay);

    previewModalEl = overlay;
    previewImgEl = imgEl;
    previewStatusEl = pStatus;
    previewLoadingEl = loadingEl;
    previewDownloadBtn = downloadBtn;
    previewCopyBtn = copyImgBtn;
    previewTabTall = tabTall;
    previewTabWide = tabWide;

    closeBtn.addEventListener("click", closePreviewModal);
    overlay.addEventListener("click", function (e) {
      if (e.target === overlay) closePreviewModal();
    });

    previewTabTall.addEventListener("click", function () { switchPreviewLayout("tall"); });
    previewTabWide.addEventListener("click", function () { switchPreviewLayout("wide"); });

    previewDownloadBtn.addEventListener("click", async function () {
      await executeDownloadOrShare(currentImageLayout);
    });

    previewCopyBtn.addEventListener("click", async function () {
      previewCopyBtn.disabled = true;
      try {
        var blob = await getCardBlobCached(currentImageLayout);
        var ok = await tryCopyImageBlob(blob);
        previewStatusEl.textContent = ok ? T.imageCopied : T.imageCopyFailed;
        previewStatusEl.className = "preview-status" + (ok ? "" : " error");
        if (ok) {
          logShare("image_copy_" + currentImageLayout);
        }
      } finally {
        previewCopyBtn.disabled = false;
      }
    });
  }

  function closePreviewModal() {
    if (!previewModalEl) return;
    previewRenderToken++;
    previewModalEl.classList.remove("open");
    syncBodyModalState();
    var target = previewLastFocusedEl;
    previewLastFocusedEl = null;
    restoreFocus(target);
  }

  function updatePreviewTabUI() {
    var isTall = currentImageLayout === "tall";
    previewTabTall.classList.toggle("active", isTall);
    previewTabTall.setAttribute("aria-selected", isTall ? "true" : "false");
    previewTabWide.classList.toggle("active", !isTall);
    previewTabWide.setAttribute("aria-selected", !isTall ? "true" : "false");
  }

  async function renderPreviewForLayout(layoutName) {
    var token = ++previewRenderToken;
    currentImageLayout = (layoutName === "wide") ? "wide" : "tall";
    updatePreviewTabUI();

    previewStatusEl.textContent = "";
    previewStatusEl.className = "preview-status";
    previewLoadingEl.hidden = false;
    previewImgEl.hidden = true;
    previewDownloadBtn.disabled = true;
    previewCopyBtn.disabled = true;

    try {
      var blob = await getCardBlobCached(currentImageLayout);
      if (token !== previewRenderToken) return;
      if (!blob) throw new Error("Blob generation failed");

      if (previewObjectUrl) {
        URL.revokeObjectURL(previewObjectUrl);
      }
      previewObjectUrl = URL.createObjectURL(blob);
      previewImgEl.src = previewObjectUrl;
      previewImgEl.className = "preview-img layout-" + currentImageLayout;
      previewImgEl.hidden = false;
      previewLoadingEl.hidden = true;
      previewDownloadBtn.disabled = false;
      previewCopyBtn.disabled = false;
    } catch (err) {
      if (token !== previewRenderToken) return;
      previewLoadingEl.hidden = true;
      previewStatusEl.textContent = T.imageError(err.message);
      previewStatusEl.className = "preview-status error";
    }
  }

  function switchPreviewLayout(layoutName) {
    if (currentImageLayout === layoutName && !previewImgEl.hidden) return;
    savePrefs({ imageLayout: layoutName === "wide" ? "wide" : "tall" });
    renderPreviewForLayout(layoutName);
  }

  async function executeDownloadOrShare(layoutName) {
    if (filledCount() === 0) return;

    previewDownloadBtn.disabled = true;
    previewDownloadBtn.textContent = T.generating;

    try {
      var blob = await getCardBlobCached(layoutName);
      var isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
      var shared = false;

      if (isMobile && navigator.canShare) {
        try {
          var file = new File([blob], getDownloadFilename(layoutName), { type: "image/png" });
          if (navigator.canShare({ files: [file] })) {
            await navigator.share({ files: [file] });
            shared = true;
            previewStatusEl.textContent = T.shared;
            warnEl.textContent = T.shared;
            logShare("image_share_" + layoutName);
          }
        } catch (e) {
          if (e && e.name === "AbortError") {
            shared = true;
          }
        }
      }

      if (!shared) {
        downloadCardBlob(blob, layoutName);
        previewStatusEl.textContent = T.imageSaved;
        warnEl.textContent = T.imageSaved;
        logShare("image_save_" + layoutName);
      }
    } catch (err) {
      previewStatusEl.textContent = T.imageError(err.message);
      previewStatusEl.className = "preview-status error";
    } finally {
      previewDownloadBtn.disabled = false;
      previewDownloadBtn.textContent = T.downloadImage;
    }
  }

  function saveAsImage() {
    if (filledCount() === 0) return;
    previewLastFocusedEl = document.activeElement;
    ensurePreviewModal();
    previewModalEl.classList.add("open");
    syncBodyModalState();
    var closeBtn = previewModalEl.querySelector("#previewModalClose");
    if (closeBtn) closeBtn.focus();
    renderPreviewForLayout(currentImageLayout);
  }

  // ════════════════════════════════════════
  //  Events & Init
  // ════════════════════════════════════════

  // Modal events
  modalClose.addEventListener("click", closeModal);
  modalOverlay.addEventListener("click", function (e) {
    if (e.target === modalOverlay) closeModal();
  });

  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape") return;
    if (previewModalEl && previewModalEl.classList.contains("open")) {
      closePreviewModal();
    } else if (modalOverlay.classList.contains("open")) {
      closeModal();
    }
  });

  // Search
  searchBtn.addEventListener("click", doSearch);
  searchInput.addEventListener("keydown", function (e) {
    if (e.key === "Enter" && !e.isComposing && e.keyCode !== 229) {
      doSearch();
    }
  });
  if (colorFilterEl) {
    colorFilterEl.addEventListener("click", function (e) {
      var btn = e.target.closest(".color-chip");
      if (!btn || !btn.dataset.color) return;
      selectedColors = Core.normalizeSelectedColors(selectedColors, btn.dataset.color);
      syncColorChipsUI();
      if (modalOverlay.classList.contains("open")) {
        if (hasSearchCriteria()) {
          doSearch();
        } else {
          abortActiveSearch();
          setStatus("");
          resultsEl.replaceChildren();
        }
      }
    });
  }
  if (allLangCheck) {
    allLangCheck.addEventListener("change", function () {
      savePrefs({ allLang: Boolean(allLangCheck.checked) });
      if (modalOverlay.classList.contains("open") && hasSearchCriteria()) {
        doSearch();
      }
    });
  }
  if (yearFilterCheck) {
    yearFilterCheck.addEventListener("change", function () {
      savePrefs({ yearFilter: Boolean(yearFilterCheck.checked) });
      if (modalOverlay.classList.contains("open")) {
        if (hasSearchCriteria()) {
          doSearch();
        } else {
          abortActiveSearch();
          setStatus("");
          resultsEl.replaceChildren();
        }
      }
    });
  }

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
