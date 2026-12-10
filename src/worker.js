/**
 * 私を作ったマジック9枚 — Cloudflare Worker
 *
 * - 静的アセット配信（env.ASSETS）＋ セキュリティヘッダ付与
 * - 共有URL（?c=... / ?ids=...）アクセス時にクローラーの User-Agent に応じて OGP レイアウトを自動出し分け
 *   - X / Bluesky / Reddit 等（横長1.91:1固定）: 横長 5+4 大カード版（1200x630）
 *   - Discord / LINE / Slack / Misskey 等（縦長対応）: 縦長 3x3 超大カード版（960x1380）
 * - /api/og で日英別背景テンプレートに Scryfall 高精細画像（normal、最大9枚）を合成し JPEG 返却＆エッジキャッシュ
 * - Scryfall API はバッチ検索 / cards/collection で 1 リクエストに集約
 * - Images Binding 未有効・取得失敗時は日英別の静的 og-image-{ja,en}.png へ安全にフォールバック
 */

const SITE_ORIGIN = "https://9cards.so1ro.com";
const MAX_CARDS = 9;

export const LAYOUTS = {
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
    bg: {
      classic: {
        ja: "/og-bg-wide-ja.png",
        en: "/og-bg-wide-en.png",
      },
      "2026": {
        ja: "/og-bg-wide-2026-ja.png",
        en: "/og-bg-wide-2026-en.png",
      },
    },
  },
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
    bg: {
      classic: {
        ja: "/og-bg-tall-ja.png",
        en: "/og-bg-tall-en.png",
      },
      "2026": {
        ja: "/og-bg-tall-2026-ja.png",
        en: "/og-bg-tall-2026-en.png",
      },
    },
  },
};

export function resolvePageRoute(pathname) {
  switch (pathname) {
    case "/":
    case "/index.html":
      return { lang: "ja", theme: "classic", pagePath: "/" };
    case "/en":
    case "/en.html":
      return { lang: "en", theme: "classic", pagePath: "/en" };
    case "/2026":
    case "/2026.html":
      return { lang: "ja", theme: "2026", pagePath: "/2026" };
    case "/2026-en":
    case "/2026-en.html":
      return { lang: "en", theme: "2026", pagePath: "/2026-en" };
    default:
      return null;
  }
}

const CODE_RE = /^[a-z0-9]{2,10}:[a-zA-Z0-9★†☆\-]+:[a-z]{2,5}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const SCRYFALL_HEADERS = {
  "User-Agent": "My9CardsMTG/1.0 (+https://9cards.so1ro.com/)",
  Accept: "application/json",
};

export const CSP_VALUE =
  "default-src 'self'; " +
  "script-src 'self' 'unsafe-inline' static.cloudflareinsights.com https://www.googletagmanager.com https://pagead2.googlesyndication.com https://*.googlesyndication.com https://*.adtrafficquality.google https://*.googleadservices.com https://*.google.com https://*.doubleclick.net; " +
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; " +
  "font-src 'self' https://fonts.gstatic.com; " +
  "img-src 'self' data: blob: https://cards.scryfall.io https://*.scryfall.io https://wsrv.nl https://www.googletagmanager.com https://*.google-analytics.com https://*.googlesyndication.com https://*.doubleclick.net https://*.google.com https://*.adtrafficquality.google; " +
  "connect-src 'self' https://api.scryfall.com https://script.google.com https://script.googleusercontent.com static.cloudflareinsights.com cloudflareinsights.com https://www.googletagmanager.com https://*.google-analytics.com https://*.analytics.google.com https://*.googlesyndication.com https://*.google.com https://*.doubleclick.net https://*.adtrafficquality.google; " +
  "frame-src https://*.googlesyndication.com https://*.doubleclick.net https://*.google.com https://*.adtrafficquality.google; " +
  "frame-ancestors 'none'; base-uri 'self'; form-action 'self'";

export function detectOgLayout(userAgent) {
  const ua = typeof userAgent === "string" ? userAgent : "";
  // 縦長 OGP を綺麗にそのまま表示できるクライアントを優先判定
  if (/(discordbot|slackbot|linespider|\bline\/|telegrambot|misskey|mastodon|pleroma)/i.test(ua)) {
    return "tall";
  }
  // 横長 1.91:1 に強制トリミングする SNS クローラー
  if (/(twitterbot|bluesky|cardyb|redditbot|facebookexternalhit|facebot|linkedinbot|embedly)/i.test(ua)) {
    return "wide";
  }
  return "tall";
}

