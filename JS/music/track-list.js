(function () {
  'use strict';

  const TRACK_DATA = [
    { title: 'flutter_flip', meta: '20261216', file: 'flipper_3_1.mp3' },
    { title: 'smoltxle', meta: '20261216', file: 'smoltxle2.mp3' },
    { title: 'not_simple_enough', meta: '20261204', file: 'not_simple_enough.mp3' },
    { title: 'juno', meta: '20261119', file: 'juno.mp3' },
    { title: '$o_mifx', meta: '20260907', file: '$o_mifx.mp3' },
    { title: 'lysolen', meta: '20260907', file: 'lysolen.mp3' },
    { title: 'cavede', meta: '20260726', file: 'cavede.mp3' },
    { title: 'roam', meta: '20260327', file: 'roam.mp3' },
    { title: 'smiled_at_coefficients', meta: '20260220', file: 'smiled_at_coefficients.mp3' },
    { title: 'misaligned', meta: '20250605', file: 'misaligned.mp3' }
  ];

  // External store URL applied to each track's cart button; a track's own
  // optional `cart` field overrides it. Empty keeps the carts as placeholders.
  const CART_URL = '';

  const ICONS = {
    play: '<svg class="icon"><use href="#ti-play"></use></svg>',
    pause: '<svg class="icon"><use href="#ti-pause"></use></svg>',
    cart: '<svg class="icon"><use href="#ti-cart"></use></svg>',
    download: '<svg class="icon"><use href="#ti-download"></use></svg>'
  };

  function buildTrackEl(data, src) {
    const el = document.createElement('div');
    el.className = 'track';

    const info = document.createElement('div');
    info.className = 'track-info';
    const title = document.createElement('span');
    title.className = 'track-title';
    title.textContent = data.title;
    const meta = document.createElement('span');
    meta.className = 'track-meta';
    meta.textContent = data.meta;
    info.append(title, meta);

    const actions = document.createElement('div');
    actions.className = 'track-actions';

    const play = document.createElement('button');
    play.type = 'button';
    play.className = 'action-btn play-trigger';
    play.setAttribute('aria-label', 'Play ' + data.title);
    play.innerHTML = ICONS.play;

    const cartUrl = data.cart || CART_URL;
    const cart = document.createElement('a');
    cart.className = 'action-btn cart-btn';
    cart.href = cartUrl || '#';
    cart.setAttribute('aria-label', 'Shopping cart for ' + data.title);
    cart.innerHTML = ICONS.cart;
    if (cartUrl) {
      cart.target = '_blank';
      cart.rel = 'noopener noreferrer';
    } else {
      cart.setAttribute('aria-disabled', 'true');
    }

    const download = document.createElement('a');
    download.className = 'action-btn';
    download.href = src;
    download.setAttribute('download', '');
    download.setAttribute('aria-label', 'Download ' + data.title);
    download.innerHTML = ICONS.download;

    actions.append(play, cart, download);
    el.append(info, actions);
    return { el: el, playBtn: play };
  }

  function create(options) {
    const listEl = options.list;
    const searchInput = options.search;
    const sortDateBtn = options.sortDate;
    const sortNameBtn = options.sortName;
    const onPlay = options.onPlay || function () {};

    const tracks = TRACK_DATA.map(function (data) {
      const src = 'Media/Audio/' + data.file;
      const built = buildTrackEl(data, src);
      listEl.appendChild(built.el);
      return {
        title: data.title,
        meta: data.meta,
        src: src,
        el: built.el,
        playBtn: built.playBtn
      };
    });
    const byEl = new Map(tracks.map(function (track) { return [track.el, track]; }));

    let ordered = tracks.slice();
    let sortKey = 'date';
    const sortDirs = { date: 'desc', name: 'asc' };

    listEl.addEventListener('click', function (e) {
      const target = e.target;
      if (!target || !target.closest) return;
      const el = target.closest('.track');
      if (!el || !listEl.contains(el)) return;
      const track = byEl.get(el);
      if (!track) return;
      if (target.closest('.track-actions')) {
        const cart = target.closest('.cart-btn');
        if (cart) {
          if (cart.getAttribute('aria-disabled') === 'true') e.preventDefault();
          return;
        }
        if (target.closest('.play-trigger')) onPlay(track);
        return;
      }
      onPlay(track);
    });

    function visibleOrder() {
      return ordered.filter(function (track) { return !track.el.hidden; });
    }

    function applyFilter() {
      const q = (searchInput.value || '').toLowerCase().trim();
      tracks.forEach(function (track) {
        const hit = !q ||
          track.title.toLowerCase().includes(q) ||
          track.meta.toLowerCase().includes(q);
        track.el.hidden = !hit;
      });
    }

    function sortTracks() {
      ordered = tracks.slice().sort(function (a, b) {
        if (sortKey === 'name') {
          const cmp = a.title.localeCompare(b.title);
          return sortDirs.name === 'asc' ? cmp : -cmp;
        }
        const cmp = a.meta.localeCompare(b.meta);
        return sortDirs.date === 'asc' ? cmp : -cmp;
      });
      ordered.forEach(function (track) { listEl.appendChild(track.el); });
      sortDateBtn.textContent = 'date ' +
        (sortKey === 'date' ? (sortDirs.date === 'desc' ? '\u2193' : '\u2191') : '');
      sortNameBtn.textContent = 'name ' +
        (sortKey === 'name' ? (sortDirs.name === 'desc' ? '\u2193' : '\u2191') : '');
      sortDateBtn.classList.toggle('active', sortKey === 'date');
      sortNameBtn.classList.toggle('active', sortKey === 'name');
    }

    searchInput.addEventListener('input', applyFilter);
    sortDateBtn.addEventListener('click', function () {
      if (sortKey === 'date') sortDirs.date = sortDirs.date === 'desc' ? 'asc' : 'desc';
      else sortKey = 'date';
      sortTracks();
    });
    sortNameBtn.addEventListener('click', function () {
      if (sortKey === 'name') sortDirs.name = sortDirs.name === 'asc' ? 'desc' : 'asc';
      else sortKey = 'name';
      sortTracks();
    });

    sortTracks();

    return {
      tracks: tracks,
      order: visibleOrder,
      indexOf: function (track) { return visibleOrder().indexOf(track); },
      setActive: function (track) {
        tracks.forEach(function (item) {
          item.el.classList.toggle('active', item === track);
        });
      },
      setPlaying: function (track, playing) {
        tracks.forEach(function (item) {
          const active = playing && item === track;
          const use = item.playBtn.querySelector('use');
          if (use) use.setAttribute('href', active ? '#ti-pause' : '#ti-play');
          item.playBtn.setAttribute('aria-label',
            (active ? 'Pause ' : 'Play ') + item.title);
        });
      }
    };
  }

  window.somespaceTrackList = { create: create };
})();
