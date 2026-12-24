import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const html = readFileSync(path.join(root, "index.html"), "utf8");

test("has a responsive viewport meta tag", () => {
    const m = html.match(/<meta[^>]*name=["']viewport["'][^>]*>/i);
    assert.ok(m, "no viewport meta tag found");
    assert.match(m[0], /width=device-width/i, "viewport is not width=device-width");
});

test("head declares description, Open Graph metadata, and favicon", () => {
    const desc = html.match(/<meta[^>]*name=["']description["'][^>]*>/i);
    assert.ok(desc, "no description meta tag found");
    assert.match(desc[0], /\bcontent=["'][^"']+["']/i, "description meta content is empty");

    for (const prop of ["og:title", "og:description"]) {
        const og = html.match(new RegExp(`<meta[^>]*property=["']${prop}["'][^>]*>`, "i"));
        assert.ok(og, `no ${prop} meta tag found`);
        assert.match(og[0], /\bcontent=["'][^"']+["']/i, `${prop} meta content is empty`);
    }

    const icon = html.match(/<link[^>]*rel=["']icon["'][^>]*>/i);
    assert.ok(icon, "no favicon link tag found");
    const hrefMatch = icon[0].match(/\bhref=["']([^"']+)["']/i);
    assert.ok(hrefMatch, "favicon link has no href");
    assert.ok(existsSync(path.join(root, hrefMatch[1])), `favicon "${hrefMatch[1]}" does not exist`);
});

test("og:image meta tag uses an absolute https:// URL", () => {
    const ogImage = html.match(/<meta[^>]*property=["']og:image["'][^>]*>/i);
    assert.ok(ogImage, "no og:image meta tag found");
    const contentMatch = ogImage[0].match(/\bcontent=["']([^"']+)["']/i);
    assert.ok(contentMatch, "og:image meta content is empty");
    assert.match(
        contentMatch[1],
        /^https:\/\//i,
        `og:image content "${contentMatch[1]}" must be an absolute https:// URL`
    );
});

test("score and result divs are announced to screen readers (aria-live)", () => {
    for (const id of ["score", "result-out"]) {
        const m = html.match(new RegExp(`<div[^>]*id=["']${id}["'][^>]*>`, "i"));
        assert.ok(m, `div#${id} not found`);
        assert.ok(
            /\baria-live=["'](polite|assertive)["']/.test(m[0]),
            `div#${id} is filled by JS but has no aria-live, so screen readers never hear it`
        );
    }
});

test("stats element exists inside <main> and is not an aria-live region (#16)", () => {
    const mainMatch = html.match(/<main>([\s\S]*?)<\/main>/i);
    assert.ok(mainMatch, "<main> element not found");
    const statsMatch = mainMatch[1].match(/<p[^>]*id=["']stats["'][^>]*>/i);
    assert.ok(statsMatch, '<p id="stats"> not found inside <main>');
    assert.doesNotMatch(
        statsMatch[0],
        /\baria-live=/i,
        "#stats is secondary and must not be an aria-live region"
    );
});

test("no duplicate ids", () => {
    const ids = [...html.matchAll(/\bid=["']([^"']+)["']/gi)].map((m) => m[1]);
    const seen = new Set();
    const dupes = ids.filter((id) => (seen.has(id) ? true : (seen.add(id), false)));
    assert.deepEqual(dupes, [], `duplicate ids: ${dupes.join(", ")}`);
});

test("no stray text characters render around the game buttons", () => {
    const start = html.indexOf('<div class="buttons">');
    assert.ok(start !== -1, 'buttons container (class="buttons") not found');
    const end = html.indexOf('id="score"', start);
    assert.ok(end !== -1, 'score div not found after the buttons block');
    const block = html.slice(start, end);
    // Strip the tags; what's left is the text a visitor actually sees.
    const visibleText = block.replace(/<[^>]+>/g, "");
    assert.ok(
        !visibleText.includes(">"),
        `stray ">" text visible next to the buttons (markdown artifact?): ${JSON.stringify(visibleText)}`
    );
    for (const label of ["Rock", "Paper", "Scissors", "Reset"]) {
        assert.ok(visibleText.includes(label), `button label "${label}" missing from the buttons block`);
    }
});

test("includes a <noscript> fallback inside <main>", () => {
    const mainMatch = html.match(/<main>([\s\S]*?)<\/main>/i);
    assert.ok(mainMatch, "<main> element not found");
    const noscriptMatch = mainMatch[1].match(/<noscript>([\s\S]*?)<\/noscript>/i);
    assert.ok(noscriptMatch, "no <noscript> fallback found inside <main>");
    const visibleText = noscriptMatch[1].replace(/<[^>]+>/g, "").trim();
    assert.ok(visibleText.length > 0, "<noscript> fallback has no visible text");
});

test("style.css url() references point at existing local files", () => {
    const css = readFileSync(path.join(root, "style.css"), "utf8");
    const refs = [...css.matchAll(/url\(([^)]+)\)/g)].map((m) =>
        m[1].trim().replace(/^["']|["']$/g, "")
    );
    assert.ok(refs.length > 0, "expected style.css to reference at least one local file");
    for (const ref of refs) {
        if (/^(https?:)?\/\//.test(ref)) continue; // remote or root-absolute
        assert.ok(
            existsSync(path.join(root, ref)),
            `style.css references "${ref}" but the file does not exist`
        );
    }
});