export function parseCardCodes(raw) {
  if (!raw || typeof raw !== "string") return [];
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter((s) => CODE_RE.test(s) || UUID_RE.test(s))
    .slice(0, MAX_CARDS);
}

export function buildBatchSearchQuery(codes) {
  return codes
    .filter((code) => CODE_RE.test(code))
    .map((code) => {
      const [set, num, lang] = code.split(":");
      const cnToken = /^[a-zA-Z0-9]+$/.test(num) ? `cn:${num}` : `cn:"${num}"`;
      return `(set:${set} ${cnToken} lang:${lang})`;
    })
    .join(" OR ");
}

function extractCardImageUrl(card) {
  if (!card) return null;
  if (card.image_uris) {
    return card.image_uris.border_crop || card.image_uris.normal || card.image_uris.small || null;
  }
  if (card.card_faces && card.card_faces[0] && card.card_faces[0].image_uris) {
    return (
      card.card_faces[0].image_uris.border_crop ||
      card.card_faces[0].image_uris.normal ||
      card.card_faces[0].image_uris.small ||
      null
    );
  }
  return null;
}

function applySecurityHeaders(headers) {
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set(
    "Permissions-Policy",
    "geolocation=(), microphone=(), camera=(), payment=(), usb=(), magnetometer=(), gyroscope=(), accelerometer=()"
  );
  headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  headers.set("Content-Security-Policy", CSP_VALUE);
}

async function fallbackOgImage(env, origin, lang, theme, reason) {
  const candidates = [];
  if (theme === "2026") {
    candidates.push(lang === "en" ? "/og-image-2026-en.png" : "/og-image-2026-ja.png");
  }
  candidates.push(lang === "en" ? "/og-image-en.png" : "/og-image-ja.png", "/og-image.png");
  for (const path of candidates) {
    try {
      const res = await env.ASSETS.fetch(new Request(new URL(path, origin)));
      if (res && res.ok) {
        return new Response(res.body, {
          status: 200,
          headers: {
            "Content-Type": res.headers.get("Content-Type") || "image/png",
            "Cache-Control": "public, max-age=300",
            "X-Content-Type-Options": "nosniff",
            "X-OG-Fallback": reason || "1",
          },
        });
      }
    } catch {
      // try next candidate
    }
  }
  return new Response(null, { status: 204 });
}

