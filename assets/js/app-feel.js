// app-feel-no-os-gestures — Kyle (Dec 26, 2026): OS highlighting and
// gestures must not come through on the game. No text selection, no
// long-press callout/magnifier, no pinch/double-tap zoom, no image
// drag, no overscroll bounce. Real text inputs keep typing + caret;
// selection inside the input itself is the only selection allowed.
// Loaded as a classic script in <head> on every player-facing page so
// the rules are in force before first paint/interaction.
(function () {
  var css = [
    'html,body{overscroll-behavior:none;-webkit-text-size-adjust:100%}',
    '*{-webkit-user-select:none!important;user-select:none!important;-webkit-touch-callout:none!important;-webkit-tap-highlight-color:transparent}',
    'input,textarea,[contenteditable="true"],[contenteditable=""]{-webkit-user-select:text!important;user-select:text!important;-webkit-touch-callout:default!important}',
    'img,canvas,video{-webkit-user-drag:none;user-drag:none}',
    'button,select,label,a{touch-action:manipulation}'
  ].join('\n');
  var style = document.createElement('style');
  style.id = 'app-feel-no-os-gestures';
  style.textContent = css;
  (document.head || document.documentElement).appendChild(style);

  function isTextField(t) {
    return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' ||
      t.isContentEditable === true);
  }
  // Long-press callout / context menu / selection / drag: blocked
  // everywhere except inside a real text field.
  ['contextmenu', 'selectstart', 'dragstart'].forEach(function (type) {
    document.addEventListener(type, function (e) {
      if (!isTextField(e.target)) e.preventDefault();
    }, { capture: true });
  });
  // iOS Safari pinch zoom fires proprietary gesture events; the
  // viewport meta (maximum-scale=1, user-scalable=no) alone is ignored
  // by newer iOS, so cancel them outright.
  ['gesturestart', 'gesturechange', 'gestureend'].forEach(function (type) {
    document.addEventListener(type, function (e) { e.preventDefault(); },
      { passive: false });
  });
  // Two-finger touchmove is a pinch in every other browser; the game
  // has no pinch controls, so cancel it before it zooms the page.
  document.addEventListener('touchmove', function (e) {
    if (e.touches && e.touches.length > 1) e.preventDefault();
  }, { passive: false });
  // Double-tap zoom is covered by touch-action:manipulation on
  // controls, touch-action:none on game canvases, and the viewport
  // meta — a touchend preventDefault here would eat real rapid taps.
})();
