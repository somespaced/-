(function () {
  'use strict';

  const STORAGE_KEY = 'somespace_np_pos';

  function readNumber(value) {
    const n = typeof value === 'number' ? value : parseFloat(value);
    return isFinite(n) ? n : null;
  }

  function create(options) {
    const label = options.label;
    if (!label) return { clamp: function () { return false; } };

    function applyPosition(x, y) {
      label.style.left = x + 'px';
      label.style.top = y + 'px';
      label.style.right = 'auto';
      label.style.bottom = 'auto';
      label.style.transform = 'none';
    }

    function save() {
      const x = parseFloat(label.style.left);
      const y = parseFloat(label.style.top);
      if (!isFinite(x) || !isFinite(y)) return;
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ left: x, top: y }));
      } catch (e) { /* ignore */ }
    }

    /* Keep a positioned label fully inside the current viewport. */
    function clamp() {
      const rawX = parseFloat(label.style.left);
      const rawY = parseFloat(label.style.top);
      if (!isFinite(rawX) || !isFinite(rawY)) return false;
      // Hidden labels have no layout box; wait until they are shown so the
      // restored position is clamped against its real size, not a guess.
      if (!label.offsetWidth && !label.offsetHeight) return false;
      const width = label.offsetWidth;
      const height = label.offsetHeight;
      const maxX = Math.max(0, window.innerWidth - width);
      const maxY = Math.max(0, window.innerHeight - height);
      const x = Math.max(0, Math.min(maxX, rawX));
      const y = Math.max(0, Math.min(maxY, rawY));
      if (x === rawX && y === rawY) return false;
      applyPosition(x, y);
      return true;
    }

    // Restore a previously dragged position, clamped to the current viewport.
    try {
      const pos = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (pos) {
        const x = readNumber(pos.left);
        const y = readNumber(pos.top);
        if (x != null && y != null) {
          applyPosition(x, y);
          clamp();
        }
      }
    } catch (e) { /* ignore */ }

    let dragging = false;
    let activePointer = null;
    let offsetX = 0;
    let offsetY = 0;

    function endDrag(shouldSave) {
      if (!dragging) return;
      dragging = false;
      activePointer = null;
      label.classList.remove('dragging');
      if (shouldSave) save();
    }

    label.addEventListener('pointerdown', function (e) {
      if (e.button != null && e.button !== 0) return;
      const rect = label.getBoundingClientRect();
      offsetX = e.clientX - rect.left;
      offsetY = e.clientY - rect.top;
      dragging = true;
      activePointer = e.pointerId;
      label.classList.add('dragging');
      try { label.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    });

    label.addEventListener('pointermove', function (e) {
      if (!dragging || (activePointer != null && e.pointerId !== activePointer)) return;
      const maxX = Math.max(0, window.innerWidth - label.offsetWidth);
      const maxY = Math.max(0, window.innerHeight - label.offsetHeight);
      const x = Math.max(0, Math.min(maxX, e.clientX - offsetX));
      const y = Math.max(0, Math.min(maxY, e.clientY - offsetY));
      applyPosition(x, y);
    });

    label.addEventListener('pointerup', function (e) {
      if (!dragging || (activePointer != null && e.pointerId !== activePointer)) return;
      endDrag(true);
    });
    label.addEventListener('pointercancel', function () { endDrag(false); });
    label.addEventListener('lostpointercapture', function () { endDrag(false); });

    window.addEventListener('resize', function () {
      if (clamp()) save();
    });

    // The label is display:none outside label mode, so a restored position
    // cannot be clamped until the mode change reveals its layout box.
    if (typeof MutationObserver === 'function' && document.body) {
      const observer = new MutationObserver(function () {
        if (clamp()) save();
      });
      observer.observe(document.body, {
        attributes: true,
        attributeFilter: ['data-ui']
      });
    }

    if (typeof ResizeObserver === 'function') {
      const observer = new ResizeObserver(function () {
        if (clamp()) save();
      });
      observer.observe(label);
    }

    return { clamp: clamp };
  }

  window.somespaceNowPlayingLabel = { create: create };
})();
