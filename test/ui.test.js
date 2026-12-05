// 화면 시험: node test/ui.test.js  (Playwright 필요)
// docs/index.html 을 띄우고, 서버 호출은 gas-sim(실제 Code.gs)으로 처리합니다.
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { chromium } = require('playwright');
const { createSim } = require('./gas-sim');

const WEB = path.join(__dirname, '..', 'docs');
const API = 'https://gas.test/exec';

function serve() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const u = new URL(req.url, 'http://x');
      if (u.pathname === '/host.html') {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        const extra = u.searchParams.get('attrs') || '';
        return res.end('<!doctype html><meta charset="utf-8"><title>호스트 앱</title><h1>음운 퀴즈(가짜)</h1>' +
          '<script src="/' + (u.searchParams.get('off') ? 'widget-off.js' : 'widget.js') + '" data-app="yerang-k/eumun-quiz" ' + extra + ' defer></script>');
      }
      if (u.pathname === '/widget-off.js') {
        res.setHeader('Content-Type', 'text/javascript');
        return res.end(fs.readFileSync(path.join(WEB, 'widget.js'), 'utf8').replace(/var ENABLED = (true|false);/, 'var ENABLED = false;'));
      }
      let file = path.join(WEB, u.pathname === '/' ? 'index.html' : u.pathname);
      if (!file.startsWith(WEB) || !fs.existsSync(file)) { res.statusCode = 404; return res.end('no'); }
      let body = fs.readFileSync(file);
      if (file.endsWith('index.html')) body = Buffer.from(body.toString().replace(/API_URL: '[^']*'/, "API_URL: '" + API + "'"));
      res.setHeader('Content-Type', file.endsWith('.js') ? 'text/javascript' : 'text/html; charset=utf-8');
      res.end(body);
    }).listen(0, () => resolve(srv));
  });
}

let pass = 0, fail = 0;
async function t(name, fn) {
  try { await fn(); pass++; console.log('  ✓ ' + name); }
  catch (e) { fail++; console.log('  ✗ ' + name + '\n    ' + (e && e.message)); }
}