async function resolveCardImageUrls(codes) {
  const urlMap = new Map();
  const codeItems = codes.filter((c) => CODE_RE.test(c));
  const uuidItems = codes.filter((c) => UUID_RE.test(c));

  const tasks = [];

  if (codeItems.length > 0) {
    const query = buildBatchSearchQuery(codeItems);
    const searchUrl = `https://api.scryfall.com/cards/search?unique=prints&include_multilingual=true&q=${encodeURIComponent(query)}`;
    tasks.push(
      fetch(searchUrl, {
        headers: SCRYFALL_HEADERS,
        cf: { cacheTtl: 86400, cacheEverything: true },
      })
        .then(async (r) => {
          if (!r.ok) {
            console.error("[og] search failed:", r.status);
            return null;
          }
          return r.json();
        })
        .then((data) => {
          if (!data || !Array.isArray(data.data)) return;
          for (const card of data.data) {
            const img = extractCardImageUrl(card);
            if (!img) continue;
            const key = `${(card.set || "").toLowerCase()}:${card.collector_number}:${(card.lang || "").toLowerCase()}`;
            urlMap.set(key, img);
          }
        })
        .catch((err) => {
          console.error("[og] search error:", err?.message || err);
        })
    );
  }

  if (uuidItems.length > 0) {
    tasks.push(
      fetch("https://api.scryfall.com/cards/collection", {
        method: "POST",
        headers: { ...SCRYFALL_HEADERS, "Content-Type": "application/json" },
        body: JSON.stringify({ identifiers: uuidItems.map((id) => ({ id })) }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (!data || !Array.isArray(data.data)) return;
          for (const card of data.data) {
            const img = extractCardImageUrl(card);
            if (img && card.id) {
              urlMap.set(card.id.toLowerCase(), img);
            }
          }
        })
        .catch(() => {})
    );
  }

  await Promise.all(tasks);

  return codes.map((code) => {
    if (CODE_RE.test(code)) {
      const [set, num, lang] = code.split(":");
      return urlMap.get(`${set.toLowerCase()}:${num}:${lang.toLowerCase()}`) || null;
    }
    return urlMap.get(code.toLowerCase()) || null;
  });
}

async function fetchImageBuffer(imageUrl) {
  if (!imageUrl) return null;
  try {
    const resp = await fetch(imageUrl, {
      headers: {
        "User-Agent": SCRYFALL_HEADERS["User-Agent"],
        Accept: "image/*",
      },
      cf: { cacheTtl: 2592000, cacheEverything: true },
    });
    if (!resp.ok) {
      console.error("[og] img fetch failed:", resp.status, imageUrl);
      return null;
    }
    const ct = resp.headers.get("content-type") || "";
    if (!ct.startsWith("image/")) return null;
    return await resp.arrayBuffer();
  } catch (err) {
    console.error("[og] img fetch error:", err?.message || err, imageUrl);
    return null;
  }
}

async function handleOgImage(request, env, ctx) {
  const url = new URL(request.url);
  const lang = url.searchParams.get("lang") === "en" ? "en" : "ja";
  const theme = url.searchParams.get("theme") === "2026" ? "2026" : "classic";
  const layoutParam = url.searchParams.get("layout");
  const layoutName =
    layoutParam === "wide" || layoutParam === "tall"
      ? layoutParam
      : detectOgLayout(request.headers.get("user-agent"));
  const layout = LAYOUTS[layoutName];

  const rawCodes = url.searchParams.get("c") || url.searchParams.get("ids") || "";
  const codes = parseCardCodes(rawCodes);

  if (codes.length === 0) {
    return fallbackOgImage(env, url.origin, lang, theme, "no-codes");
  }
  if (!env.IMAGES) {
    return fallbackOgImage(env, url.origin, lang, theme, "no-images-binding");
  }

  const normalizedKeyUrl = new URL("/api/og", url.origin);
  normalizedKeyUrl.searchParams.set("v", "3");
  normalizedKeyUrl.searchParams.set("theme", theme);
  normalizedKeyUrl.searchParams.set("lang", lang);
  normalizedKeyUrl.searchParams.set("layout", layoutName);
  normalizedKeyUrl.searchParams.set("c", codes.join(","));
  const cacheKey = new Request(normalizedKeyUrl.toString(), { method: "GET" });
  const cache = caches.default;
  try {
    const cached = await cache.match(cacheKey);
    if (cached) {
      return cached;
    }
  } catch {
    // ignore cache read failure
  }

  try {
    const bgPath = layout.bg[theme][lang];
    const [bgResp, imageUrls] = await Promise.all([
      env.ASSETS.fetch(new Request(new URL(bgPath, url.origin))),
      resolveCardImageUrls(codes),
    ]);

    if (!bgResp.ok) {
      return fallbackOgImage(env, url.origin, lang, theme, "bg-" + bgResp.status);
    }

    const validUrls = imageUrls.filter(Boolean);
    if (validUrls.length === 0) {
      return fallbackOgImage(env, url.origin, lang, theme, "no-urls");
    }

    const cardBuffers = await Promise.all(imageUrls.map((u) => fetchImageBuffer(u)));
    const loadedCount = cardBuffers.filter(Boolean).length;
    if (loadedCount === 0) {
      return fallbackOgImage(env, url.origin, lang, theme, "no-buffers");
    }

    const bgBytes = await bgResp.arrayBuffer();
    let pipeline = env.IMAGES.input(new Response(bgBytes).body);

    for (let i = 0; i < cardBuffers.length; i++) {
      const buf = cardBuffers[i];
      if (!buf) continue;
      const col = i % layout.cols;
      const row = Math.floor(i / layout.cols);
      const left = layout.left + col * (layout.cardW + layout.gapX);
      const top = layout.top + row * (layout.cardH + layout.gapY);

      const cardOverlay = env.IMAGES.input(new Response(buf).body).transform({
        width: layout.cardW,
        height: layout.cardH,
        fit: "cover",
      });
      pipeline = pipeline.draw(cardOverlay, { top, left });
    }

    const rendered = await pipeline.output({ format: "image/jpeg", quality: 88 });
    const renderedResp = rendered && typeof rendered.response === "function" ? rendered.response() : null;
    const renderedCt = renderedResp ? renderedResp.headers.get("content-type") || "" : "";

    // 上限到達（429 等）や非画像レスポンス時もエラーにせず静的 OGP へフォールバック
    if (!renderedResp || !renderedResp.ok || !renderedCt.startsWith("image/")) {
      return fallbackOgImage(
        env,
        url.origin,
        lang,
        theme,
        "images-" + (renderedResp ? renderedResp.status : "empty")
      );
    }

    const out = new Response(renderedResp.body, {
      status: 200,
      headers: {
        "Content-Type": "image/jpeg",
        "Cache-Control": "public, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
        "X-OG-Layout": layoutName,
        "X-OG-Theme": theme,
      },
    });

    if (ctx && typeof ctx.waitUntil === "function") {
      try {
        ctx.waitUntil(cache.put(cacheKey, out.clone()));
      } catch {
        // ignore cache write failure
      }
    }
    return out;
  } catch (err) {
    console.error("[og] generation failed:", err);
    return fallbackOgImage(env, url.origin, lang, theme, "error");
  }
}

function rewriteOgMeta(response, { ogImageUrl, ogPageUrl, width, height }) {
  const rewriter = new HTMLRewriter()
    .on('meta[property="og:image"]', {
      element(el) {
        el.setAttribute("content", ogImageUrl);
      },
    })
    .on('meta[property="og:image:width"]', {
      element(el) {
        el.setAttribute("content", String(width));
      },
    })
    .on('meta[property="og:image:height"]', {
      element(el) {
        el.setAttribute("content", String(height));
      },
    })
    .on('meta[name="twitter:image"]', {
      element(el) {
        el.setAttribute("content", ogImageUrl);
      },
    })
    .on('meta[property="og:url"]', {
      element(el) {
        el.setAttribute("content", ogPageUrl);
      },
    });

  return rewriter.transform(response);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (url.pathname === "/api/og") {
      return handleOgImage(request, env, ctx);
    }

    const assetResponse = await env.ASSETS.fetch(request);

    // 3xx リダイレクト等はそのまま返す（例: /en.html -> /en）
    if (assetResponse.status >= 300 && assetResponse.status < 400) {
      return assetResponse;
    }

    const contentType = assetResponse.headers.get("content-type") || "";
    const isHtml = contentType.includes("text/html");
    const route = resolvePageRoute(url.pathname);

    let response = new Response(assetResponse.body, assetResponse);

    if (isHtml && route && assetResponse.status === 200) {
      try {
        const rawCodes = url.searchParams.get("c") || url.searchParams.get("ids") || "";
        const codes = parseCardCodes(rawCodes);
        if (codes.length > 0) {
          const layoutName = detectOgLayout(request.headers.get("user-agent"));
          const layout = LAYOUTS[layoutName];
          const canonicalOrigin = url.hostname === "9cards.so1ro.com" ? SITE_ORIGIN : url.origin;
          const encoded = encodeURIComponent(codes.join(","));
          const themeQuery = route.theme === "2026" ? "theme=2026&" : "";
          const ogImageUrl = `${canonicalOrigin}/api/og?${themeQuery}lang=${route.lang}&layout=${layoutName}&c=${encoded}`;
          const ogPageUrl = `${canonicalOrigin}${route.pagePath}?c=${encoded}`;
          response = rewriteOgMeta(response, {
            ogImageUrl,
            ogPageUrl,
            width: layout.width,
            height: layout.height,
          });
          response.headers.set("Vary", "User-Agent");
        }
      } catch (err) {
        console.error("[og] html rewrite failed:", err);
      }
      response.headers.set("Cache-Control", "public, max-age=300, must-revalidate");
    }

    applySecurityHeaders(response.headers);
    return response;
  },
};
