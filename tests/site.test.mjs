import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import worker, {
  parseCardCodes,
  buildBatchSearchQuery,
  detectOgLayout,
  resolvePageRoute,
  LAYOUTS,
  CSP_VALUE,
} from "../src/worker.js";
import "../core.js";
import "../lang-en.js";

const Core = globalThis.My9Core;
const LangEn = globalThis.SITE_LANG;

const read = (p) => readFileSync(p, "utf8");

test("既存URL維持: ルートに必須ファイルと日英・縦横テンプレートが揃っている", () => {
  for (const file of [
    "index.html",
    "en.html",
    "2026.html",
    "2026-en.html",
    "core.js",
    "lang-en.js",
    "app.js",
    "style.css",
    "og-image.png",
    "og-image-ja.png",
    "og-image-en.png",
    "og-image-2026-ja.png",
    "og-image-2026-en.png",
    "og-bg-wide-ja.png",
    "og-bg-wide-en.png",
    "og-bg-tall-ja.png",
    "og-bg-tall-en.png",
    "og-bg-wide-2026-ja.png",
    "og-bg-wide-2026-en.png",
    "og-bg-tall-2026-ja.png",
    "og-bg-tall-2026-en.png",
    "analytics.js",
    "robots.txt",
    "sitemap.xml",
    "ads.txt",
    "_headers",
    "wrangler.jsonc",
    ".assetsignore",
    "src/worker.js",
  ]) {
    assert.equal(existsSync(file), true, `${file} is missing`);
  }
});

test("SEOメタタグ: index.html の canonical / hreflang / OGP / JSON-LD / GA4 が正しい", () => {
  const html = read("index.html");
  assert.match(html, /<link rel="canonical" href="https:\/\/9cards\.so1ro\.com\/">/);
  assert.match(html, /<link rel="alternate" hreflang="ja" href="https:\/\/9cards\.so1ro\.com\/">/);
  assert.match(html, /<link rel="alternate" hreflang="en" href="https:\/\/9cards\.so1ro\.com\/en">/);
  assert.match(html, /<link rel="alternate" hreflang="x-default" href="https:\/\/9cards\.so1ro\.com\/">/);
  assert.match(html, /<meta property="og:url" content="https:\/\/9cards\.so1ro\.com\/">/);
  assert.match(html, /<meta property="og:image" content="https:\/\/9cards\.so1ro\.com\/og-image-ja\.png">/);
  assert.match(html, /<meta name="twitter:image" content="https:\/\/9cards\.so1ro\.com\/og-image-ja\.png">/);
  assert.match(html, /googletagmanager\.com\/gtag\/js\?id=G-0VL077X91B/);
  assert.match(html, /<script src="analytics\.js" defer><\/script>/);
  assert.match(html, /ca-pub-3478445572654677/);
  assert.doesNotMatch(html, /soichirow\.github\.io\/my-9-cards-mtg/);

  const ldMatch = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  assert.ok(ldMatch, "JSON-LD missing");
  const ld = JSON.parse(ldMatch[1]);
  assert.equal(ld["@graph"][0]["@type"], "WebApplication");
  assert.equal(ld["@graph"][0].url, "https://9cards.so1ro.com/");
  assert.equal(ld["@graph"][1]["@type"], "FAQPage");
});

test("SEOメタタグ: en.html の canonical / hreflang / OGP / JSON-LD / GA4 が正しい", () => {
  const html = read("en.html");
  assert.match(html, /<link rel="canonical" href="https:\/\/9cards\.so1ro\.com\/en">/);
  assert.match(html, /<link rel="alternate" hreflang="ja" href="https:\/\/9cards\.so1ro\.com\/">/);
  assert.match(html, /<link rel="alternate" hreflang="en" href="https:\/\/9cards\.so1ro\.com\/en">/);
  assert.match(html, /<meta property="og:url" content="https:\/\/9cards\.so1ro\.com\/en">/);
  assert.match(html, /<meta property="og:image" content="https:\/\/9cards\.so1ro\.com\/og-image-en\.png">/);
  assert.match(html, /<meta name="twitter:image" content="https:\/\/9cards\.so1ro\.com\/og-image-en\.png">/);
  assert.match(html, /<meta name="twitter:card" content="summary_large_image">/);
  assert.match(html, /googletagmanager\.com\/gtag\/js\?id=G-0VL077X91B/);
  assert.doesNotMatch(html, /soichirow\.github\.io\/my-9-cards-mtg/);

  const ldMatch = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  assert.ok(ldMatch, "JSON-LD missing");
  const ld = JSON.parse(ldMatch[1]);
  assert.equal(ld["@graph"][0].url, "https://9cards.so1ro.com/en");
});

