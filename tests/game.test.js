import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const html = readFileSync(path.join(here, "..", "index.html"), "utf8");

// Minimal in-memory DOM good enough to load and drive script.js.
class FakeElement {
    constructor(id) {
        this.id = id;
        this._textContent = "";
        this._textWrites = 0;
        this._listeners = {};
    }
    get textContent() {
        return this._textContent;
    }
    set textContent(value) {
        this._textContent = String(value);
        this._textWrites++;
    }
    addEventListener(type, fn) {
        (this._listeners[type] ??= []).push(fn);
    }
    click() {
        for (const fn of this._listeners["click"] ?? []) fn();
    }
}

// Build the element map from the real index.html so the test always drives
// the ids the page actually exposes (and catches a missing/duplicate id).
function buildDom() {
    const byId = new Map();
    const seen = new Set();
    const idRe = /id="([^"]+)"/g;
    let m;
    while ((m = idRe.exec(html))) {
        const id = m[1];
        assert.ok(!seen.has(id), `duplicate id "${id}" in index.html`);
        seen.add(id);
        byId.set(id, new FakeElement(id));
    }
    for (const required of ["rock", "paper", "scissors", "reset", "score", "result-out", "stats"]) {
        assert.ok(byId.has(required), `index.html is missing id="${required}"`);
    }
    const documentStub = {
        getElementById: (id) => byId.get(id) ?? null,
        _listeners: {},
        addEventListener(type, fn) {
            (this._listeners[type] ??= []).push(fn);
        },
    };
    return { documentStub, byId };
}

// In-memory localStorage stub for testing persistence across sessions (#16).
function createMemoryStorage(initial = {}) {
    const store = new Map(Object.entries(initial));
    return {
        getItem(key) {
            return store.has(key) ? store.get(key) : null;
        },
        setItem(key, value) {
            store.set(key, String(value));
        },
        removeItem(key) {
            store.delete(key);
        },
        clear() {
            store.clear();
        },
    };
}

// Load the real script.js against a fresh DOM. `random` controls what
// getComputerChoice() draws: 0 → rock, < 0.6667 → paper, else scissors.
// Pass `{ storage }` to inject a stub localStorage; omit it to test the
// storage-unavailable fallback (`typeof localStorage === "undefined"`).
function loadGame(random = 0, { storage = undefined } = {}) {
    const { documentStub, byId } = buildDom();
    const scriptSrc = readFileSync(path.join(here, "..", "script.js"), "utf8");
    // script.js uses only Math.random and Math.floor (Math's methods are
    // non-enumerable, so `{...Math}` would drop them) — pass exactly those two.
    const patchedMath = { floor: Math.floor, random: () => random };
    const fn = new Function("document", "Math", "localStorage", scriptSrc);
    fn(documentStub, patchedMath, storage);
    return {
        byId,
        documentStub,
        storage,
        score: () => byId.get("score").textContent,
        result: () => byId.get("result-out").textContent,
        stats: () => byId.get("stats").textContent,
        click: (id) => byId.get(id)?.click(),
        // Simulate a physical keypress on the page.
        press: (key, modifiers = {}) => {
            const event = { key, ctrlKey: false, metaKey: false, altKey: false, ...modifiers };
            for (const fn of documentStub._listeners["keydown"] ?? []) fn(event);
        },
    };
}

