const nav = document.querySelector('nav.levels');
if (nav && getComputedStyle(nav).position === 'fixed' && !nav.hidden) {
  const style = document.createElement('style');
  style.textContent = `
    nav.levels.mission-drawer{position:fixed!important;inset:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) auto!important;z-index:99!important;
      width:min(320px,86vw)!important;max-width:none!important;box-sizing:border-box!important;
      display:flex!important;flex-direction:column!important;flex-wrap:nowrap!important;justify-content:flex-start!important;
      align-items:stretch!important;gap:8px!important;padding:68px 14px calc(18px + env(safe-area-inset-bottom))!important;overflow-y:auto!important;
      background:rgba(7,12,21,.97)!important;border-left:1px solid rgba(255,210,122,.3)!important;
      box-shadow:-20px 0 50px rgba(0,0,0,.48)!important;transform:translateX(calc(100% + 2px));
      transition:transform .24s ease!important;opacity:1!important;pointer-events:none!important;}
    nav.levels.mission-drawer.is-open{transform:translateX(0);pointer-events:auto!important}
    nav.levels.mission-drawer a{display:flex!important;align-items:center!important;min-height:44px!important;
      padding:10px 14px!important;border-radius:9px!important;background:rgba(255,255,255,.06)!important;
      font-size:15px!important;text-align:left!important;}
    nav.levels.mission-drawer a.cur{background:rgba(255,210,122,.14)!important;opacity:1!important}
    #missionDrawerToggle{position:fixed;right:max(12px,env(safe-area-inset-right));top:max(12px,env(safe-area-inset-top));z-index:100;width:48px;height:48px;
      display:grid;place-items:center;border:1px solid rgba(255,255,255,.35);border-radius:12px;
      background:rgba(7,12,21,.82);color:#fff;font:700 22px/1 system-ui,sans-serif;cursor:pointer;
      -webkit-tap-highlight-color:transparent;box-shadow:0 2px 12px rgba(0,0,0,.35);}
    #missionDrawerToggle:focus-visible,#missionDrawerHome:focus-visible{outline:2px solid #ffd27a;outline-offset:2px}
    #mission,#duelHud,#hud{top:68px!important}
    #missionDrawerHome{position:fixed;left:max(12px,env(safe-area-inset-left));top:max(12px,env(safe-area-inset-top));z-index:100;width:48px;height:48px;
      display:grid;place-items:center;border:1px solid rgba(255,210,122,.65);border-radius:12px;background:rgba(7,12,21,.9);color:#ffd27a;
      box-shadow:0 2px 12px rgba(0,0,0,.35);text-decoration:none;-webkit-tap-highlight-color:transparent}
    #missionDrawerHome svg{width:23px;height:23px;display:block}
    #missionDrawerBackdrop{position:fixed;inset:0;z-index:98;background:rgba(0,0,0,.35);opacity:0;
      pointer-events:none;transition:opacity .24s ease}
    #missionDrawerBackdrop.is-open{opacity:1;pointer-events:auto}
    @media (max-width:760px){
      #mission,#duelHud,#hud{top:calc(68px + env(safe-area-inset-top))!important;max-width:calc(100vw - 84px)!important;box-sizing:border-box}
      #joy{left:max(18px,env(safe-area-inset-left))!important;bottom:max(18px,env(safe-area-inset-bottom))!important}
      #joyBase{left:max(20px,env(safe-area-inset-left))!important;bottom:max(20px,env(safe-area-inset-bottom))!important}
      #fireBtn,#scopeBtn,#aimBtn{bottom:calc(24px + env(safe-area-inset-bottom))!important}
      #zoomBtn,#defuseBtn{bottom:calc(132px + env(safe-area-inset-bottom))!important}
      #useBtn{bottom:calc(90px + env(safe-area-inset-bottom))!important}
      #dialog{bottom:calc(156px + env(safe-area-inset-bottom))!important}
      #prompt{bottom:calc(164px + env(safe-area-inset-bottom))!important}
    }
    @media (prefers-reduced-motion:reduce){nav.levels.mission-drawer,#missionDrawerBackdrop{transition:none!important}}
  `;
  document.head.append(style);
  nav.classList.add('mission-drawer');
  nav.id ||= 'missionDrawer';
  nav.setAttribute('aria-label', 'Mission shortcuts');
  const home = document.createElement('a');
  home.id = 'missionDrawerHome'; home.href = new URL('menu.html', location.href).href;
  home.setAttribute('aria-label', 'Return to main menu'); home.title = 'Main menu';
  home.innerHTML = '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1V10Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>';
  const backdrop = document.createElement('div');
  backdrop.id = 'missionDrawerBackdrop';
  backdrop.setAttribute('aria-hidden', 'true');
  const toggle = document.createElement('button');
  toggle.id = 'missionDrawerToggle';
  toggle.type = 'button';
  toggle.textContent = '☰';
  toggle.setAttribute('aria-label', 'Open mission shortcuts');
  toggle.setAttribute('aria-controls', nav.id);
  toggle.setAttribute('aria-expanded', 'false');
  const close = () => {
    nav.classList.remove('is-open'); backdrop.classList.remove('is-open');
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-label', 'Open mission shortcuts');
  };
  const open = () => {
    nav.classList.add('is-open'); backdrop.classList.add('is-open');
    toggle.setAttribute('aria-expanded', 'true');
    toggle.setAttribute('aria-label', 'Close mission shortcuts');
  };
  toggle.addEventListener('click', () => nav.classList.contains('is-open') ? close() : open());
  backdrop.addEventListener('click', close);
  nav.addEventListener('click', (event) => { if (event.target.closest('a')) close(); });
  addEventListener('keydown', (event) => { if (event.key === 'Escape') close(); });
  document.body.append(home, backdrop, toggle);
}
