# Site Code

## Header "space" palette

`JS/palette.js` colors the letters of the header word `space`. It loads
synchronously in `<head>` and writes CSS variables before the first paint, so
changing pages never flashes the word white.

The selection is saved in `localStorage` and applies site-wide.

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
somespacePalette.set("ocean");      // fixed palette, persists
somespacePalette.next();            // next palette in ORDER
somespacePalette.setMode("cycle");  // random color cycling
somespacePalette.toggleCycle();     // cycling on/off, persists
somespacePalette.mode();            // "fixed" or "cycle"
somespacePalette.onChange(fn);      // notified on changes
```

The secret `◍` button in the about page footer toggles random color cycling.