test("robots.txt と sitemap.xml の整合性", () => {
  const robots = read("robots.txt");
  assert.match(robots, /User-agent: \*/);
  assert.match(robots, /Allow: \//);
  assert.match(robots, /Sitemap: https:\/\/9cards\.so1ro\.com\/sitemap\.xml/);

  const sitemap = read("sitemap.xml");
  assert.match(sitemap, /<loc>https:\/\/9cards\.so1ro\.com\/<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/9cards\.so1ro\.com\/en<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/9cards\.so1ro\.com\/2026<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/9cards\.so1ro\.com\/2026-en<\/loc>/);
  assert.doesNotMatch(sitemap, /<priority>/);
  assert.doesNotMatch(sitemap, /<changefreq>/);
});

test("wrangler.jsonc と _headers と .assetsignore の整合性", () => {
  const wrangler = JSON.parse(read("wrangler.jsonc"));
  assert.equal(wrangler.name, "my-9-cards-mtg");
  assert.equal(wrangler.main, "src/worker.js");
  assert.equal(wrangler.assets.directory, ".");
  assert.equal(wrangler.assets.binding, "ASSETS");
  assert.ok(Array.isArray(wrangler.assets.run_worker_first));
  assert.ok(wrangler.assets.run_worker_first.includes("/"));
  assert.ok(wrangler.assets.run_worker_first.includes("/en"));
  assert.ok(wrangler.assets.run_worker_first.includes("/2026"));
  assert.ok(wrangler.assets.run_worker_first.includes("/2026-en"));
  assert.ok(wrangler.assets.run_worker_first.includes("/api/*"));
  assert.equal(wrangler.images.binding, "IMAGES");
  assert.equal(wrangler.routes[0].pattern, "9cards.so1ro.com");
  assert.equal(wrangler.routes[0].custom_domain, true);

  const headers = read("_headers");
  assert.match(headers, /https:\/\/api\.scryfall\.com/);
  assert.match(headers, /https:\/\/cards\.scryfall\.io/);
  assert.match(headers, /https:\/\/wsrv\.nl/);
  assert.match(headers, /https:\/\/script\.google\.com/);
  assert.match(headers, /https:\/\/www\.googletagmanager\.com/);

  const ignore = read(".assetsignore");
  assert.match(ignore, /^src$/m);
  assert.match(ignore, /^gas$/m);
  assert.match(ignore, /^wrangler\.jsonc$/m);
});

test("SNSクローラー別のレイアウト自動判定: 縦長対応クライアント以外は wide を既定にする", () => {
  assert.equal(detectOgLayout("Twitterbot/1.0"), "wide");
  assert.equal(detectOgLayout("Mozilla/5.0 (compatible; Bluesky Cardyb/1.1)"), "wide");
  assert.equal(detectOgLayout("redditbot/1.0"), "wide");
  assert.equal(detectOgLayout("facebookexternalhit/1.1"), "wide");
  assert.equal(detectOgLayout("WhatsApp/2.23"), "wide");
  assert.equal(detectOgLayout(""), "wide");
  assert.equal(detectOgLayout("Mozilla/5.0 (compatible; Discordbot/2.0)"), "tall");
  assert.equal(detectOgLayout("Slackbot-LinkExpanding 1.0"), "tall");
  assert.equal(detectOgLayout("facebookexternalhit/1.1;line-poker/1.0 Line/10.0"), "tall");
  assert.equal(detectOgLayout("Linespider/1.0"), "tall");
});

test("Worker パース・バリデーション: 正常コードと旧UUIDを受け入れ、不正値を除外する", () => {
  const codes = parseCardCodes(
    "lea:161:en, mh2:232:ja, invalid/../../path, 12345678-1234-1234-1234-1234567890ab, bad:code"
  );
  assert.deepEqual(codes, [
    "lea:161:en",
    "mh2:232:ja",
    "12345678-1234-1234-1234-1234567890ab",
  ]);
  assert.equal(
    buildBatchSearchQuery(codes),
    "(set:lea cn:161 lang:en) OR (set:mh2 cn:232 lang:ja)"
  );
  assert.equal(buildBatchSearchQuery(["https://evil.example/"]), "");
});

test("Worker パース: 最大9枚までに制限する", () => {
  const raw = Array.from({ length: 12 }, (_, i) => `lea:${i + 1}:en`).join(",");
  assert.equal(parseCardCodes(raw).length, 9);
});

test("上限到達・Images例外時もエラーにならず 200 OK の日英静的 OGP へフォールバックする", async () => {
  const fakeAssets = {
    async fetch(req) {
      const p = new URL(req.url).pathname;
      if (p === "/og-image-ja.png") return new Response("JA_PNG", { status: 200, headers: { "Content-Type": "image/png" } });
      if (p === "/og-image-en.png") return new Response("EN_PNG", { status: 200, headers: { "Content-Type": "image/png" } });
      return new Response("BG_PNG", { status: 200, headers: { "Content-Type": "image/png" } });
    },
  };
  // Images Binding 無し（未有効）でも 200 OK でフォールバック
  const resJa = await worker.fetch(
    new Request("https://9cards.so1ro.com/api/og?lang=ja&c=lea:161:en"),
    { ASSETS: fakeAssets }
  );
  assert.equal(resJa.status, 200);
  assert.equal(resJa.headers.get("content-type"), "image/png");
  assert.equal(await resJa.text(), "JA_PNG");

  const resEn = await worker.fetch(
    new Request("https://9cards.so1ro.com/api/og?lang=en&c=lea:161:en"),
    { ASSETS: fakeAssets }
  );
  assert.equal(resEn.status, 200);
  assert.equal(await resEn.text(), "EN_PNG");
});

test("2026年版: ルート判定・SEOメタ・専用storageKey・専用フォールバックが正しい", async () => {
  assert.deepEqual(resolvePageRoute("/2026"), { lang: "ja", theme: "2026", pagePath: "/2026" });
  assert.deepEqual(resolvePageRoute("/2026-en"), { lang: "en", theme: "2026", pagePath: "/2026-en" });

  const ja = read("2026.html");
  assert.match(ja, /<link rel="canonical" href="https:\/\/9cards\.so1ro\.com\/2026">/);
  assert.match(ja, /<meta property="og:image" content="https:\/\/9cards\.so1ro\.com\/og-image-2026-ja\.png">/);
  assert.match(ja, /storageKey:\s*"my9cards_2026_ids"/);
  assert.match(ja, /id="yearFilterCheck"/);
  assert.match(ja, /#2026年のマジック9枚 #My9MTGCards2026 #MTG/);
  assert.doesNotMatch(ja, /shareText:.*#私を作ったマジック9枚/);

  const en = read("2026-en.html");
  assert.match(en, /<link rel="canonical" href="https:\/\/9cards\.so1ro\.com\/2026-en">/);
  assert.match(en, /<meta property="og:image" content="https:\/\/9cards\.so1ro\.com\/og-image-2026-en\.png">/);
  assert.match(en, /storageKey:\s*"my9cards_2026_ids"/);
  assert.match(en, /#My9MTGCards2026 #2026年のマジック9枚 #MTG/);

  const fakeAssets = {
    async fetch(req) {
      const p = new URL(req.url).pathname;
      if (p === "/og-image-2026-ja.png") return new Response("JA_2026", { status: 200, headers: { "Content-Type": "image/png" } });
      if (p === "/og-image-2026-en.png") return new Response("EN_2026", { status: 200, headers: { "Content-Type": "image/png" } });
      return new Response("OTHER", { status: 404 });
    },
  };
  const r2026Ja = await worker.fetch(
    new Request("https://9cards.so1ro.com/api/og?theme=2026&lang=ja&c=lea:161:en"),
    { ASSETS: fakeAssets }
  );
  assert.equal(r2026Ja.status, 200);
  assert.equal(await r2026Ja.text(), "JA_2026");

  const r2026En = await worker.fetch(
    new Request("https://9cards.so1ro.com/api/og?theme=2026&lang=en&c=lea:161:en"),
    { ASSETS: fakeAssets }
  );
  assert.equal(r2026En.status, 200);
  assert.equal(await r2026En.text(), "EN_2026");
});

test("全4ページにペアロン・EDHオタクカード一覧へのフッターリンクとPR表記付きAmazonリンクがある", () => {
  for (const file of ["index.html", "en.html", "2026.html", "2026-en.html"]) {
    const html = read(file);
    assert.match(html, /https:\/\/pearon\.so1ro\.com\//, `${file} missing Pearon link`);
    assert.match(html, /https:\/\/commander-hareruya\.so1ro\.com\//, `${file} missing EDH Otaku card link`);
    assert.match(html, /https:\/\/link\.amazon\/B08zqgmBK/, `${file} missing Amazon PR link`);
    assert.match(html, /rel="noopener sponsored"/, `${file} missing sponsored attribute on Amazon link`);
    assert.match(html, /class="promo-section"/, `${file} missing promo section`);
  }
});

test("core.js の純粋関数群が仕様どおりに動作する", () => {
  assert.ok(Core, "globalThis.My9Core should be defined");
  assert.equal(Core.MAX_CARDS, 9);

  const bolt = {
    id: "11111111-2222-3333-4444-555555555555",
    oracle_id: "ora-bolt",
    set: "lea",
    collector_number: "161",
    lang: "en",
    name: "Lightning Bolt",
    printed_name: "稲妻",
    image_uris: { border_crop: "https://cards.scryfall.io/border_crop/bolt.jpg", normal: "https://cards.scryfall.io/normal/bolt.jpg" },
  };
  assert.equal(Core.encodeCard(bolt), "lea:161:en");
  assert.equal(Core.encodeCard(null), "");

  assert.deepEqual(
    Core.parseCardCodes("lea:161:en, lea:161:en, bad/input, mh2:232★:ja"),
    ["lea:161:en", "lea:161:en", "mh2:232★:ja"]
  );
  // 重複コードはバッチ検索クエリでは 1 回に集約される
  assert.equal(
    Core.buildBatchSearchQuery(["lea:161:en", "lea:161:en", "mh2:232★:ja"]),
    '(set:lea cn:161 lang:en) OR (set:mh2 cn:"232★" lang:ja)'
  );

  // 検索クエリ組み立て（JA / EN / 2026 / 他言語 / 日本語ルビ対応）
  assert.equal(
    Core.buildUserSearchQuery({ query: "稲妻", includeAllLangs: false, isEnPage: false, filterYear: false, releaseYear: "" }),
    "(lang:ja OR lang:en) name:/稲(?:（[^）]+）)?妻/"
  );
  assert.equal(
    Core.buildUserSearchQuery({ query: "ウスロスの調査船", includeAllLangs: false, isEnPage: false, filterYear: false, releaseYear: "" }),
    "(lang:ja OR lang:en) name:/ウスロスの調(?:（[^）]+）)?査(?:（[^）]+）)?船/"
  );
  assert.equal(
    Core.buildUserSearchQuery({ query: "ウスロス　調査船", includeAllLangs: false, isEnPage: false, filterYear: false, releaseYear: "" }),
    "(lang:ja OR lang:en) ウスロス name:/調(?:（[^）]+）)?査(?:（[^）]+）)?船/"
  );
  assert.equal(
    Core.buildUserSearchQuery({ query: "t:creature 調査船", includeAllLangs: false, isEnPage: false, filterYear: false, releaseYear: "" }),
    "(lang:ja OR lang:en) t:creature name:/調(?:（[^）]+）)?査(?:（[^）]+）)?船/"
  );
  assert.equal(
    Core.getCardDisplayName({ name: "Uthros Research Craft", printed_name: "ウスロスの調（ちょう）査（さ）船（せん）" }),
    "ウスロスの調査船"
  );
  assert.equal(
    Core.buildUserSearchQuery({ query: "Bolt", includeAllLangs: false, isEnPage: true, filterYear: true, releaseYear: "2026" }),
    "lang:en year=2026 Bolt"
  );
  assert.equal(
    Core.buildUserSearchQuery({ query: "Bolt", includeAllLangs: true, isEnPage: true, filterYear: false, releaseYear: "2026" }),
    "Bolt"
  );
  assert.equal(Core.buildUserSearchQuery({ query: "   " }), "");

  assert.equal(Core.isAllowedDefaultLang("ja", false), true);
  assert.equal(Core.isAllowedDefaultLang("en", false), true);
  assert.equal(Core.isAllowedDefaultLang("fr", false), false);
  assert.equal(Core.isAllowedDefaultLang("ja", true), false);
  assert.equal(Core.isAllowedDefaultLang("en", true), true);

  // 画像 URL・表示名（通常 & 両面カード）
  assert.equal(Core.getCardImageUrl(bolt), "https://cards.scryfall.io/border_crop/bolt.jpg");
  assert.equal(Core.getCardDisplayName(bolt), "稲妻");

  const dfc = {
    name: "Delver of Secrets // Insectile Aberration",
    card_faces: [
      { printed_name: "秘密を掘り下げる者", image_uris: { border_crop: "https://cards.scryfall.io/border_crop/delver.jpg" } },
    ],
  };
  assert.equal(Core.getCardImageUrl(dfc), "https://cards.scryfall.io/border_crop/delver.jpg");
  assert.equal(Core.getCardDisplayName(dfc), "秘密を掘り下げる者");

  // キャッシュシリアライズ & バリデーション（壊れた要素は null へサニタイズ）
  const cached = Core.serializeCardForCache(bolt);
  assert.equal(cached.oracle_id, "ora-bolt");
  assert.equal(cached.image_uris.border_crop, "https://cards.scryfall.io/border_crop/bolt.jpg");
  const validSlots = [cached, null, null, null, null, null, null, null, null];
  assert.deepEqual(Core.validateCachedSelection(validSlots), validSlots);
  const dirtySlots = [cached, {}, "bad", { set: "lea" }, null, null, null, null, null];
  assert.deepEqual(Core.validateCachedSelection(dirtySlots), validSlots);
  assert.equal(Core.validateCachedSelection([null, null, null, null, null, null, null, null, null]), null);
  assert.equal(Core.validateCachedSelection([cached]), null);

  // 配置済みスロット検出（重複選択可でも案内表示用）
  assert.equal(Core.findCardSlotIndex(validSlots, { oracle_id: "ora-bolt" }), 0);
  assert.equal(Core.findCardSlotIndex(validSlots, { oracle_id: "other", name: "Black Lotus", set: "lea", collector_number: "232", lang: "en" }), -1);
});

test("lang-en.js と全4HTMLのスクリプト読み込み順が正しい", () => {
  assert.ok(LangEn, "globalThis.SITE_LANG should be loaded from lang-en.js");
  assert.equal(LangEn.versionsCount(1), "1 version");
  assert.equal(LangEn.versionsCount(3), "3 versions");
  assert.equal(LangEn.restoredAll(1), "Restored 1 card");
  assert.equal(LangEn.restoredAll(9), "Restored 9 cards");
  assert.equal(LangEn.inSlotBadge(2), "In slot #2");

  for (const file of ["index.html", "2026.html"]) {
    const html = read(file);
    const iCore = html.search(/<script src="core\.js(\?v=[^"]+)?"><\/script>/);
    const iApp = html.search(/<script src="app\.js(\?v=[^"]+)?"><\/script>/);
    assert.ok(iCore !== -1 && iApp !== -1, `${file} missing core.js or app.js`);
    assert.ok(iCore < iApp, `${file} script order invalid`);
    assert.match(html, /href="style\.css\?v=[^"]+"/, `${file} missing cache-busted style.css`);
  }
  for (const file of ["en.html", "2026-en.html"]) {
    const html = read(file);
    const iCore = html.search(/<script src="core\.js(\?v=[^"]+)?"><\/script>/);
    const iLang = html.search(/<script src="lang-en\.js(\?v=[^"]+)?"><\/script>/);
    const iApp = html.search(/<script src="app\.js(\?v=[^"]+)?"><\/script>/);
    assert.ok(iCore !== -1 && iLang !== -1 && iApp !== -1, `${file} missing core.js / lang-en.js / app.js`);
    assert.ok(iCore < iLang && iLang < iApp, `${file} script order invalid`);
    assert.match(html, /href="style\.css\?v=[^"]+"/, `${file} missing cache-busted style.css`);
  }
});

test("SSOT整合性: _headers の CSP と worker.js の CSP_VALUE が完全一致する", () => {
  const headers = read("_headers");
  const match = headers.match(/^\s*Content-Security-Policy:\s*(.+)$/m);
  assert.ok(match, "_headers missing Content-Security-Policy");
  assert.equal(match[1].trim(), CSP_VALUE);
});

test("SSOT整合性: core.js の IMAGE_LAYOUTS と worker.js の LAYOUTS の座標・サイズが完全一致する", () => {
  for (const key of ["tall", "wide"]) {
    for (const prop of ["width", "height", "cols", "cardW", "cardH", "gapX", "gapY", "left", "top"]) {
      assert.equal(
        Core.IMAGE_LAYOUTS[key][prop],
        LAYOUTS[key][prop],
        `Mismatch in layout ${key}.${prop}`
      );
    }
  }
});

test("DOM安全性: app.js が危険な HTML 注入 API を使用していない", () => {
  const appJs = read("app.js");
  assert.doesNotMatch(appJs, /\.innerHTML\b|\.outerHTML\b|insertAdjacentHTML|document\.write/);
});

test("色フィルタ: トグル・無色排他・クエリ生成（空欄+色/2026年対応）が正しい", () => {
  assert.deepEqual(Core.normalizeSelectedColors([], "r"), ["r"]);
  assert.deepEqual(Core.normalizeSelectedColors(["r"], "u"), ["u", "r"]);
  assert.deepEqual(Core.normalizeSelectedColors(["u", "r"], "r"), ["u"]);
  // 無色は WUBRG と排他
  assert.deepEqual(Core.normalizeSelectedColors(["u", "r"], "c"), ["c"]);
  assert.deepEqual(Core.normalizeSelectedColors(["c"], "g"), ["g"]);
  assert.deepEqual(Core.normalizeSelectedColors(["c"], "c"), []);

  // 空欄でも色があれば検索クエリが組み立てられる
  assert.equal(
    Core.buildUserSearchQuery({ query: "", colors: ["r"], includeAllLangs: false, isEnPage: false, filterYear: false, releaseYear: "" }),
    "(lang:ja OR lang:en) c>=r"
  );
  assert.equal(
    Core.buildUserSearchQuery({ query: "ドラゴン", colors: ["r", "g"], includeAllLangs: false, isEnPage: false, filterYear: true, releaseYear: "2026" }),
    "(lang:ja OR lang:en) year=2026 c>=rg ドラゴン"
  );
  assert.equal(
    Core.buildUserSearchQuery({ query: "", colors: ["c"], includeAllLangs: false, isEnPage: true, filterYear: false, releaseYear: "" }),
    "lang:en c:c"
  );
  assert.equal(
    Core.buildUserSearchQuery({ query: "", colors: [], includeAllLangs: false, isEnPage: false, filterYear: true, releaseYear: "2026" }),
    "(lang:ja OR lang:en) year=2026"
  );

  // 全4HTMLに6色チップがある
  for (const file of ["index.html", "2026.html", "en.html", "2026-en.html"]) {
    const html = read(file);
    assert.match(html, /id="colorFilter"/, `${file} missing #colorFilter`);
    for (const c of ["w", "u", "b", "r", "g", "c"]) {
      assert.match(html, new RegExp(`data-color="${c}"`), `${file} missing color chip ${c}`);
    }
  }
});

test("エラー文の日本語化・ローカライズ: Scryfall生の英語エラー文を出さない", () => {
  const ja404 = Core.formatSearchHttpError(404, { code: "not_found", details: "Your query didn't match any cards." }, false);
  assert.match(ja404, /見つかりませんでした/);
  assert.doesNotMatch(ja404, /Your query/);

  const ja400 = Core.formatSearchHttpError(400, { code: "bad_request", details: "All of your terms were ignored." }, false);
  assert.match(ja400, /解釈できませんでした/);

  const ja429 = Core.formatSearchHttpError(429, null, false);
  assert.match(ja429, /混み合って/);

  const ja503 = Core.formatSearchHttpError(503, null, false);
  assert.match(ja503, /応答していません/);

  const jaNet = Core.formatNetworkError(false);
  assert.match(jaNet, /通信に失敗しました/);

  const en404 = Core.formatSearchHttpError(404, { code: "not_found" }, true);
  assert.match(en404, /No matching cards found/);
  const enNet = Core.formatNetworkError(true);
  assert.match(enNet, /Network error/);
});

test("動的OGP 9枚合成: Cloudflare Images の 1パス最大5枚制限に合わせて 5枚+4枚の2パスで合成する", async () => {
  const originalFetch = globalThis.fetch;
  const originalCaches = globalThis.caches;
  const passDrawCounts = [];
  const passFormats = [];

  try {
    globalThis.caches = {
      default: {
        async match() { return null; },
        async put() {},
      },
    };
    const nineCards = Array.from({ length: 9 }, (_, i) => ({
      set: "lea",
      collector_number: String(i + 1),
      lang: "en",
      image_uris: { border_crop: `https://cards.scryfall.io/border_crop/${i + 1}.jpg` },
    }));
    globalThis.fetch = async (url) => {
      const s = String(url);
      if (s.includes("api.scryfall.com/cards/search")) {
        return new Response(JSON.stringify({ data: nineCards }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(new Uint8Array([1, 2, 3, 4]), {
        status: 200,
        headers: { "Content-Type": "image/jpeg" },
      });
    };

    const fakeAssets = {
      async fetch() {
        return new Response(new Uint8Array([9, 9, 9]), {
          status: 200,
          headers: { "Content-Type": "image/png" },
        });
      },
    };
    const fakeImages = {
      input() {
        let draws = 0;
        const pipe = {
          transform() { return pipe; },
          draw() { draws++; return pipe; },
          async output(opts) {
            passDrawCounts.push(draws);
            passFormats.push(opts.format);
            return {
              response() {
                return new Response(new Uint8Array([7, 7, 7]), {
                  status: 200,
                  headers: { "Content-Type": opts.format },
                });
              },
            };
          },
        };
        return pipe;
      },
    };

    const raw = nineCards.map((c) => `${c.set}:${c.collector_number}:${c.lang}`).join(",");
    const res = await worker.fetch(
      new Request(`https://9cards.so1ro.com/api/og?theme=2026&lang=ja&layout=wide&c=${encodeURIComponent(raw)}`),
      { ASSETS: fakeAssets, IMAGES: fakeImages }
    );
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("content-type"), "image/jpeg");
    assert.deepEqual(passDrawCounts, [5, 4]);
    assert.deepEqual(passFormats, ["image/png", "image/jpeg"]);
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.caches = originalCaches;
  }
});

test("レビュー反映ガード: OR括弧包み・ふりがなコピペ・!構文・英語版日本語検索・大小文字コレクター番号", () => {
  // OR を含む検索で色・年・言語の絞り込みが漏れない
  assert.equal(
    Core.buildUserSearchQuery({ query: "bolt or shock", colors: ["r"], includeAllLangs: false, isEnPage: true, filterYear: false, releaseYear: "" }),
    "lang:en c>=r (bolt or shock)"
  );
  // 英語版ページでも日本語入力なら日英検索へ自動拡張
  assert.equal(
    Core.buildUserSearchQuery({ query: "稲妻", colors: [], includeAllLangs: false, isEnPage: true, filterYear: false, releaseYear: "" }),
    "(lang:ja OR lang:en) name:/稲(?:（[^）]+）)?妻/"
  );
  // ルビ付きコピペ検索でも 404 にならない
  assert.equal(
    Core.expandJapaneseRubyQuery("ウスロスの調（ちょう）査（さ）船（せん）"),
    "name:/ウスロスの調(?:（[^）]+）)?査(?:（[^）]+）)?船/"
  );
  // カタカナルビも除去
  assert.equal(Core.stripJapaneseRuby("極（ギガ）限（MAX）"), "極限（MAX）");
  assert.equal(Core.stripJapaneseRuby("極（ギガ）限（ゲン）"), "極限");
  // !完全一致や引用句を壊さない
  assert.equal(Core.expandJapaneseRubyQuery("!稲妻"), "!稲妻");
  assert.equal(Core.expandJapaneseRubyQuery('"Black Lotus"'), '"Black Lotus"');
  // core.js と worker.js のコードパース・クエリ生成が完全一致（重複除去・大文字コレクター番号含む）
  const sample = "plst:CLB-662:en, plst:clb-662:en, lea:161:en";
  assert.deepEqual(Core.parseCardCodes(sample), parseCardCodes(sample));
  assert.equal(
    Core.buildBatchSearchQuery(Core.parseCardCodes(sample)),
    buildBatchSearchQuery(parseCardCodes(sample))
  );
});

test("レビュー反映ガード: 部分欠けOGPは長期キャッシュせず、POSTは405、全4HTMLのキャッシュバスターとJSON-LDが整合する", async () => {
  // POST /api/og -> 405
  const postRes = await worker.fetch(
    new Request("https://9cards.so1ro.com/api/og?c=lea:161:en", { method: "POST" }),
    { ASSETS: { async fetch() { return new Response("", { status: 404 }); } } }
  );
  assert.equal(postRes.status, 405);

  // 一部カード画像取得失敗時は cache.put せず max-age=300 になる
  const originalFetch = globalThis.fetch;
  const originalCaches = globalThis.caches;
  let putCalls = 0;
  try {
    globalThis.caches = {
      default: {
        async match() { return null; },
        async put() { putCalls++; },
      },
    };
    globalThis.fetch = async (url) => {
      const s = String(url);
      if (s.includes("api.scryfall.com/cards/search")) {
        return new Response(
          JSON.stringify({
            data: [
              { set: "plst", collector_number: "CLB-662", lang: "en", image_uris: { border_crop: "https://cards.scryfall.io/ok.jpg" } },
              { set: "lea", collector_number: "161", lang: "en", image_uris: { border_crop: "https://cards.scryfall.io/fail.jpg" } },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      if (s.includes("fail.jpg")) return new Response("err", { status: 500 });
      return new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { "Content-Type": "image/jpeg" } });
    };
    const fakeAssets = { async fetch() { return new Response(new Uint8Array([9, 9]), { status: 200, headers: { "Content-Type": "image/png" } }); } };
    const fakeImages = {
      input() {
        const pipe = {
          transform() { return pipe; },
          draw() { return pipe; },
          async output(opts) {
            return { response: () => new Response(new Uint8Array([7]), { status: 200, headers: { "Content-Type": opts.format } }) };
          },
        };
        return pipe;
      },
    };
    const res = await worker.fetch(
      new Request("https://9cards.so1ro.com/api/og?lang=ja&layout=wide&c=plst:clb-662:en,lea:161:en"),
      { ASSETS: fakeAssets, IMAGES: fakeImages },
      { waitUntil(p) { return p; } }
    );
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("cache-control"), "public, max-age=300");
    assert.equal(res.headers.get("x-og-partial"), "1/2");
    assert.equal(putCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.caches = originalCaches;
  }

  // 全4HTML のキャッシュバスター統一 & 2026 JSON-LD 妥当性
  const versions = new Set();
  for (const file of ["index.html", "2026.html", "en.html", "2026-en.html"]) {
    const html = read(file);
    const mCss = html.match(/href="style\.css\?v=([^"]+)"/);
    const mApp = html.match(/src="app\.js\?v=([^"]+)"/);
    const mCore = html.match(/src="core\.js\?v=([^"]+)"/);
    assert.ok(mCss && mApp && mCore, `${file} missing versioned assets`);
    assert.equal(mCss[1], mApp[1], `${file} css/app version mismatch`);
    assert.equal(mCore[1], mApp[1], `${file} core/app version mismatch`);
    versions.add(mApp[1]);

    const ldMatch = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    assert.ok(ldMatch, `${file} missing JSON-LD`);
    assert.doesNotThrow(() => JSON.parse(ldMatch[1]), `${file} invalid JSON-LD`);
  }
  assert.equal(versions.size, 1, "All 4 HTML files must share the same cache-buster version");
});

test("共有URL正規化: GitHub Pages版から共有しても9cards.so1ro.comの動的OGP対応URLになり、replaceState用ローカルURLは同一オリジンを維持する", () => {
  const codes = ["lea:161:en", "mh2:232:ja"];

  // GitHub Pages -> 9cards.so1ro.com canonical
  assert.equal(
    Core.buildShareUrl({
      currentHref: "https://soichirow.github.io/my-9-cards-mtg/?utm_source=x",
      canonicalHref: "https://9cards.so1ro.com/",
      codes,
    }),
    "https://9cards.so1ro.com/?c=lea%3A161%3Aen%2Cmh2%3A232%3Aja"
  );
  assert.equal(
    Core.buildShareUrl({
      currentHref: "https://soichirow.github.io/my-9-cards-mtg/en.html",
      canonicalHref: "https://9cards.so1ro.com/en",
      codes,
    }),
    "https://9cards.so1ro.com/en?c=lea%3A161%3Aen%2Cmh2%3A232%3Aja"
  );
  assert.equal(
    Core.buildShareUrl({
      currentHref: "https://soichirow.github.io/my-9-cards-mtg/2026.html",
      canonicalHref: "https://9cards.so1ro.com/2026",
      codes,
    }),
    "https://9cards.so1ro.com/2026?c=lea%3A161%3Aen%2Cmh2%3A232%3Aja"
  );
  assert.equal(
    Core.buildShareUrl({
      currentHref: "https://soichirow.github.io/my-9-cards-mtg/2026-en.html",
      canonicalHref: "https://9cards.so1ro.com/2026-en",
      codes,
    }),
    "https://9cards.so1ro.com/2026-en?c=lea%3A161%3Aen%2Cmh2%3A232%3Aja"
  );

  // 9cards.so1ro.com の .html 付きアクセスもクリーンURLへ正規化
  assert.equal(
    Core.buildShareUrl({
      currentHref: "https://9cards.so1ro.com/en.html",
      canonicalHref: "https://9cards.so1ro.com/en",
      codes,
    }),
    "https://9cards.so1ro.com/en?c=lea%3A161%3Aen%2Cmh2%3A232%3Aja"
  );

  // ローカル開発・ステージング環境はそのまま維持
  assert.equal(
    Core.buildShareUrl({
      currentHref: "http://127.0.0.1:8787/2026.html",
      canonicalHref: "https://9cards.so1ro.com/2026",
      codes,
    }),
    "http://127.0.0.1:8787/2026.html?c=lea%3A161%3Aen%2Cmh2%3A232%3Aja"
  );

  // history.replaceState 用は常に同一オリジン維持（SecurityError防止）
  assert.equal(
    Core.buildLocalUrl("https://soichirow.github.io/my-9-cards-mtg/2026.html#top", codes),
    "https://soichirow.github.io/my-9-cards-mtg/2026.html?c=lea%3A161%3Aen%2Cmh2%3A232%3Aja"
  );
  assert.equal(
    Core.buildLocalUrl("https://soichirow.github.io/my-9-cards-mtg/?c=old", []),
    "https://soichirow.github.io/my-9-cards-mtg/"
  );

  // app.js は replaceState に buildLocalUrl を使っている
  const appJs = read("app.js");
  assert.match(appJs, /history\.replaceState\(null,\s*"",\s*buildLocalUrl\(\)\)/);
});
