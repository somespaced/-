# Site Code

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

### Cache busting

`CSS/style.css` and `JS/palette.js` are requested with `?v=7` in every page
(and precached by `sw.js`). When either file changes, bump the number in the
HTML files and in `CACHE`/`ASSETS` in `sw.js`. That way visitors get the new
file on their first load instead of a stale service-worker copy.
