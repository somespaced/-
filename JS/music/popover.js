(function () {
  'use strict';

  function createManager() {
    const entries = [];

    function isOpen(entry) {
      return entry.root.classList.contains('open');
    }

    function close(entry) {
      if (!isOpen(entry)) return;
      entry.root.classList.remove('open');
      entry.trigger.setAttribute('aria-expanded', 'false');
      entries.forEach(function (other) {
        if (other !== entry && entry.root.contains(other.root)) close(other);
      });
    }

    function open(entry) {
      entries.forEach(function (other) {
        if (other === entry) return;
        // Keep an ancestor open because this popover can be nested inside it.
        if (other.root.contains(entry.root)) return;
        close(other);
      });
      if (entry.position) entry.position();
      entry.root.classList.add('open');
      entry.trigger.setAttribute('aria-expanded', 'true');
    }

    function toggle(entry) {
      if (isOpen(entry)) close(entry);
      else open(entry);
    }

    /* One outside-click handler closes any popover whose root wasn't hit. */
    document.addEventListener('click', function (e) {
      entries.forEach(function (entry) {
        if (!isOpen(entry)) return;
        if (entry.root.contains(e.target)) return;
        close(entry);
      });
    });

    /* One resize handler repositions every open popover that needs it. */
    window.addEventListener('resize', function () {
      entries.forEach(function (entry) {
        if (isOpen(entry) && entry.position) entry.position();
      });
    });

    return {
      register: function (config) {
        const entry = {
          root: config.root,
          trigger: config.trigger,
          position: config.position || null
        };
        entries.push(entry);
        entry.trigger.addEventListener('click', function () {
          toggle(entry);
        });
        return {
          open: function () { open(entry); },
          close: function () { close(entry); },
          toggle: function () { toggle(entry); },
          isOpen: function () { return isOpen(entry); }
        };
      }
    };
  }

  window.somespacePopover = { create: createManager };
})();
