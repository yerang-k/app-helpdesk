/*!
 * 앱 도우미 위젯 — 앱 화면 오른쪽 아래에 💬 버튼을 붙이고, 누르면 옆에 챗봇이 열립니다.
 *
 * 기본 사용법 (앱 HTML의 </body> 바로 앞에 한 줄):
 *   <script src="https://yerang-k.github.io/app-helpdesk/widget.js" data-app="yerang-k/eumun-quiz" defer></script>
 *
 * 속성
 *   data-app         챗봇 「앱목록」의 저장소 이름 (owner/repo). 이 앱 기준으로 답합니다.
 *   data-show        "always"(기본) | "manual" — manual이면 앱이 AppHelpdesk.show()를 부를 때만 보입니다.
 *                    (교사 화면에서만 보이게 할 때 사용)
 *   data-show-if-url 주소(location.href)에 이 글자가 들어 있을 때만 보입니다. 예: "mode=teacher"
 *   data-position    "left"면 왼쪽 아래 (기본: 오른쪽)
 *   data-label       버튼 설명 글자 (기본: 사용법 도우미)
 *
 * 앱에서 부를 수 있는 함수
 *   AppHelpdesk.show()  버튼 보이기        AppHelpdesk.hide()  버튼·창 숨기기
 *   AppHelpdesk.open()  챗봇 창 열기       AppHelpdesk.close() 챗봇 창 닫기
 *
 * 켜기 스위치: 아래 ENABLED가 false인 동안에는 어떤 앱에서도 버튼이 나타나지 않습니다.
 *   (서버 연결 전 미리 붙여 두기용. 주소에 ?helpdesk=preview 를 붙이면 미리 볼 수 있습니다)
 */
(function () {
  'use strict';
  var ENABLED = false;

  if (window.AppHelpdesk && window.AppHelpdesk.__ready) return;

  var me = document.currentScript || (function () {
    var s = document.querySelectorAll('script[src*="widget.js"]');
    return s[s.length - 1];
  })();
  if (!me) return;

  var preview = /[?&]helpdesk=preview\b/.test(location.search);
  var base = me.src.replace(/widget\.js(\?.*)?$/, '');
  var app = me.getAttribute('data-app') || '';
  var mode = me.getAttribute('data-show') === 'manual' ? 'manual' : 'always';
  var urlRule = me.getAttribute('data-show-if-url') || '';
  var side = me.getAttribute('data-position') === 'left' ? 'left' : 'right';
  var label = me.getAttribute('data-label') || '사용법 도우미';

  var frame, btn, mounted = false, wanted = false;

  // 켜지지 않았어도 앱 코드가 오류 없이 부를 수 있게 함수는 항상 만들어 둡니다
  var api = {
    __ready: true,
    show: function () { wanted = true; sync(); },
    hide: function () { wanted = false; sync(); },
    open: function () { wanted = true; sync(); toggle(true); },
    close: function () { toggle(false); },
    url: function () { return base + '?app=' + encodeURIComponent(app); }
  };
  window.AppHelpdesk = api;

  if (!ENABLED && !preview) return;

  wanted = mode === 'always' && (!urlRule || location.href.indexOf(urlRule) !== -1);

  var css = document.createElement('style');
  css.textContent =
    '.ahd-btn{position:fixed;bottom:20px;' + side + ':20px;z-index:2147483000;width:52px;height:52px;border-radius:50%;border:0;' +
    'background:#2f5d50;color:#fff;cursor:pointer;box-shadow:0 6px 20px rgba(0,0,0,.22);display:grid;place-items:center;' +
    'transition:transform .15s ease;padding:0;margin:0}' +
    '.ahd-btn:hover{transform:scale(1.06)}.ahd-btn:focus-visible{outline:3px solid #8cc2ae;outline-offset:2px}' +
    '.ahd-btn svg{width:24px;height:24px}' +
    '.ahd-btn[hidden],.ahd-frame[hidden]{display:none!important}' +
    '.ahd-frame{position:fixed;bottom:84px;' + side + ':20px;z-index:2147483000;width:380px;height:min(640px,calc(100vh - 110px));' +
    'border:0;border-radius:18px;box-shadow:0 18px 50px rgba(0,0,0,.28);background:#f4f2ee;display:none;max-width:none;margin:0}' +
    '.ahd-frame.open{display:block}' +
    '@media (max-width:480px){.ahd-frame{left:0;right:0;bottom:0;width:100%;height:100%;border-radius:0}' +
    '.ahd-frame.open~.ahd-btn{display:none}}' +
    '@media print{.ahd-btn,.ahd-frame{display:none!important}}' +
    '@media (prefers-reduced-motion:reduce){.ahd-btn{transition:none}}';

  var ICON_CHAT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><path d="M9.5 9a2.5 2.5 0 0 1 4.86.83c0 1.67-2.5 2.5-2.5 2.5"/><path d="M12 15h.01"/></svg>';
  var ICON_CLOSE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>';

  function build() {
    document.head.appendChild(css);
    frame = document.createElement('iframe');
    frame.className = 'ahd-frame';
    frame.title = label;
    btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ahd-btn';
    btn.title = label;
    btn.setAttribute('aria-label', label);
    btn.setAttribute('aria-expanded', 'false');
    btn.innerHTML = ICON_CHAT;
    btn.addEventListener('click', function () { toggle(!frame.classList.contains('open')); });
    document.body.appendChild(frame);
    document.body.appendChild(btn);
    mounted = true;
    sync();
  }

  function sync() {
    if (!mounted) return;
    btn.hidden = !wanted;
    if (!wanted) toggle(false);
  }

  function toggle(open) {
    if (!mounted) return;
    if (open && !wanted) return;
    if (open && !frame.getAttribute('src')) frame.setAttribute('src', base + 'index.html?embed=1&app=' + encodeURIComponent(app));
    frame.classList.toggle('open', open);
    btn.setAttribute('aria-expanded', String(open));
    btn.innerHTML = open ? ICON_CLOSE : ICON_CHAT;
  }

  window.addEventListener('message', function (e) {
    if (frame && e.source === frame.contentWindow && e.data && e.data.type === 'helpdesk:close') { toggle(false); btn.focus(); }
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && frame && frame.classList.contains('open')) toggle(false);
  });

  if (document.body) build(); else document.addEventListener('DOMContentLoaded', build);
})();
