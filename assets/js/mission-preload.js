// Keep the mission scene hidden behind a simple load card until the initial
// Three.js assets have either loaded or failed. The existing Begin gesture
// then starts each page's authored intro and unlocks audio/input normally.
const manager = window.__missionLoadManager;
const overlay = document.getElementById('overlay');
const button = document.getElementById('startBtn');
if (manager && overlay && button) {
  const originalLabel = button.textContent.trim();
  const isMatch = /match|duel/i.test(originalLabel);
  const style = document.createElement('style');
  style.textContent = `
    #overlay.mission-loading{background:rgba(4,7,12,.985)!important;backdrop-filter:blur(10px)}
    #overlay.mission-loading h1{opacity:.72;letter-spacing:.12em}
    #overlay.mission-loading .padControls{opacity:.45}
    #overlay.mission-loading #startBtn{min-width:168px;opacity:.7;cursor:wait}
    #overlay:not(.mission-loading) #startBtn:disabled{opacity:1;cursor:pointer}
  `;
  document.head.append(style);
  overlay.classList.add('mission-loading');
  button.disabled = true;
  button.textContent = 'Loading scene…';

  let finished = false;
  let finishTimer = 0;
  const finish = (timedOut = false) => {
    if (finished) return;
    finished = true;
    clearTimeout(finishTimer);
    // Keep a short minimum loading beat so the splash does not flicker on
    // fast local caches. The world stays covered until the scene is ready.
    setTimeout(() => {
      overlay.classList.remove('mission-loading');
      button.disabled = false;
      button.textContent = timedOut ? 'Start scene' : (isMatch ? originalLabel : 'Begin');
      if (timedOut) {
        const hint = overlay.querySelector('.padControls');
        if (hint) hint.textContent = 'Some details may finish loading after entry.';
      }
    }, 450);
  };
  manager.onLoad = finish;
  manager.onError = () => {};
  // Some remote GLB/texture requests can remain open without settling the
  // LoadingManager. Keep the card up while the world assembles, but provide a
  // manual escape hatch instead of leaving a mission permanently blocked.
  finishTimer = setTimeout(() => finish(true), 30000);
  if (manager.itemsLoaded >= manager.itemsTotal && manager.itemsTotal > 0) finish();
  else if (manager.itemsTotal === 0) {
    addEventListener('load', () => setTimeout(finish, 1100), { once: true });
    // Some cached module pages can finish before the helper runs.
    if (document.readyState === 'complete') setTimeout(finish, 1100);
  }
}