test("page content is wrapped in a <main> landmark (a11y)", () => {
    const m = html.match(/<main\b[^>]*>[\s\S]*?<\/main>/i);
    assert.ok(m, "no <main> landmark — screen readers have no 'main content' region to jump to");
    // the game controls must live inside it
    assert.match(m[0], /id=["']rock["']/i, "the Rock button should be inside <main>");
    assert.match(m[0], /id=["']result-out["']/i, "the live result region should be inside <main>");
});

test("rock beats scissors: player scores", () => {
    const g = loadGame(0.99); // computer: scissors
    g.click("rock");
    assert.equal(g.score(), "You: 1, Computer: 0");
    assert.equal(g.result(), "You win! Rock beats scissors.");
});

test("paper beats rock: player scores", () => {
    const g = loadGame(0); // computer: rock
    g.click("paper");
    assert.equal(g.score(), "You: 1, Computer: 0");
    assert.equal(g.result(), "You win! Paper beats rock.");
});

test("scissors loses to rock: computer scores", () => {
    const g = loadGame(0); // computer: rock
    g.click("scissors");
    assert.equal(g.score(), "You: 0, Computer: 1");
    assert.equal(g.result(), "You lost! Rock beats scissors.");
});

test("same choice ties and neither scores", () => {
    const g = loadGame(0); // computer: rock
    g.click("rock");
    assert.equal(g.score(), "You: 0, Computer: 0");
    assert.equal(g.result(), "You tied! You both had rock.");
});

test("keyboard: R/P/S throw, Backspace resets (#6)", () => {
    const g = loadGame(0); // computer always draws rock
    g.press("r"); // tie
    assert.equal(g.score(), "You: 0, Computer: 0");
    g.press("P"); // case-insensitive: paper beats rock
    assert.equal(g.score(), "You: 1, Computer: 0");
    g.press("s"); // scissors loses to rock
    assert.equal(g.score(), "You: 1, Computer: 1");
    g.press("Backspace");
    assert.equal(g.score(), "");
    assert.equal(g.result(), "");
    g.press("p"); // playable again after keyboard reset
    assert.equal(g.score(), "You: 1, Computer: 0");
});

test("keyboard: unhandled and modifier-combo keys are ignored (#6)", () => {
    const g = loadGame(0);
    g.press("a");
    g.press("Enter");
    g.press("r", { ctrlKey: true }); // browser shortcut, not a throw
    g.press("r", { metaKey: true });
    g.press("r", { altKey: true });
    assert.equal(g.score(), "");
    assert.equal(g.result(), "");
});

test("keyboard: throws respect the game-over lock (#6)", () => {
    const g = loadGame(0); // computer always rock → paper wins every round
    for (let i = 0; i < 5; i++) g.press("p");
    assert.equal(g.score(), "You: 5, Computer: 0");
    g.press("p"); // game over: keys must be ignored
    assert.equal(g.score(), "You: 5, Computer: 0");
    assert.equal(g.result(), "You win! Congratulations.");
});

test("buttons have a visible focus style (keyboard playability)", () => {
    const css = readFileSync(path.join(here, "..", "style.css"), "utf8");
    assert.match(
        css,
        /:focus(?!-visible)\s*\{[^}]*outline[^;]*:?\s*\S/i,
        "no ':focus { outline: ... }' rule — keyboard users get no visible focus indicator"
    );
});

test("winning the match to 5 points is announced and locks further play", () => {
    const g = loadGame(0); // computer always draws rock → player's paper wins every round
    for (let i = 0; i < 5; i++) g.click("paper");
    assert.equal(g.score(), "You: 5, Computer: 0");
    assert.equal(g.result(), "You win! Congratulations.");
    g.click("paper"); // game over: clicks must be ignored
    assert.equal(g.score(), "You: 5, Computer: 0");
    assert.equal(g.result(), "You win! Congratulations.");
});

test("each round writes result-out exactly once (single live-region message, #7)", () => {
    // win round
    let g = loadGame(0.99); // computer: scissors
    let resultEl = g.byId.get("result-out");
    assert.equal(resultEl._textWrites, 0);
    g.click("rock");
    assert.equal(resultEl._textWrites, 1, "win round: result-out must be written exactly once");
    assert.equal(g.result(), "You win! Rock beats scissors.");
    // tie round
    g = loadGame(0); // computer: rock
    resultEl = g.byId.get("result-out");
    g.click("rock");
    assert.equal(resultEl._textWrites, 1, "tie round: result-out must be written exactly once");
    assert.equal(g.result(), "You tied! You both had rock.");
    // loss round
    g = loadGame(0);
    resultEl = g.byId.get("result-out");
    g.click("scissors");
    assert.equal(resultEl._textWrites, 1, "loss round: result-out must be written exactly once");
    assert.equal(g.result(), "You lost! Rock beats scissors.");
});

test("match-over message is the single write on the deciding round (#7)", () => {
    const g = loadGame(0); // computer always rock → paper wins every round
    const resultEl = g.byId.get("result-out");
    for (let i = 0; i < 5; i++) g.click("paper");
    // 5 rounds → exactly 5 writes; the 5th is the match-over message
    assert.equal(resultEl._textWrites, 5, "each of the 5 rounds writes result-out exactly once");
    assert.equal(g.result(), "You win! Congratulations.");
});

test("reset clears the score and result", () => {
    const g = loadGame(0); // computer: rock
    g.click("paper"); // player up 1-0
    assert.equal(g.score(), "You: 1, Computer: 0");
    g.click("reset");
    assert.equal(g.score(), "");
    assert.equal(g.result(), "");
    // play works again after a reset
    g.click("paper");
    assert.equal(g.score(), "You: 1, Computer: 0");
});

test("stats: first win writes tally and persists across sessions (#16)", () => {
    const storage = createMemoryStorage();
    const session1 = loadGame(0, { storage }); // computer: rock
    assert.equal(session1.stats(), "Record: 0W – 0L – 0T");

    session1.click("paper"); // win
    assert.equal(session1.stats(), "Record: 1W – 0L – 0T");
    assert.deepEqual(JSON.parse(storage.getItem("rps-stats-v1")), {
        wins: 1,
        losses: 0,
        ties: 0,
    });

    // Reload the page against the same storage: tally is restored.
    const session2 = loadGame(0, { storage });
    assert.equal(session2.stats(), "Record: 1W – 0L – 0T");
    session2.click("scissors"); // loss
    assert.equal(session2.stats(), "Record: 1W – 1L – 0T");
    assert.deepEqual(JSON.parse(storage.getItem("rps-stats-v1")), {
        wins: 1,
        losses: 1,
        ties: 0,
    });
});

test("stats: ties and losses increment their respective counters (#16)", () => {
    const storage = createMemoryStorage();
    const g = loadGame(0, { storage }); // computer: rock

    g.click("rock"); // tie
    assert.equal(g.stats(), "Record: 0W – 0L – 1T");
    assert.deepEqual(JSON.parse(storage.getItem("rps-stats-v1")), {
        wins: 0,
        losses: 0,
        ties: 1,
    });

    g.click("scissors"); // loss
    assert.equal(g.stats(), "Record: 0W – 1L – 1T");
    assert.deepEqual(JSON.parse(storage.getItem("rps-stats-v1")), {
        wins: 0,
        losses: 1,
        ties: 1,
    });
});

test("stats: reset clears round scores but preserves the tally (#16)", () => {
    const storage = createMemoryStorage();
    const g = loadGame(0, { storage }); // computer: rock

    g.click("paper"); // win
    g.click("rock"); // tie
    g.click("scissors"); // loss
    assert.equal(g.stats(), "Record: 1W – 1L – 1T");

    g.click("reset");
    assert.equal(g.score(), "");
    assert.equal(g.result(), "");
    assert.equal(g.stats(), "Record: 1W – 1L – 1T");
    assert.deepEqual(JSON.parse(storage.getItem("rps-stats-v1")), {
        wins: 1,
        losses: 1,
        ties: 1,
    });

    g.press("Backspace");
    assert.equal(g.stats(), "Record: 1W – 1L – 1T");
    g.click("paper"); // next win adds on top of preserved tally
    assert.equal(g.stats(), "Record: 2W – 1L – 1T");
});

test("stats: malformed JSON and non-object storage fall back silently to zeros (#16)", () => {
    const corruptPayloads = [
        "{not valid json",
        "null",
        "[1, 2, 3]",
        '"just a string"',
        "42",
        '{"wins": -3, "losses": "bad", "ties": 1.5}',
    ];
    for (const payload of corruptPayloads) {
        const storage = createMemoryStorage({ "rps-stats-v1": payload });
        const g = loadGame(0, { storage });
        assert.equal(g.stats(), "Record: 0W – 0L – 0T", `payload ${payload} should fall back to zeros`);
        g.click("paper"); // win
        assert.equal(g.stats(), "Record: 1W – 0L – 0T");
        assert.deepEqual(JSON.parse(storage.getItem("rps-stats-v1")), {
            wins: 1,
            losses: 0,
            ties: 0,
        });
    }
});

test("stats: game plays cleanly when localStorage is unavailable or throws (#16)", () => {
    // 1. localStorage is undefined (SSR / restricted environment)
    const noStorageGame = loadGame(0);
    assert.equal(noStorageGame.stats(), "Record: 0W – 0L – 0T");
    noStorageGame.click("paper"); // win
    noStorageGame.click("rock"); // tie
    noStorageGame.click("scissors"); // loss
    assert.equal(noStorageGame.score(), "You: 1, Computer: 1");
    assert.equal(noStorageGame.result(), "You lost! Rock beats scissors.");
    assert.equal(noStorageGame.stats(), "Record: 1W – 1L – 1T");

    // 2. localStorage exists but throws on read/write (e.g. blocked cookies / quota)
    const throwingStorage = {
        getItem() {
            throw new Error("SecurityError: storage blocked");
        },
        setItem() {
            throw new Error("QuotaExceededError: storage blocked");
        },
    };
    const blockedGame = loadGame(0, { storage: throwingStorage });
    assert.equal(blockedGame.stats(), "Record: 0W – 0L – 0T");
    blockedGame.click("paper");
    assert.equal(blockedGame.score(), "You: 1, Computer: 0");
    assert.equal(blockedGame.stats(), "Record: 1W – 0L – 0T");
});

test("stats: game-over lock stops incrementing the tally (#16)", () => {
    const storage = createMemoryStorage();
    const g = loadGame(0, { storage }); // computer: rock
    for (let i = 0; i < 5; i++) g.click("paper");
    assert.equal(g.stats(), "Record: 5W – 0L – 0T");
    g.click("paper"); // ignored after match ends
    assert.equal(g.stats(), "Record: 5W – 0L – 0T");
});

