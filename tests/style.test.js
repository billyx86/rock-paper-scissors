import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const css = readFileSync(path.join(here, "..", "style.css"), "utf8");

// Strip CSS block comments so prose inside comments doesn't affect assertions.
function stripComments(source) {
    return source.replace(/\/\*[\s\S]*?\*\//g, "");
}

// Extract the full `@media (prefers-reduced-motion: reduce) { ... }` block
// using brace depth counting (handles nested rules inside @media).
function extractReducedMotionBlock(source) {
    const startRe = /@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)\s*\{/i;
    const match = startRe.exec(source);
    if (!match) return null;

    let depth = 0;
    let end = -1;
    for (let i = match.index + match[0].length - 1; i < source.length; i++) {
        if (source[i] === "{") depth++;
        else if (source[i] === "}") {
            depth--;
            if (depth === 0) {
                end = i + 1;
                break;
            }
        }
    }
    if (end === -1) return null;
    return {
        start: match.index,
        end,
        text: source.slice(match.index, end),
    };
}

test("style.css defines a prefers-reduced-motion: reduce guard (#14)", () => {
    const clean = stripComments(css);
    const block = extractReducedMotionBlock(clean);
    assert.ok(block, "missing @media (prefers-reduced-motion: reduce) block in style.css");

    // Must cover all elements and pseudo-elements so any future motion is neutralized.
    assert.match(
        block.text,
        /\*\s*,\s*\*::before\s*,\s*\*::after/i,
        "reduced-motion block should target *, *::before, *::after"
    );
    assert.match(
        block.text,
        /animation-duration\s*:\s*[^;]*!important/i,
        "reduced-motion block must override animation-duration"
    );
    assert.match(
        block.text,
        /animation-iteration-count\s*:\s*1\s*!important/i,
        "reduced-motion block must cap animation-iteration-count"
    );
    assert.match(
        block.text,
        /transition-duration\s*:\s*[^;]*!important/i,
        "reduced-motion block must override transition-duration"
    );
    assert.match(
        block.text,
        /scroll-behavior\s*:\s*auto\s*!important/i,
        "reduced-motion block must reset scroll-behavior"
    );
});

test("style.css contains no animation, transition, or @keyframes outside the reduced-motion block (#14)", () => {
    const clean = stripComments(css);
    const block = extractReducedMotionBlock(clean);
    assert.ok(block, "missing @media (prefers-reduced-motion: reduce) block in style.css");

    const outside = clean.slice(0, block.start) + clean.slice(block.end);
    assert.doesNotMatch(outside, /@keyframes\b/i, "style.css must not declare @keyframes");
    assert.doesNotMatch(
        outside,
        /(?:^|[;{\s])animation(?:-|\s*:)/i,
        "style.css must not declare animation rules outside reduced-motion"
    );
    assert.doesNotMatch(
        outside,
        /(?:^|[;{\s])transition(?:-|\s*:)/i,
        "style.css must not declare transition rules outside reduced-motion"
    );
});