(async () => {
  const srv = await serve();
  const base = 'http://127.0.0.1:' + srv.address().port;
  const browser = await chromium.launch();

  const sim = createSim({
    props: { GEMINI_KEY: 'k', GITHUB_TOKEN: 't' },
    readmes: { 'yerang-k/eumun-quiz': '# 음운 변동 퀴즈\n문항 관리 설명' },
    geminiReply: (p, body) => {
      if (body.generationConfig.responseSchema.properties.apps) return { apps: [12] };
      if (/오류가 나요/.test(p)) return { answer: '설명서에 없는 내용입니다. 「오류·문의 남기기」를 이용해 주세요.', suggestReport: true };
      return { answer: '다음 순서로 하세요.\n1. 「🛠 문항 관리(교사용)」를 누릅니다.\n2. **학생 배부용 파일**을 내려받습니다.\n<img src=x onerror=alert(1)>', suggestReport: false };
    }
  });
  sim.ctx.setup();
  sim.ctx.syncKnowledge();

  async function newPage(url, viewport) {
    const ctx = await browser.newContext({ viewport: viewport || { width: 1100, height: 800 } });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error' && !/pretendard|jsdelivr|ERR_/.test(m.text())) errors.push(m.text()); });
    page.on('dialog', (d) => { errors.push('dialog: ' + d.message()); d.dismiss(); });
    await ctx.route('https://cdn.jsdelivr.net/**', (r) => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
    await ctx.route(API + '**', async (route) => {
      const req = route.request();
      await new Promise((r) => setTimeout(r, 150));
      const out = req.method() === 'POST' ? sim.post(JSON.parse(req.postData())) : sim.get({ action: 'apps' });
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(out), headers: { 'Access-Control-Allow-Origin': '*' } });
    });
    await page.goto(url);
    return { page, errors, ctx };
  }

  console.log('채팅 화면');
  await t('앱 목록이 분류별로 표시되고 선택 상자가 채워짐', async () => {
    const { page, errors, ctx } = await newPage(base + '/');
    await page.waitForSelector('[data-pick="yerang-k/eumun-quiz"]');
    const groups = await page.$$eval('.group-title', (els) => els.map((e) => e.textContent));
    assert.deepStrictEqual(groups, ['업무', '수업', '학급', '행사']);
    const n = await page.$$eval('#appSelect option', (o) => o.length);
    assert.strictEqual(n, 16); // 전체 + 15
    assert.deepStrictEqual(errors, []);
    await ctx.close();
  });

  await t('질문 → 안전한 렌더링(목록·굵게·버튼명), HTML 주입 무력화, 앱 열기 칩', async () => {
    const { page, errors, ctx } = await newPage(base + '/');
    await page.waitForSelector('[data-pick]');
    await page.fill('#input', '학생 배부용 파일은 어떻게 만들어요?');
    await page.keyboard.press('Enter');
    await page.waitForSelector('.msg.bot ol li');
    const html = await page.$eval('.msg.bot:last-child .bubble', (b) => b.innerHTML);
    assert.ok(/<strong>학생 배부용 파일<\/strong>/.test(html));
    assert.ok(/btn-label/.test(html));
    assert.ok(!/<img/.test(html), 'img 태그가 그대로 들어감');
    assert.ok(/음운 변동 퀴즈 열기/.test(html));
    assert.strictEqual(await page.$$eval('.fb button', (b) => b.length), 2);
    assert.deepStrictEqual(errors, []);
    await ctx.close();
  });

  await t('👎 평가 → 시트 기록 + 문의 안내', async () => {
    const { page, ctx } = await newPage(base + '/?app=yerang-k/eumun-quiz');
    await page.waitForSelector('[data-ask]');
    await page.click('[data-ask]');
    await page.waitForSelector('.fb button[data-fb="down"]');
    await page.click('.fb button[data-fb="down"]');
    await page.waitForSelector('text=도움이 되지 못해');
    await page.waitForTimeout(400);
    const rows = sim.sheets['질문기록'].rows;
    assert.strictEqual(rows[rows.length - 1][6], '👎');
    await ctx.close();
  });

  await t('오류 증상 → 「오류로 신고하기」 → 신고 창(앱 미리 선택) → 접수번호 표시', async () => {
    const { page, errors, ctx } = await newPage(base + '/?app=yerang-k/eumun-quiz');
    await page.waitForSelector('[data-ask]');
    await page.fill('#input', '저장하면 오류가 나요');
    await page.click('#sendBtn');
    await page.waitForSelector('[data-report]');
    await page.click('[data-report]');
    await page.waitForSelector('#reportDlg[open]');
    assert.strictEqual(await page.inputValue('#rApp'), 'yerang-k/eumun-quiz');
    await page.fill('#rSymptom', '저장 버튼을 누르면 오류 창이 떠요');
    await page.fill('#rContact', '메신저 김○○');
    await page.check('#rAgree');
    await page.click('#reportSubmit');
    await page.waitForSelector('text=신고가 접수되었습니다');
    const code = await page.$eval('.msg.bot:last-child code', (c) => c.textContent);
    assert.ok(/^R\d{6}-[0-9A-F]{4}$/.test(code));
    const row = sim.sheets['오류신고'].rows.slice(-1)[0];
    assert.strictEqual(row[1], code);
    assert.ok(/Windows|Linux|기타/.test(row[6]));
    assert.deepStrictEqual(errors, []);
    await ctx.close();
  });

  await t('개인정보 확인란을 안 누르면 보내지 않음', async () => {
    const { page, ctx } = await newPage(base + '/');
    await page.waitForSelector('[data-pick]');
    const before = sim.sheets['오류신고'].rows.length;
    await page.click('#reportOpen');
    await page.selectOption('#rApp', 'yerang-k/eumun-quiz');
    await page.fill('#rSymptom', '오류가 나요 계속');
    await page.click('#reportSubmit');
    await page.waitForTimeout(400);
    assert.strictEqual(sim.sheets['오류신고'].rows.length, before);
    assert.ok(await page.$('#reportDlg[open]'));
    await ctx.close();
  });

  await t('휴대폰 폭(390px)에서 가로 스크롤 없음', async () => {
    const { page, ctx } = await newPage(base + '/', { width: 390, height: 800 });
    await page.waitForSelector('[data-pick]');
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(over <= 0, '가로 넘침 ' + over + 'px');
    await page.screenshot({ path: path.join(__dirname, 'shot-mobile.png') });
    await ctx.close();
  });

  console.log('위젯');
  await t('앱 안 💬 버튼 → 해당 앱 고정 챗봇 열림, 닫기 버튼으로 닫힘', async () => {
    const { page, errors, ctx } = await newPage(base + '/host.html?helpdesk=preview');
    await page.waitForSelector('.ahd-btn');
    assert.strictEqual(await page.$eval('.ahd-frame', (f) => getComputedStyle(f).display), 'none');
    await page.click('.ahd-btn');
    const frameEl = await page.waitForSelector('.ahd-frame.open');
    const src = await frameEl.getAttribute('src');
    assert.ok(/embed=1&app=yerang-k%2Feumun-quiz/.test(src));
    const f = await frameEl.contentFrame();
    await f.waitForSelector('h2:has-text("음운 변동 퀴즈 도우미")');
    assert.strictEqual(await f.$eval('#appSelect', (s) => getComputedStyle(s).display), 'none');
    await page.screenshot({ path: path.join(__dirname, 'shot-widget.png') });
    await f.click('#closeBtn');
    await page.waitForSelector('.ahd-frame:not(.open)', { state: 'attached' });
    assert.strictEqual(await page.$eval('.ahd-btn', (b) => b.getAttribute('aria-expanded')), 'false');
    assert.deepStrictEqual(errors, []);
    await ctx.close();
  });

  await t('켜기 스위치(ENABLED=false): 버튼이 없고 AppHelpdesk 함수는 오류 없이 동작', async () => {
    const { page, errors, ctx } = await newPage(base + '/host.html?off=1');
    await page.waitForTimeout(300);
    assert.strictEqual(await page.$('.ahd-btn'), null);
    await page.evaluate(() => { AppHelpdesk.show(); AppHelpdesk.open(); AppHelpdesk.hide(); });
    assert.strictEqual(await page.$('.ahd-btn'), null);
    assert.ok(/\?app=yerang-k%2Feumun-quiz$/.test(await page.evaluate(() => AppHelpdesk.url())));
    assert.deepStrictEqual(errors, []);
    await ctx.close();
  });

  await t('켜기 스위치 현재 값: 켜져 있으면 preview 없이도 버튼이 보임', async () => {
    const on = /var ENABLED = true;/.test(fs.readFileSync(path.join(WEB, 'widget.js'), 'utf8'));
    const { page, errors, ctx } = await newPage(base + '/host.html');
    await page.waitForTimeout(300);
    assert.strictEqual(!!(await page.$('.ahd-btn')), on);
    assert.deepStrictEqual(errors, []);
    await ctx.close();
  });

  await t('data-show="manual": 교사 화면에서 show() 부를 때만 보임, hide()로 창까지 닫힘', async () => {
    const { page, errors, ctx } = await newPage(base + '/host.html?helpdesk=preview&attrs=' + encodeURIComponent('data-show="manual"'));
    await page.waitForSelector('.ahd-btn', { state: 'attached' });
    assert.strictEqual(await page.isVisible('.ahd-btn'), false);
    await page.evaluate(() => AppHelpdesk.show());
    assert.strictEqual(await page.isVisible('.ahd-btn'), true);
    await page.evaluate(() => AppHelpdesk.open());
    await page.waitForSelector('.ahd-frame.open');
    await page.evaluate(() => AppHelpdesk.hide());
    assert.strictEqual(await page.isVisible('.ahd-btn'), false);
    assert.strictEqual(await page.isVisible('.ahd-frame'), false);
    assert.deepStrictEqual(errors, []);
    await ctx.close();
  });

  await t('data-show-if-url: 주소 조건이 맞을 때만 보임', async () => {
    const attrs = encodeURIComponent('data-show-if-url="mode=teacher"');
    const a = await newPage(base + '/host.html?helpdesk=preview&attrs=' + attrs);
    await a.page.waitForSelector('.ahd-btn', { state: 'attached' });
    assert.strictEqual(await a.page.isVisible('.ahd-btn'), false);
    await a.ctx.close();
    const b = await newPage(base + '/host.html?helpdesk=preview&mode=teacher&attrs=' + attrs);
    await b.page.waitForSelector('.ahd-btn');
    assert.strictEqual(await b.page.isVisible('.ahd-btn'), true);
    await b.ctx.close();
  });

  await t('API 주소가 비어 있으면 설정 안내 표시', async () => {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await ctx.route(base + '/', async (route) => {
      const body = fs.readFileSync(path.join(WEB, 'index.html'), 'utf8').replace(/API_URL: '[^']*'/, "API_URL: ''");
      route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body });
    });
    await ctx.route('https://cdn.jsdelivr.net/**', (r) => r.fulfill({ status: 200, body: '' }));
    await page.goto(base + '/');
    await page.waitForSelector('text=관리자 설정이 필요합니다');
    await ctx.close();
  });

  await browser.close();
  srv.close();
  console.log('\n결과: ' + pass + '개 통과, ' + fail + '개 실패');
  process.exit(fail ? 1 : 0);
})();
