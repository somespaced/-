# somespace

The official website for **somespace**, the alias of American electronic music
artist Michael Valladares.

[somespace.us](https://somespace.us) · [GitHub Pages](https://somespaced.github.io/-/)

The site is plain HTML, CSS, and JavaScript with no build step. It is hosted on
GitHub Pages and includes a music player with a live visualizer, dated photo
and art entries, an about page, resources, an FAQ, site rules, and an email
signup form.

## Pages

| Page | What it is |
| --- | --- |
| `index.html` | Home page with links to the latest entries. |
| `music.html` | Track list with search and sorting, audio player, and background visualizer. |
| `about.html` | Artist info, links, and the header word color controls. |
| `resources.html` | Links and resources, shown as cards on mobile and a table on wider screens. |
| `email.html`, `subscribe.html` | Email list signup (MailerLite). |
| `faq.html` | Frequently asked questions. |
| `rules.html` | Site rules. |
| `20261222.html`, `20260221.html`, `20250524.html` | Dated entry galleries with lightbox zoom. |
| `404.html` | Not-found page. |

## Features

- **Dark and light themes** using the [Flexoki](https://stephango.com/flexoki)
  palette, with a toggle button and saved preference.
- **Colored header wordmark**: the letters of `space` get a fresh random color
  on each load, and the music and about pages can cycle or switch palettes.
- **Music player and visualizer**: search, sort, play/pause, skip, volume,
  playback speed, palette switching, UI modes, and a spectrum/waveform canvas
  behind the player.
- **Accessible image lightbox** on gallery pages: keyboard-openable thumbnails,
  dialog semantics, focus trapping/restoration, background inerting, and
  meaningful alt text on the zoomed image.
- **Installable offline app**: web manifest, service worker cache, and
  cache-busting versioning.

## Run locally

There is no build step. Serve the folder with any static file server:

```sh
python -m http.server 8000
```

Then open `http://localhost:8000/`. Extensionless links like `about` rely on
the `.htaccess` rewrite (or GitHub Pages), so on a simple local server use the
`.html` paths such as `/about.html`.

## Deployment

Pushing to `main` runs `.github/workflows/static.yml`, which verifies the
cache-busting version with `python3 tools/site_version.py --check` and deploys
the repository root to GitHub Pages. The `.nojekyll` file tells Pages to serve
the files as-is.

## Project structure

- `CSS/style.css` — shared theme tokens, layout, typography, header, button
  links, focus styles, and lightbox.
- `CSS/home.css`, `CSS/about.css`, `CSS/resources.css`, `CSS/email.css`,
  `CSS/faq.css`, `CSS/rules.css`, `CSS/404.css` — page-specific styles.
- `CSS/music.css` — music page layout, player, popovers, UI modes, and label.
- `CSS/email-vendor.css` — MailerLite signup-form styles.
- `JS/theme.js` — dark/light theme init, persistence, and toggle button.
- `JS/palette.js` — palette registry, header word colors, and theme-aware
  palette resolution.
- `JS/site.js` — appends the current year to the wordmark and registers the
  service worker.
- `JS/lightbox.js` — shared image zoom dialog (`data-lightbox`; add
  `data-lightbox-enhanced` for wheel/swipe/arrow navigation).
- `JS/about.js` — about page secret rainbow/cycle button.
- `JS/email.js` — MailerLite signup success redirect handler.
- `JS/music/visualizer.js` — spectrum/waveform renderer.
- `JS/music/audio-engine.js` — Web Audio analyser graph and RMS gain
  normalization cache.
- `JS/music/track-list.js` — track data, rendering, search, and sorting.
- `JS/music/popover.js` — volume/more/speed popover manager.
- `JS/music/now-playing-label.js` — draggable now-playing label with viewport
  clamping and saved position.
- `JS/music/player-controls.js` — player controls, media session handlers, and
  keyboard shortcuts.
- `JS/music/player.js` — music page wiring between the modules.
- `Media/` — audio tracks and images.
- `Fonts/` — self-hosted Heavitas webfont.
- `tools/site_version.py` — keeps the service-worker cache version in sync.
- `sw.js` — service worker and precache list.
- `manifest.json` — web app manifest.

## Themes (Flexoki)

The site uses the Flexoki palette in dark mode (very dark, `#100F0F` black
background) and light mode (`#FFFCF0` paper background). Color tokens live in
`CSS/style.css` as CSS custom properties on `:root` (dark) and
`html[data-theme="light"]` (light). Use the tokens (`--bg`, `--bg-elevated`,
`--bg-raised`, `--bg-hover`, `--text`, `--text-muted`, `--text-subtle`,
`--text-faint`, `--border`, `--border-subtle`, `--accent`, `--danger`) instead
of hard-coded colors. `--morph-duration: 450ms` is the shared color-transition
duration used by both the page theme fade and the music visualizer palette
morph.

`JS/theme.js` loads synchronously in `<head>` before `JS/palette.js`, writes
`data-theme` to `<html>` before first paint, updates `<meta name="theme-color">`,
and injects the toggle button at the top-right of the page header (or a fixed
top-right one on pages without a header). The chosen theme is stored in
`localStorage` under `somespace_theme`; without a saved choice the site follows
`prefers-color-scheme` (dark fallback). Theme changes dispatch
`somespacethemachange` only when the theme actually changes.

```js
somespaceTheme.get();          // "dark" or "light"
somespaceTheme.set("light");   // set and persist
somespaceTheme.toggle();       // switch and persist
```

## Header "space" palette

`JS/palette.js` colors the letters of the header word `space`. It loads
synchronously in `<head>` and writes CSS variables before the first paint, so
changing pages never flashes the word white.

By default each page load picks one fresh random color for the word (the
original `generateRandomColor` reload behavior). Nothing is saved, so every
page and every reload starts clean.

The music page's palette button and the about page's rainbow button are
**page-local**: they only change the page they are on, and leaving the page
resets the word to the random-on-reload default. Light-theme visibility is
resolved from each palette's raw hex colors without changing the stored source
colors.

### Add a palette

Either add an entry to `PALETTES` in `JS/palette.js` (and its name to `ORDER` if
the music page button should include it), or register one from any page after
the script:

```html
<script>
  somespacePalette.register("ocean", [
    "#001f3f", "#0074d9", "#39cccc", "#7fdbff", "#b10dc9"
  ]);
</script>
```

Colors must be valid hex strings (`#rgb` or `#rrggbb`). `register` options:
`{ activate: true }` switches to it immediately, `{ order: false }` keeps it
out of the normal palette cycle.

### Control it from a page

```js
somespacePalette.set("ocean");      // fixed palette, this page only
somespacePalette.next();            // next palette in ORDER, this page only
somespacePalette.setMode("cycle");  // random color cycling, this page only
somespacePalette.setMode("load");   // back to random-on-reload
somespacePalette.toggleCycle();     // cycling on/off, this page only
somespacePalette.mode();            // "load", "fixed", or "cycle"
somespacePalette.state();           // name/index/mode/theme/colors/resolved
somespacePalette.colors();          // raw colors of the selected palette
somespacePalette.displayColors();   // currently visible CSS colors
somespacePalette.resolve(name);     // theme-aware stops, css colors, swatch
somespacePalette.cycleColor();      // one random color for the current theme
somespacePalette.onChange(fn);      // notified on palette and theme changes
```

`onChange` is a single notification stream that also fires when the theme
changes, so swatches and the visualizer stay in sync. The secret `◍` button in
the about page footer toggles random color cycling for that page.

## Music page

Tracks are defined in `JS/music/track-list.js` (`title`, `meta`, `file`, and an
optional `cart` URL) and rendered into `#trackList`. Each track has play/pause,
shopping cart, and download controls; `CART_URL` supplies the default external
cart link for every track. The visualizer/audio graph lives in
`JS/music/visualizer.js` and `JS/music/audio-engine.js`; playback gain
normalization is cached in a single `somespace_gain_cache` localStorage entry.

The player bar has three body UI modes set with `data-ui="full" | "label" |
"blank"` (the More menu's eye button or `H` cycles them). Keyboard shortcuts
outside form controls: Space play/pause, arrows seek/volume, `M` mute, `N`/`P`
next/previous, `V` visualizer mode, `H` UI mode.

## Layout widths

`CSS/style.css` defines the shared page column tokens: `--page-width: 86%` and
`--page-max` (420px on phones, 640px from 720px up). Page CSS should use these
tokens instead of hard-coded widths. From 720px up the music track list switches
to a two-column grid, the resources page switches from cards back to a table,
and the email form matches the same column width.

## Cache busting

`CACHE = 'somespace-v34'` in `sw.js` is the single source of truth. Every local
asset `?v=34` query string in the HTML, the service worker precache list, and
this README is kept in sync with it. External URLs are left untouched:

```sh
python tools/site_version.py --bump    # bump sw.js, HTML and README together
python tools/site_version.py --check   # fail if any file drifted
```

Run `--bump` after changing CSS/JS, so visitors get the new file on their first
load instead of a stale service-worker copy.

## License

This repository is dual-licensed. Creative works (audio, artwork, photos,
written content) are all rights reserved; source code and site configuration
are MIT licensed. See [`LICENSE`](LICENSE) for details.
