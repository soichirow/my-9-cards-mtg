(function (root) {
  "use strict";

  var MAX_CARDS = 9;
  var CODE_RE = /^[a-z0-9]{2,10}:[a-zA-Z0-9★†☆\-]+:[a-z]{2,5}$/i;
  var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  var IMAGE_LAYOUTS = {
    tall: {
      width: 960,
      height: 1380,
      cols: 3,
      cardW: 290,
      cardH: 404,
      gapX: 16,
      gapY: 16,
      left: 29,
      top: 68,
      radius: 10
    },
    wide: {
      width: 1200,
      height: 630,
      cols: 5,
      cardW: 212,
      cardH: 295,
      gapX: 14,
      gapY: 14,
      left: 42,
      top: 13,
      radius: 8
    }
  };

  function encodeCard(card) {
    if (!card || !card.set || !card.collector_number || !card.lang) return "";
    return card.set + ":" + card.collector_number + ":" + card.lang;
  }

  function parseCardCodes(raw) {
    if (!raw || typeof raw !== "string") return [];
    return raw
      .split(",")
      .map(function (s) { return s.trim(); })
      .filter(function (s) { return CODE_RE.test(s) || UUID_RE.test(s); })
      .slice(0, MAX_CARDS);
  }

  function normalizeCardCodeKey(code) {
    if (!code || typeof code !== "string") return "";
    return code.trim().toLowerCase();
  }

  function buildBatchSearchQuery(codes) {
    if (!Array.isArray(codes)) return "";
    var seen = Object.create(null);
    return codes
      .filter(function (code) {
        if (!CODE_RE.test(code)) return false;
        var norm = normalizeCardCodeKey(code);
        if (seen[norm]) return false;
        seen[norm] = true;
        return true;
      })
      .map(function (code) {
        var parts = code.split(":");
        var set = parts[0].toLowerCase();
        var num = parts[1];
        var lang = parts[2].toLowerCase();
        var cnToken = /^[a-zA-Z0-9]+$/.test(num) ? ("cn:" + num) : ('cn:"' + num + '"');
        return "(set:" + set + " " + cnToken + " lang:" + lang + ")";
      })
      .join(" OR ");
  }

  function isAllowedDefaultLang(langCode, isEnPage) {
    return isEnPage ? langCode === "en" : (langCode === "ja" || langCode === "en");
  }

  var COLOR_ORDER = ["w", "u", "b", "r", "g"];

  function normalizeSelectedColors(currentColors, toggledColor) {
    var list = Array.isArray(currentColors) ? currentColors.map(function (c) { return String(c).toLowerCase(); }) : [];
    var target = toggledColor ? String(toggledColor).toLowerCase() : "";
    if (!target) {
      if (list.indexOf("c") !== -1) return ["c"];
      return COLOR_ORDER.filter(function (c) { return list.indexOf(c) !== -1; });
    }
    if (target === "c") {
      return list.indexOf("c") !== -1 ? [] : ["c"];
    }
    if (COLOR_ORDER.indexOf(target) === -1) {
      return normalizeSelectedColors(list, "");
    }
    var next = list.filter(function (c) { return c !== "c" && COLOR_ORDER.indexOf(c) !== -1; });
    var idx = next.indexOf(target);
    if (idx !== -1) {
      next.splice(idx, 1);
    } else {
      next.push(target);
    }
    return COLOR_ORDER.filter(function (c) { return next.indexOf(c) !== -1; });
  }

  var JAPANESE_CHAR_RE = /[ぁ-ゖァ-ヺ\u4e00-\u9fff々〆ヵヶ]/;

  function stripJapaneseRuby(text) {
    if (!text || typeof text !== "string") return "";
    return text.replace(/（[ぁ-ゖァ-ヶーゝゞ]+）/g, "");
  }

  function expandJapaneseRubyQuery(rawQuery) {
    var trimmed = typeof rawQuery === "string" ? stripJapaneseRuby(rawQuery).trim() : "";
    if (!trimmed) return "";
    // 引用符ブロック ("...") はそのまま保持し、それ以外を空白分割
    var tokens = trimmed.match(/"[^"]*"|[^\s\u3000]+/g) || [];
    return tokens.map(function (tok) {
      if (tok.charAt(0) === '"') return tok;
      if (/[:=<>/"'()（）]/.test(tok) || tok.charAt(0) === "-" || tok.charAt(0) === "!") return tok;
      if (!/[\u4e00-\u9fff々〆ヵヶ]/.test(tok)) return tok;
      var escaped = tok.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
      var withRuby = escaped.replace(/([\u4e00-\u9fff々〆ヵヶ])(?=.)/g, "$1(?:（[^）]+）)?");
      if (withRuby === escaped) return tok;
      return "name:/" + withRuby + "/";
    }).join(" ");
  }

  function buildUserSearchQuery(opts) {
    var rawQuery = (opts && typeof opts.query === "string") ? opts.query.trim() : "";
    var query = expandJapaneseRubyQuery(rawQuery);
    var colors = normalizeSelectedColors(opts && opts.colors, "");
    var hasYearFilter = Boolean(opts && opts.filterYear && opts.releaseYear);
    if (!query && colors.length === 0 && !hasYearFilter) return "";
    var parts = [];
    if (!opts || !opts.includeAllLangs) {
      var hasJapanese = JAPANESE_CHAR_RE.test(rawQuery);
      parts.push((opts && opts.isEnPage && !hasJapanese) ? "lang:en" : "(lang:ja OR lang:en)");
    }
    if (hasYearFilter) {
      parts.push("year=" + opts.releaseYear);
    }
    if (colors.length > 0) {
      if (colors[0] === "c") {
        parts.push("c:c");
      } else {
        parts.push("c>=" + colors.join(""));
      }
    }
    if (query) {
      // ユーザーが OR を含むクエリを書いた場合に色・年・言語フィルタが漏れないよう括弧で包む
      if (/\bor\b/i.test(query)) {
        parts.push("(" + query + ")");
      } else {
        parts.push(query);
      }
    }
    return parts.join(" ");
  }

  function formatSearchHttpError(status, errBody, isEnPage) {
    var code = errBody && errBody.code ? String(errBody.code) : "";
    if (status === 404 || code === "not_found") {
      return isEnPage
        ? "No matching cards found. Try another spelling or filter."
        : "該当するカードが見つかりませんでした。別の表記や条件でお試しください。";
    }
    if (status === 400 || code === "bad_request") {
      return isEnPage
        ? "Could not understand the search query. Please try a simpler card name."
        : "検索キーワードをうまく解釈できませんでした。シンプルなカード名でお試しください。";
    }
    if (status === 429) {
      return isEnPage
        ? "Search is busy right now. Please wait a moment and try again."
        : "検索が混み合っています。少し待ってからもう一度お試しください。";
    }
    if (status >= 500) {
      return isEnPage
        ? "Card search server (Scryfall) is temporarily unavailable. Please try again shortly."
        : "カード検索サーバー（Scryfall）が一時的に応答していません。少し時間をおいてお試しください。";
    }
    return isEnPage
      ? "Search failed (error " + status + "). Please try again."
      : "検索に失敗しました（エラー " + status + "）。時間をおいてもう一度お試しください。";
  }

  function formatNetworkError(isEnPage) {
    return isEnPage
      ? "Network error. Please check your internet connection and try again."
      : "通信に失敗しました。インターネット接続をご確認のうえ、もう一度お試しください。";
  }

  function getCardImageUrl(card) {
    if (!card) return null;
    if (card.image_uris) {
      return card.image_uris.border_crop || card.image_uris.normal || card.image_uris.small || null;
    }
    if (card.card_faces && card.card_faces[0] && card.card_faces[0].image_uris) {
      var faceUris = card.card_faces[0].image_uris;
      return faceUris.border_crop || faceUris.normal || faceUris.small || null;
    }
    return null;
  }

  function getCardThumbUrl(card) {
    if (!card) return null;
    if (card.image_uris) {
      return card.image_uris.small || card.image_uris.border_crop || card.image_uris.normal || null;
    }
    if (card.card_faces && card.card_faces[0] && card.card_faces[0].image_uris) {
      var faceUris = card.card_faces[0].image_uris;
      return faceUris.small || faceUris.border_crop || faceUris.normal || null;
    }
    return null;
  }

  function getCardDisplayName(card) {
    if (!card) return "";
    if (card.printed_name) return stripJapaneseRuby(card.printed_name);
    if (card.card_faces && card.card_faces[0] && card.card_faces[0].printed_name) {
      return stripJapaneseRuby(card.card_faces[0].printed_name);
    }
    return card.name || "";
  }

  function serializeCardForCache(card) {
    if (!card) return null;
    var cached = {
      id: card.id || "",
      oracle_id: card.oracle_id || "",
      set: card.set || "",
      set_name: card.set_name || "",
      collector_number: card.collector_number || "",
      lang: card.lang || "",
      name: card.name || "",
      printed_name: card.printed_name || "",
      type_line: card.type_line || "",
      prints_search_uri: card.prints_search_uri || ""
    };
    if (card.image_uris) {
      cached.image_uris = {
        border_crop: card.image_uris.border_crop || "",
        normal: card.image_uris.normal || "",
        small: card.image_uris.small || ""
      };
    }
    if (card.card_faces && card.card_faces[0]) {
      var f0 = card.card_faces[0];
      cached.card_faces = [{
        printed_name: f0.printed_name || "",
        image_uris: f0.image_uris ? {
          border_crop: f0.image_uris.border_crop || "",
          normal: f0.image_uris.normal || "",
          small: f0.image_uris.small || ""
        } : undefined
      }];
    }
    return cached;
  }

  function validateCachedSelection(parsed) {
    if (!Array.isArray(parsed) || parsed.length !== MAX_CARDS) return null;
    var sanitized = parsed.map(function (c) {
      if (
        c &&
        typeof c === "object" &&
        typeof c.set === "string" && c.set &&
        typeof c.collector_number === "string" && c.collector_number &&
        typeof c.lang === "string" && c.lang
      ) {
        return c;
      }
      return null;
    });
    var hasAny = sanitized.some(Boolean);
    return hasAny ? sanitized : null;
  }

  function findCardSlotIndex(selected, card) {
    if (!Array.isArray(selected) || !card) return -1;
    var targetCode = encodeCard(card);
    for (var i = 0; i < selected.length; i++) {
      var item = selected[i];
      if (!item) continue;
      if (card.oracle_id && item.oracle_id && item.oracle_id === card.oracle_id) return i;
      if (card.name && item.name && item.name === card.name) return i;
      if (targetCode && encodeCard(item) === targetCode) return i;
    }
    return -1;
  }

  var CANONICAL_SHARE_HOSTS = {
    "soichirow.github.io": true,
    "9cards.so1ro.com": true
  };

  function buildLocalUrl(currentHref, codes) {
    var url = new URL(currentHref);
    url.search = "";
    url.hash = "";
    if (Array.isArray(codes) && codes.length > 0) {
      url.searchParams.set("c", codes.join(","));
    }
    return url.toString();
  }

  function buildShareUrl(opts) {
    opts = opts || {};
    var currentHref = opts.currentHref || "";
    var canonicalHref = opts.canonicalHref || "";
    var codes = Array.isArray(opts.codes) ? opts.codes : [];
    var baseHref = currentHref;
    try {
      var cur = new URL(currentHref);
      if (CANONICAL_SHARE_HOSTS[cur.hostname.toLowerCase()] && canonicalHref) {
        var can = new URL(canonicalHref);
        if (can.protocol === "https:") {
          baseHref = can.toString();
        }
      }
    } catch (e) {
      // fallback to currentHref
    }
    return buildLocalUrl(baseHref, codes);
  }

  root.My9Core = {
    MAX_CARDS: MAX_CARDS,
    CODE_RE: CODE_RE,
    UUID_RE: UUID_RE,
    IMAGE_LAYOUTS: IMAGE_LAYOUTS,
    encodeCard: encodeCard,
    normalizeCardCodeKey: normalizeCardCodeKey,
    parseCardCodes: parseCardCodes,
    buildBatchSearchQuery: buildBatchSearchQuery,
    isAllowedDefaultLang: isAllowedDefaultLang,
    normalizeSelectedColors: normalizeSelectedColors,
    expandJapaneseRubyQuery: expandJapaneseRubyQuery,
    stripJapaneseRuby: stripJapaneseRuby,
    buildUserSearchQuery: buildUserSearchQuery,
    formatSearchHttpError: formatSearchHttpError,
    formatNetworkError: formatNetworkError,
    getCardImageUrl: getCardImageUrl,
    getCardThumbUrl: getCardThumbUrl,
    getCardDisplayName: getCardDisplayName,
    serializeCardForCache: serializeCardForCache,
    validateCachedSelection: validateCachedSelection,
    findCardSlotIndex: findCardSlotIndex,
    buildLocalUrl: buildLocalUrl,
    buildShareUrl: buildShareUrl
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
