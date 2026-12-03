/*!
 * 앱 도우미 위젯 — 앱 화면 오른쪽 아래에 💬 버튼을 붙입니다.
 *
 * 사용법 (앱 HTML의 </body> 바로 앞에 한 줄):
 *   <script src="https://<챗봇 주소>/widget.js" data-app="yerang-k/eumun-quiz" defer></script>
 *
 *   data-app      챗봇 「앱목록」의 저장소 이름 (owner/repo). 이 앱 기준으로 답합니다.
 *   data-position "left" 로 주면 왼쪽 아래에 붙습니다. (기본: 오른쪽)
 *   data-label    버튼에 마우스를 올렸을 때 보이는 글자 (기본: 사용법 도우미)
 */
(function () {
  'use strict';
  if (window.__appHelpdeskWidget) return;
  window.__appHelpdeskWidget = true;

  var me = document.currentScript || (function () {
    var s = document.querySelectorAll('script[src*="widget.js"]');
    return s[s.length - 1];
  })();
  if (!me) return;
  var base = me.src.replace(/widget\.js(\?.*)?$/, '');
  var app = me.getAttribute('data-app') || '';
  var left = me.getAttribute('data-position') === 'left';
  var label = me.getAttribute('data-label') || '사용법 도우미';
  var side = left ? 'left' : 'right';

  var css = document.createElement('style');
  css.textContent =
    '.ahd-btn{position:fixed;bottom:20px;' + side + ':20px;z-index:2147483000;width:52px;height:52px;border-radius:50%;border:0;' +
    'background:#2f5d50;color:#fff;cursor:pointer;box-shadow:0 6px 20px rgba(0,0,0,.22);display:grid;place-items:center;' +
    'transition:transform .15s ease}' +
    '.ahd-btn:hover{transform:scale(1.06)}.ahd-btn:focus-visible{outline:3px solid #8cc2ae;outline-offset:2px}' +
    '.ahd-btn svg{width:24px;height:24px}' +
    '.ahd-frame{position:fixed;bottom:84px;' + side + ':20px;z-index:2147483000;width:380px;height:min(620px,calc(100vh - 110px));' +
    'border:0;border-radius:18px;box-shadow:0 18px 50px rgba(0,0,0,.28);background:#f4f2ee;display:none}' +
    '.ahd-frame.open{display:block}' +
    '@media (max-width:480px){.ahd-frame{left:0;right:0;bottom:0;width:100%;height:100%;border-radius:0}' +
    '.ahd-frame.open~.ahd-btn{display:none}}' +
    '@media (prefers-reduced-motion:reduce){.ahd-btn{transition:none}}';
  document.head.appendChild(css);

  var frame = document.createElement('iframe');
  frame.className = 'ahd-frame';
  frame.title = label;
  frame.setAttribute('loading', 'lazy');

  var btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'ahd-btn';
  btn.title = label;
  btn.setAttribute('aria-label', label);
  btn.setAttribute('aria-expanded', 'false');
  var ICON_CHAT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><path d="M9.5 9a2.5 2.5 0 0 1 4.86.83c0 1.67-2.5 2.5-2.5 2.5"/><path d="M12 15h.01"/></svg>';
  var ICON_CLOSE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>';
  btn.innerHTML = ICON_CHAT;

  function toggle(open) {
    if (open && !frame.src) frame.src = base + 'index.html?embed=1&app=' + encodeURIComponent(app);
    frame.classList.toggle('open', open);
    btn.setAttribute('aria-expanded', String(open));
    btn.innerHTML = open ? ICON_CLOSE : ICON_CHAT;
  }
  btn.addEventListener('click', function () { toggle(!frame.classList.contains('open')); });
  window.addEventListener('message', function (e) {
    if (e.source === frame.contentWindow && e.data && e.data.type === 'helpdesk:close') { toggle(false); btn.focus(); }
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && frame.classList.contains('open')) toggle(false);
  });

  function mount() { document.body.appendChild(frame); document.body.appendChild(btn); }
  if (document.body) mount(); else document.addEventListener('DOMContentLoaded', mount);
})();
