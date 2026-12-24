# rock-paper-scissors
A Rock Paper Scissors game written in JavaScript, with a simple terminal-like movie-hacker style theme.

Play with the mouse, or entirely from the keyboard: **R** / **P** / **S** throw rock, paper or scissors, and **Backspace** resets the match. The buttons keep a visible focus outline so keyboard play is obvious.

## Features

- **First to 5 match play** with mouse clicks or keyboard controls (**R**, **P**, **S**, **Backspace**).
- **Persistent stats**: round wins, losses, and ties are saved in `localStorage` under `rps-stats-v1` and shown below the match result (`Record: XW – YL – ZT`). Resetting clears only the current match score, and the game still plays normally when storage is unavailable.
- **Reduced-motion friendly**: `style.css` includes a `@media (prefers-reduced-motion: reduce)` guard and uses no animations or transitions.
- **No build step or runtime dependencies**: plain `index.html`, `style.css`, `script.js`, local [VT323 by Peter Hull](https://fonts.google.com/specimen/VT323) font, and `favicon.svg`.

Special thanks to [The Odin Project](https://www.theodinproject.com/) for allowing me to develop the skills I've needed to create this project.

## Deployment

The live site is hosted on GitHub Pages (enabled on this repository) at:

https://billyx86.github.io/rock-paper-scissors/

Pushing to `main` triggers GitHub Pages to republish the static files directly — there is no build step or bundler. In `index.html`, the `og:image` meta tag uses the absolute Pages URL (`https://billyx86.github.io/rock-paper-scissors/favicon.svg`).

To verify after a push, check that both the page and the `og:image` asset respond with `200 OK`:

    curl -fsSI https://billyx86.github.io/rock-paper-scissors/
    curl -fsSI https://billyx86.github.io/rock-paper-scissors/favicon.svg

## Tests

The game logic and the HTML/CSS a11y properties are covered by plain
`node --test` suites (no dependencies, Node 22):

    npm test

The suites drive the real `index.html`/`script.js` against a minimal
in-memory DOM and assert the live-region behaviour (one announcement
per round), the keyboard keymap, the game-over lock, the absence of
stray visible text around the buttons, and `localStorage` stats
persistence (including malformed JSON and storage-unavailable fallbacks).

The document head and stylesheet are guarded too: description/Open Graph
metadata (with an absolute `og:image` URL), favicon, `<noscript>`
fallback, and the `prefers-reduced-motion` / animation-free CSS baseline
are asserted in `tests/html.test.js` and `tests/style.test.js`.
