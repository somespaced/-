# Site Code

## Themes (Flexoki)

The site uses the [Flexoki](https://stephango.com/flexoki) palette in dark mode
(very dark, `#100F0F` black background) and light mode (`#FFFCF0` paper
background). Color tokens live in `CSS/style.css` as CSS custom properties on
`:root` (dark) and `html[data-theme="light"]` (light). Use the tokens
(`--bg`, `--bg-elevated`, `--bg-raised`, `--bg-hover`, `--text`,
`--text-muted`, `--text-subtle`, `--text-faint`, `--border`, `--border-subtle`,
`--accent`, `--danger`) instead of hard-coded colors.

`JS/theme.js` loads synchronously in `<head>` before `JS/palette.js`, writes
`data-theme` to `<html>` before first paint, updates `<meta name="theme-color">`,
and injects the toggle button at the top-right of the page header (or a fixed
top-right one on pages without a header). The chosen theme is stored in `localStorage` under `somespace_theme`;
without a saved choice the site follows `prefers-color-scheme` (dark fallback).
Switching themes fades page colors over 450ms with the same ease-out curve as
the music visualizer's palette fade (`SPEC_MORPH_MS` in `JS/music/visualizer.js`).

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
resets the word to the random-on-reload default.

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

`register` options: `{ activate: true }` switches to it immediately,
`{ order: false }` keeps it out of the normal palette cycle.

### Control it from a page

```js
somespacePalette.set("ocean");      // fixed palette, this page only
somespacePalette.next();            // next palette in ORDER, this page only
somespacePalette.setMode("cycle");  // random color cycling, this page only
somespacePalette.setMode("load");   // back to random-on-reload
somespacePalette.toggleCycle();     // cycling on/off, this page only
somespacePalette.mode();            // "load", "fixed", or "cycle"
somespacePalette.onChange(fn);      // notified on changes
```

The secret `◍` button in the about page footer toggles random color cycling for
that page.

### File layout

- `CSS/style.css` — shared page layout, typography, header, buttons, lightbox.
- `CSS/music.css` — music page layout and player styles.
- `CSS/email-vendor.css` — MailerLite signup-form styles.
- `JS/theme.js` — dark/light theme init, persistence, and toggle button.
- `JS/palette.js` — palette registry and header word colors.
- `JS/site.js` — footer year and service-worker registration.
- `JS/lightbox.js` — shared image zoom overlay (`data-lightbox`).
- `JS/music/visualizer.js` — spectrum/waveform renderer.
- `JS/music/player.js` — track list, audio player, and page controls.

### Layout widths

`CSS/style.css` defines the shared page column tokens: `--page-width: 86%` and
`--page-max` (420px on phones, 640px from 720px up). Page CSS should use these
tokens instead of hard-coded widths. From 720px up the music track list switches
to a two-column grid, the resources page switches from cards back to a table,
and the email form matches the same column width.

### Cache busting

`CACHE = 'somespace-v20'` in `sw.js` is the single source of truth. Every
`?v=20` in the HTML and the precache list is kept in sync with it:

```sh
python tools/site_version.py --bump    # bump sw.js, HTML and README together
python tools/site_version.py --check   # fail if any file drifted
```

Run `--bump` after changing CSS/JS, so visitors get the new file on their first
load instead of a stale service-worker copy.
