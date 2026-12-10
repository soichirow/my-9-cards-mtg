import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import worker, { parseCardCodes, buildBatchSearchQuery, detectOgLayout, resolvePageRoute } from "../src/worker.js";

const read = (p) => readFileSync(p, "utf8");

test("既存URL維持: ルートに必須ファイルと日英・縦横テンプレートが揃っている", () => {
  for (const file of [
    "index.html",
    "en.html",
    "2026.html",
    "2026-en.html",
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
  assert.doesNotMatch(html, /soichirow\.github\.io/);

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
  assert.doesNotMatch(html, /soichirow\.github\.io/);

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

test("SNSクローラー別のレイアウト自動判定: X/Bluesky は wide、Discord/LINE 等は tall", () => {
  assert.equal(detectOgLayout("Twitterbot/1.0"), "wide");
  assert.equal(detectOgLayout("Mozilla/5.0 (compatible; Bluesky Cardyb/1.1)"), "wide");
  assert.equal(detectOgLayout("redditbot/1.0"), "wide");
  assert.equal(detectOgLayout("facebookexternalhit/1.1"), "wide");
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

  const en = read("2026-en.html");
  assert.match(en, /<link rel="canonical" href="https:\/\/9cards\.so1ro\.com\/2026-en">/);
  assert.match(en, /<meta property="og:image" content="https:\/\/9cards\.so1ro\.com\/og-image-2026-en\.png">/);
  assert.match(en, /storageKey:\s*"my9cards_2026_ids"/);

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

test("全4ページにペアロンへのフッターリンクとPR表記付きAmazonリンクがある", () => {
  for (const file of ["index.html", "en.html", "2026.html", "2026-en.html"]) {
    const html = read(file);
    assert.match(html, /https:\/\/pearon\.so1ro\.com\//, `${file} missing Pearon link`);
    assert.match(html, /rel="noopener sponsored"/, `${file} missing sponsored attribute on Amazon link`);
    assert.match(html, /class="promo-section"/, `${file} missing promo section`);
  }
});
