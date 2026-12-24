(function () {
  'use strict';

  const body = document.body;
  if (!body || !body.hasAttribute('data-lightbox')) return;

  const enhanced = body.hasAttribute('data-lightbox-enhanced');
  const imgs = Array.from(document.querySelectorAll('img'));
  if (!imgs.length) return;

  const overlay = document.createElement('div');
  overlay.className = 'zoom-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', 'Image viewer');
  overlay.setAttribute('aria-hidden', 'true');
  overlay.tabIndex = -1;

  const zoomed = document.createElement('img');
  zoomed.alt = '';
  const counter = document.createElement('div');
  counter.className = 'zoom-counter';
  overlay.appendChild(zoomed);
  if (enhanced) overlay.appendChild(counter);
  body.appendChild(overlay);

  let currentIndex = 0;
  let lastFocused = null;
  let backgroundState = [];
  let isOpen = false;
  let wheelLock = false;
  let touchStartX = 0;
  let touchStartY = 0;
  let swiped = false;

  function setBackgroundInert(inert) {
    if (inert) {
      backgroundState = Array.from(body.children)
        .filter((child) => child !== overlay)
        .map((child) => ({ element: child, inert: child.inert }));
      backgroundState.forEach((item) => {
        item.element.inert = true;
      });
    } else {
      backgroundState.forEach((item) => {
        item.element.inert = item.inert;
      });
      backgroundState = [];
    }
  }

  function show(i, opener) {
    const opening = !isOpen;
    if (opening) {
      lastFocused = opener || (
        document.activeElement && document.activeElement !== body
          ? document.activeElement
          : imgs[currentIndex]
      );
      isOpen = true;
      setBackgroundInert(true);
    }

    currentIndex = (i + imgs.length) % imgs.length;
    const source = imgs[currentIndex];
    const sourceAlt = source.alt || '';
    zoomed.src = source.currentSrc || source.src;
    zoomed.alt = sourceAlt;
    overlay.setAttribute('aria-label', sourceAlt || 'Image viewer');
    if (enhanced) counter.textContent = (currentIndex + 1) + ' / ' + imgs.length;
    overlay.classList.add('active');
    overlay.setAttribute('aria-hidden', 'false');
    body.classList.add('zoom-open');

    if (opening) {
      try {
        overlay.focus({ preventScroll: true });
      } catch (e) {
        overlay.focus();
      }
    }
  }

  function close() {
    if (!isOpen) return;
    isOpen = false;
    overlay.classList.remove('active');
    overlay.setAttribute('aria-hidden', 'true');
    body.classList.remove('zoom-open');
    setBackgroundInert(false);
    const target = lastFocused;
    lastFocused = null;
    if (target && typeof target.focus === 'function') {
      try {
        target.focus({ preventScroll: true });
      } catch (e) {
        target.focus();
      }
    }
  }

  imgs.forEach((el, i) => {
    if (!el.hasAttribute('tabindex')) el.tabIndex = 0;
    if (!el.hasAttribute('role')) el.setAttribute('role', 'button');
    el.setAttribute('aria-haspopup', 'dialog');
    el.addEventListener('click', () => show(i, el));
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
        e.preventDefault();
        show(i, el);
      }
    });
  });

  // Clicking the image or the backdrop closes the overlay.
  overlay.addEventListener('click', () => {
    if (swiped) {
      swiped = false;
      return;
    }
    close();
  });

  if (enhanced) {
    // Wheel / trackpad scrolling flips through the images.
    overlay.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (wheelLock) return;
      wheelLock = true;
      if (e.deltaY > 0) show(currentIndex + 1);
      else if (e.deltaY < 0) show(currentIndex - 1);
      setTimeout(() => { wheelLock = false; }, 250);
    }, { passive: false });

    // Touch: swipe to flip through the images, tap to close.
    overlay.addEventListener('touchstart', (e) => {
      const t = e.changedTouches[0];
      touchStartX = t.clientX;
      touchStartY = t.clientY;
      swiped = false;
    }, { passive: true });

    overlay.addEventListener('touchend', (e) => {
      const t = e.changedTouches[0];
      const dx = t.clientX - touchStartX;
      const dy = t.clientY - touchStartY;
      if (Math.abs(dx) < 40 && Math.abs(dy) < 40) return;
      swiped = true;
      e.preventDefault();
      if (Math.abs(dx) > Math.abs(dy)) {
        show(currentIndex + (dx < 0 ? 1 : -1));
      } else {
        show(currentIndex + (dy < 0 ? 1 : -1));
      }
    }, { passive: false });
  }

  document.addEventListener('keydown', (e) => {
    if (!isOpen) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.key === 'Tab') {
      // The dialog owns the only focus target; keep focus inside the overlay.
      e.preventDefault();
      overlay.focus();
    } else if (enhanced && (e.key === 'ArrowRight' || e.key === 'ArrowDown')) {
      e.preventDefault();
      show(currentIndex + 1);
    } else if (enhanced && (e.key === 'ArrowLeft' || e.key === 'ArrowUp')) {
      e.preventDefault();
      show(currentIndex - 1);
    }
  });
})();
