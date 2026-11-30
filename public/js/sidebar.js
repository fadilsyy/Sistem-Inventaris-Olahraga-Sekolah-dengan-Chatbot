(function () {
  var STORAGE_KEY = 'sportify_sidebar_mode';
  var VALID_MODES = { auto: true, static: true };
  var CLOSE_DELAY_MS = 800;
  var HEADER_OFFSET = 'calc(4rem + 3px)';

  function readStoredMode() {
    try {
      var val = localStorage.getItem(STORAGE_KEY);
      if (val && VALID_MODES[val]) {
        return val;
      }
    } catch (e) {}
    return 'auto';
  }

  function writeStoredMode(mode) {
    try {
      localStorage.setItem(STORAGE_KEY, mode);
    } catch (e) {}
  }

  var currentMode = readStoredMode();
  document.documentElement.setAttribute('data-sidebar-mode', currentMode);

  var isOverlayOpen = false;
  var isAutoRevealed = false;
  var isPointerInsideSidebar = false;
  var isPointerInsideZone = false;
  var isFocusInsideSidebar = false;
  var closeTimerId = null;

  var sidebarEl = null;
  var toggleBtnEl = null;
  var hoverZoneEl = null;
  var backdropEl = null;

  var desktopMq = window.matchMedia('(min-width: 768px)');
  var hoverMq = window.matchMedia('(hover: hover)');

  function isDesktop() {
    return desktopMq.matches;
  }

  function canHover() {
    return hoverMq.matches;
  }

  function clearCloseTimer() {
    if (closeTimerId !== null) {
      clearTimeout(closeTimerId);
      closeTimerId = null;
    }
  }

  function scheduleAutoClose() {
    clearCloseTimer();
    closeTimerId = setTimeout(function () {
      closeTimerId = null;
      if (!isPointerInsideSidebar && !isPointerInsideZone && !isFocusInsideSidebar) {
        isAutoRevealed = false;
        syncSidebarVisuals();
      }
    }, CLOSE_DELAY_MS);
  }

  function setToggleVisibility(showOnDesktop) {
    if (!toggleBtnEl) return;
    if (showOnDesktop) {
      toggleBtnEl.classList.remove('md:hidden');
      toggleBtnEl.classList.add('md:inline-flex');
    } else {
      toggleBtnEl.classList.add('md:hidden');
      toggleBtnEl.classList.remove('md:inline-flex');
    }
  }

  function setExpandedAria(expanded) {
    if (!toggleBtnEl) return;
    toggleBtnEl.setAttribute('aria-expanded', expanded ? 'true' : 'false');
    toggleBtnEl.setAttribute(
      'aria-label',
      expanded ? 'Tutup menu navigasi' : 'Buka menu navigasi'
    );
  }

  function showSidebarTransform(visible) {
    if (!sidebarEl) return;
    if (visible) {
      sidebarEl.classList.remove('-translate-x-full');
      sidebarEl.classList.add('translate-x-0');
    } else {
      sidebarEl.classList.remove('translate-x-0');
      sidebarEl.classList.add('-translate-x-full');
    }
  }

  function setBackdropVisible(visible) {
    if (!backdropEl) return;
    if (visible) {
      backdropEl.classList.remove('hidden');
    } else {
      backdropEl.classList.add('hidden');
    }
  }

  function setHoverZoneVisible(visible) {
    if (!hoverZoneEl) return;
    if (visible) {
      hoverZoneEl.classList.remove('hidden');
    } else {
      hoverZoneEl.classList.add('hidden');
    }
  }

  // Perilaku aktif berdasarkan ukuran layar, kemampuan hover, dan mode:
  // - 'static-desktop' : layar >= 768px dan mode === 'static'
  // - 'auto-hover'     : layar >= 768px, mode === 'auto', dan (hover: hover)
  // - 'overlay'        : layar < 768px, atau layar >= 768px tanpa hover pada mode 'auto'
  function getActiveBehavior() {
    if (!isDesktop()) {
      return 'overlay';
    }
    if (currentMode === 'static') {
      return 'static-desktop';
    }
    if (canHover()) {
      return 'auto-hover';
    }
    return 'overlay';
  }

  function syncSidebarVisuals() {
    if (!sidebarEl) return;
    var behavior = getActiveBehavior();

    if (behavior === 'static-desktop') {
      clearCloseTimer();
      isOverlayOpen = false;
      isAutoRevealed = false;
      setToggleVisibility(false);
      setHoverZoneVisible(false);
      setBackdropVisible(false);
      setExpandedAria(false);
      showSidebarTransform(true);
      return;
    }

    if (behavior === 'auto-hover') {
      isOverlayOpen = false;
      setToggleVisibility(false);
      setHoverZoneVisible(true);
      setBackdropVisible(false);
      setExpandedAria(false);
      showSidebarTransform(isAutoRevealed);
      return;
    }

    // behavior === 'overlay'
    clearCloseTimer();
    isAutoRevealed = false;
    setHoverZoneVisible(false);
    setToggleVisibility(true);
    setBackdropVisible(isOverlayOpen);
    setExpandedAria(isOverlayOpen);
    showSidebarTransform(isOverlayOpen);
  }

  function closeSidebar({ restoreFocus } = {}) {
    var behavior = getActiveBehavior();
    if (behavior === 'overlay') {
      if (!isOverlayOpen) return;
      isOverlayOpen = false;
      syncSidebarVisuals();
      if (restoreFocus && toggleBtnEl) {
        toggleBtnEl.focus();
      }
      return;
    }

    if (behavior === 'auto-hover') {
      clearCloseTimer();
      isAutoRevealed = false;
      syncSidebarVisuals();
      if (restoreFocus && sidebarEl && sidebarEl.contains(document.activeElement)) {
        document.activeElement.blur();
      }
    }
  }

  function createHelperElements() {
    hoverZoneEl = document.createElement('div');
    hoverZoneEl.id = 'sp-sidebar-hover-zone';
    hoverZoneEl.setAttribute('aria-hidden', 'true');
    hoverZoneEl.style.top = HEADER_OFFSET;
    hoverZoneEl.className = 'hidden fixed left-0 bottom-0 z-[34] w-3 bg-transparent';

    backdropEl = document.createElement('div');
    backdropEl.id = 'sp-sidebar-backdrop';
    backdropEl.setAttribute('aria-hidden', 'true');
    backdropEl.style.top = HEADER_OFFSET;
    backdropEl.className = 'hidden fixed inset-x-0 bottom-0 z-[34] bg-slate-950/50 transition-opacity duration-200';

    document.body.appendChild(hoverZoneEl);
    document.body.appendChild(backdropEl);
  }

  function bindEvents() {
    if (toggleBtnEl) {
      toggleBtnEl.addEventListener('click', function () {
        if (getActiveBehavior() !== 'overlay') return;
        isOverlayOpen = !isOverlayOpen;
        syncSidebarVisuals();
        if (isOverlayOpen && sidebarEl) {
          var firstLink = sidebarEl.querySelector('a[href]');
          if (firstLink) {
            firstLink.focus();
          }
        }
      });
    }

    if (backdropEl) {
      backdropEl.addEventListener('click', function () {
        closeSidebar({ restoreFocus: true });
      });
    }

    if (hoverZoneEl) {
      hoverZoneEl.addEventListener('mouseenter', function () {
        isPointerInsideZone = true;
        if (getActiveBehavior() === 'auto-hover') {
          clearCloseTimer();
          isAutoRevealed = true;
          syncSidebarVisuals();
        }
      });

      hoverZoneEl.addEventListener('mouseleave', function () {
        isPointerInsideZone = false;
        if (getActiveBehavior() === 'auto-hover' && !isPointerInsideSidebar && !isFocusInsideSidebar) {
          scheduleAutoClose();
        }
      });
    }

    if (sidebarEl) {
      sidebarEl.addEventListener('mouseenter', function () {
        isPointerInsideSidebar = true;
        if (getActiveBehavior() === 'auto-hover') {
          clearCloseTimer();
          isAutoRevealed = true;
          syncSidebarVisuals();
        }
      });

      sidebarEl.addEventListener('mouseleave', function () {
        isPointerInsideSidebar = false;
        if (getActiveBehavior() === 'auto-hover' && !isPointerInsideZone && !isFocusInsideSidebar) {
          scheduleAutoClose();
        }
      });

      sidebarEl.addEventListener('focusin', function () {
        isFocusInsideSidebar = true;
        if (getActiveBehavior() === 'auto-hover') {
          clearCloseTimer();
          isAutoRevealed = true;
          syncSidebarVisuals();
        }
      });

      sidebarEl.addEventListener('focusout', function (e) {
        var nextTarget = e.relatedTarget;
        if (nextTarget && sidebarEl.contains(nextTarget)) {
          return;
        }
        isFocusInsideSidebar = false;
        if (getActiveBehavior() === 'auto-hover' && !isPointerInsideSidebar && !isPointerInsideZone) {
          scheduleAutoClose();
        }
      });

      sidebarEl.addEventListener('click', function (e) {
        var link = e.target.closest('a[href]');
        if (!link) return;
        if (getActiveBehavior() === 'overlay') {
          isOverlayOpen = false;
          syncSidebarVisuals();
        }
      });
    }

    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      var behavior = getActiveBehavior();
      if (behavior === 'overlay' && isOverlayOpen) {
        closeSidebar({ restoreFocus: true });
      } else if (behavior === 'auto-hover' && isAutoRevealed) {
        closeSidebar({ restoreFocus: true });
      }
    });

    function handleViewportOrDeviceChange() {
      syncSidebarVisuals();
    }

    if (typeof desktopMq.addEventListener === 'function') {
      desktopMq.addEventListener('change', handleViewportOrDeviceChange);
    } else if (typeof desktopMq.addListener === 'function') {
      desktopMq.addListener(handleViewportOrDeviceChange);
    }

    if (typeof hoverMq.addEventListener === 'function') {
      hoverMq.addEventListener('change', handleViewportOrDeviceChange);
    } else if (typeof hoverMq.addListener === 'function') {
      hoverMq.addListener(handleViewportOrDeviceChange);
    }

    window.addEventListener('resize', handleViewportOrDeviceChange);
  }

  function init() {
    sidebarEl = document.getElementById('app-sidebar');
    toggleBtnEl = document.getElementById('btn-sidebar-toggle');
    if (!sidebarEl) return;

    createHelperElements();
    bindEvents();
    syncSidebarVisuals();
  }

  window.SportifySidebar = {
    getMode: function () {
      return currentMode;
    },
    setMode: function (mode) {
      if (!mode || !VALID_MODES[mode]) {
        return currentMode;
      }
      currentMode = mode;
      writeStoredMode(mode);
      document.documentElement.setAttribute('data-sidebar-mode', mode);
      isOverlayOpen = false;
      isAutoRevealed = false;
      clearCloseTimer();
      syncSidebarVisuals();
      return currentMode;
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();