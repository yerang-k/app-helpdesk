// 서버(gas/Code.gs) 시험: node test/server.test.js
'use strict';
const assert = require('assert');
const { createSim } = require('./gas-sim');

let pass = 0, fail = 0;
function t(name, fn) {
  try { fn(); pass++; console.log('  ✓ ' + name); }
  catch (e) { fail++; console.log('  ✗ ' + name + '\n    ' + (e && e.message)); }
}

const READMES = {
  'yerang-k/eumun-quiz': '# 음운 변동 퀴즈\n<!-- 확인 필요: 비밀 메모 -->\n문항 관리는 「🛠 문항 관리(교사용)」에서 합니다.\n![스크린샷](a.png)',
  'yerang-k/korean-slide-cloud': '# 라이브 슬라이드 에디터\n설치는 install.html',
  'jjsolnae-high/room-booking': '# 특별실 예약\n관리자는 PIN으로 들어갑니다.'
};

function baseSim(extra) {
  const sim = createSim(Object.assign({
    props: { GEMINI_KEY: 'test-gemini', GITHUB_TOKEN: 'tok-main', 'GITHUB_TOKEN_JJSOLNAE-HIGH': 'tok-org', NOTIFY_EMAIL: 'admin@example.org' },
    readmes: READMES
  }, extra || {}));
  sim.ctx.setup();
  return sim;
}

console.log('설치·지식 갱신');
t('setup: 5개 탭과 기본 앱 목록, 매일 예약', () => {
  const sim = baseSim();
  ['앱목록', '지식', '질문기록', '오류신고', '자주묻는질문'].forEach((n) => assert.ok(sim.sheets[n], n + ' 탭 없음'));
  assert.strictEqual(sim.sheets['앱목록'].rows.length, 1 + 17);
  assert.ok(sim.calls.trigger);
  sim.ctx.setup(); // 두 번 실행해도 목록이 늘지 않음
  assert.strictEqual(sim.sheets['앱목록'].rows.length, 1 + 17);
  assert.strictEqual(sim.sheets['자주묻는질문'].rows.length, 2, '예시 1줄만 (두 번 실행해도 그대로)');
  assert.strictEqual(sim.sheets['자주묻는질문'].rows[1][0], 'N');
});

t('syncKnowledge: 사용=Y 앱만, README 저장소 대체, 주석·이미지 제거, 상태 기록', () => {
  const sim = baseSim();
  const report = sim.ctx.syncKnowledge();
  const kb = sim.sheets['지식'].rows.slice(1);
  assert.strictEqual(kb.length, 15, '사용=Y 15개');
  const quiz = kb.find((r) => r[0] === 'yerang-k/eumun-quiz');
  assert.ok(!/확인 필요|비밀 메모/.test(quiz[2]), '주석 제거');
  assert.ok(!/스크린샷/.test(quiz[2]), '이미지 제거');
  const slide = kb.find((r) => r[0] === 'yerang-k/korean-slide-editor');
  assert.ok(/라이브 슬라이드 에디터/.test(slide[2]), 'README 저장소(korean-slide-cloud)에서 읽음');
  const bell = kb.find((r) => r[0] === 'yerang-k/bell');
  assert.strictEqual(bell[5], 'README 없음');
  assert.ok(!kb.find((r) => r[0] === 'yerang-k/team-feedback-studio'), '사용=N 제외');
  assert.ok(/특별실 예약: 정상/.test(report));
  // 조직 저장소는 조직용 토큰을 씀
  const orgCall = sim.calls.github.find((c) => c.path === '/repos/jjsolnae-high/room-booking/readme');
  assert.strictEqual(orgCall.headers.Authorization, 'Bearer tok-org');
  const mainCall = sim.calls.github.find((c) => c.path === '/repos/yerang-k/eumun-quiz/readme');
  assert.strictEqual(mainCall.headers.Authorization, 'Bearer tok-main');
});

t('syncKnowledge: HELP.md가 있으면 README 앞에 합치고 상태 표시', () => {
  const sim = baseSim({ files: {
    'yerang-k/eumun-quiz/HELP.md': '# 음운 변동 퀴즈 사용 안내\n## 자주 하는 작업\n### 문항을 추가하려면\n1. 「＋ 새 문항」을 누릅니다.\n<!-- 메모 -->',
    'yerang-k/korean-slide-cloud/HELP.md': '# 라이브 슬라이드 에디터 사용 안내\n수업 모드 설명'
  } });
  sim.ctx.syncKnowledge();
  const kb = sim.sheets['지식'].rows.slice(1);
  const quiz = kb.find((r) => r[0] === 'yerang-k/eumun-quiz');
  assert.ok(quiz[2].indexOf('자세한 사용 안내 (HELP.md)') < quiz[2].indexOf('소개·설치 (README)'), 'HELP가 앞');
  assert.ok(/「＋ 새 문항」/.test(quiz[2]) && /문항 관리/.test(quiz[2]));
  assert.ok(!/메모/.test(quiz[2]), 'HELP 주석도 제거');
  assert.strictEqual(quiz[5], '정상');
  const slide = kb.find((r) => r[0] === 'yerang-k/korean-slide-editor');
  assert.ok(/수업 모드 설명/.test(slide[2]), 'HELP도 README 저장소에서 읽음');
  const room = kb.find((r) => r[0] === 'jjsolnae-high/room-booking');
  assert.strictEqual(room[5], '정상 (README만, HELP.md 없음)');
  assert.ok(sim.calls.github.some((c) => c.path === '/repos/yerang-k/eumun-quiz/contents/HELP.md'));
});

t('syncKnowledge: 문서가 너무 길면 45,000자로 자름 (시트 칸 한도 아래)', () => {
  const sim = baseSim({ files: { 'yerang-k/eumun-quiz/HELP.md': '가'.repeat(60000) } });
  sim.ctx.syncKnowledge();
  const quiz = sim.sheets['지식'].rows.slice(1).find((r) => r[0] === 'yerang-k/eumun-quiz');
  assert.ok(quiz[2].length < 50000);
  assert.strictEqual(quiz[5], '앞부분만 사용');
});

t('자주묻는질문: 사용=Y이고 그 앱 또는 모든 앱 항목만 프롬프트에, 예시(N)는 제외', () => {
  let prompt = '';
  const sim = baseSim({ geminiReply: (p) => { prompt = p; return { answer: '답', suggestReport: false }; } });
  sim.ctx.syncKnowledge();
  const faq = sim.sheets['자주묻는질문'];
  faq.appendRow(['Y', 'yerang-k/eumun-quiz', '학생 점수는 어디서 보나요?', '「결과 보기」 화면에서 봅니다.']);
  faq.appendRow(['Y', '', '모바일에서도 되나요?', '대부분 됩니다.']);
  faq.appendRow(['Y', 'yerang-k/bell', '종소리 바꾸기', '설정에서 바꿉니다.']);
  faq.appendRow(['N', 'yerang-k/eumun-quiz', '숨긴 질문', '숨긴 답']);
  sim.post({ action: 'ask', app: 'yerang-k/eumun-quiz', question: '점수 확인', clientId: 'faq1' });
  assert.ok(/\[관리자가 정한 답\]/.test(prompt));
  assert.ok(/\[음운 변동 퀴즈\] Q\. 학생 점수는 어디서 보나요\?/.test(prompt));
  assert.ok(/\[모든 앱\] Q\. 모바일에서도/.test(prompt));
  assert.ok(!/종소리 바꾸기|숨긴 질문|\(예시\)/.test(prompt));
  assert.ok(/가장 먼저 따릅니다/.test(prompt) && /충분히 자세하게/.test(prompt));
});

t('자주묻는질문이 없으면 그 칸은 프롬프트에 넣지 않음', () => {
  let prompt = '';
  const sim = baseSim({ geminiReply: (p) => { prompt = p; return { answer: '답', suggestReport: false }; } });
  sim.post({ action: 'ask', app: 'yerang-k/eumun-quiz', question: '질문', clientId: 'faq2' });
  assert.ok(!/\[관리자가 정한 답\]\n/.test(prompt));
});

t('checkSetup: 값은 노출하지 않음', () => {
  const sim = baseSim();
  const out = sim.ctx.checkSetup();
  assert.ok(/GEMINI_KEY: 있음/.test(out));
  assert.ok(!/test-gemini|tok-main|admin@example/.test(out));
});

console.log('앱 목록');
t('GET apps: 사용=Y만, 내부 칸(README 저장소) 숨김', () => {
  const sim = baseSim();
  const r = sim.get({ action: 'apps' });
  assert.ok(r.ok);
  assert.strictEqual(r.apps.length, 15);
  assert.ok(!r.apps.some((a) => a.repo === 'yerang-k/hwp_gemini_generator'));
  assert.ok(!('readmeRepo' in r.apps[0]));
});

console.log('질문');
t('앱을 고른 질문: 그 앱 README만 근거로 1회 호출', () => {
  const sim = baseSim();
  sim.ctx.syncKnowledge();
  let seen = '';
  sim.ctx.UrlFetchApp; // noop
  const sim2 = baseSim({ geminiReply: (p) => { seen = p; return { answer: '「🛠 문항 관리(교사용)」을 누르세요.', suggestReport: false }; } });
  sim2.ctx.syncKnowledge();
  const r = sim2.post({ action: 'ask', app: 'yerang-k/eumun-quiz', question: '문항은 어디서 고쳐요?', clientId: 'c1' });
  assert.ok(r.ok, r.error);
  assert.strictEqual(sim2.calls.gemini.length, 1, '라우팅 호출 없음');
  assert.ok(/\[음운 변동 퀴즈\] 설명서 시작/.test(seen));
  assert.ok(!/특별실 예약\] 설명서/.test(seen));
  assert.strictEqual(r.apps[0].name, '음운 변동 퀴즈');
  assert.ok(r.logId && /^[0-9a-f]{8}$/.test(r.logId));
  const log = sim2.sheets['질문기록'].rows[1];
  assert.strictEqual(log[2], '음운 변동 퀴즈');
});

t('앱 이름이 들어간 질문: AI 라우팅 없이 바로 해당 앱', () => {
  const sim = baseSim();
  sim.ctx.syncKnowledge();
  const r = sim.post({ action: 'ask', question: '특별실 예약 관리자 화면은 어떻게 들어가요?', clientId: 'c2' });
  assert.ok(r.ok);
  assert.strictEqual(sim.calls.gemini.length, 1);
  assert.strictEqual(r.apps[0].repo, 'jjsolnae-high/room-booking');
});

t('앱을 모를 때: AI가 번호로 고르고(최대 2개), 잘못된 번호는 무시', () => {
  const sim = baseSim({
    geminiReply: (p, body) => {
      const props = body.generationConfig.responseSchema.properties;
      if (props.apps) return { apps: [14, 99, 14, 5] }; // 14=청소당번 뽑기, 99=없음, 14 중복, 5=학교종 (사용=Y 순서 기준)
      return { answer: 'ok', suggestReport: true };
    }
  });
  sim.ctx.syncKnowledge();
  const r = sim.post({ action: 'ask', question: '학생 배부용 파일은 어떻게 만들어요?', clientId: 'c3' });
  assert.ok(r.ok);
  assert.strictEqual(sim.calls.gemini.length, 2);
  assert.strictEqual(r.apps.length, 2);
  assert.strictEqual(r.suggestReport, true);
});

t('개인정보 가림: 전화·메일·주민번호·계좌는 가리고 날짜는 그대로', () => {
  let seen = '';
  const sim = baseSim({ geminiReply: (p, body) => { seen = p; return body.generationConfig.responseSchema.properties.apps ? { apps: [] } : { answer: 'ok', suggestReport: false }; } });
  sim.ctx.syncKnowledge();
  sim.post({ action: 'ask', app: 'yerang-k/eumun-quiz', clientId: 'c4',
    question: '010-1234-5678 / a.b@school.kr / 080101-3123456 / 계좌 123-456789-01-234 / 2026-12-03 에 안 돼요' });
  assert.ok(!/1234-5678|a\.b@school|3123456|456789/.test(seen), '가림 실패');
  assert.ok(/2026-12-03/.test(seen), '날짜는 유지');
  const logged = sim.sheets['질문기록'].rows[1][3];
  assert.ok(!/1234-5678|school\.kr/.test(logged), '기록에도 가림');
});

t('빈 질문·너무 긴 질문 처리', () => {
  const sim = baseSim();
  assert.strictEqual(sim.post({ action: 'ask', question: '   ', clientId: 'c5' }).ok, false);
  let seen = '';
  const sim2 = baseSim({ geminiReply: (p) => { seen = p; return { answer: 'ok', suggestReport: false }; } });
  sim2.post({ action: 'ask', app: 'yerang-k/eumun-quiz', question: 'ㄱ'.repeat(5000), clientId: 'c5' });
  const q = seen.split('[선생님 질문]\n')[1];
  assert.strictEqual(q.length, 800);
});

t('같은 사용자 1분 8회 초과 시 차단, 다른 사용자는 통과', () => {
  const sim = baseSim();
  for (let i = 0; i < 8; i++) assert.ok(sim.post({ action: 'ask', app: 'yerang-k/eumun-quiz', question: 'q' + i, clientId: 'same' }).ok);
  const r = sim.post({ action: 'ask', app: 'yerang-k/eumun-quiz', question: 'q9', clientId: 'same' });
  assert.strictEqual(r.ok, false);
  assert.ok(/1분/.test(r.error));
  assert.ok(sim.post({ action: 'ask', app: 'yerang-k/eumun-quiz', question: 'x', clientId: 'other' }).ok);
});

t('하루 상한(DAILY_LIMIT)', () => {
  const sim = baseSim();
  sim.props.DAILY_LIMIT = '2';
  assert.ok(sim.post({ action: 'ask', app: 'yerang-k/eumun-quiz', question: 'a', clientId: 'd1' }).ok);
  assert.ok(sim.post({ action: 'ask', app: 'yerang-k/eumun-quiz', question: 'b', clientId: 'd2' }).ok);
  const r = sim.post({ action: 'ask', app: 'yerang-k/eumun-quiz', question: 'c', clientId: 'd3' });
  assert.ok(!r.ok && /오늘/.test(r.error));
});

t('AI 오류(500 두 번) → 안내 문구로 답함', () => {
  const sim = baseSim({ geminiReply: () => ({ __status: 500 }) });
  const r = sim.post({ action: 'ask', app: 'yerang-k/eumun-quiz', question: '질문', clientId: 'e1' });
  assert.ok(r.ok);
  assert.ok(/답변을 만들지 못했습니다/.test(r.answer));
});

t('GEMINI_KEY 없음 → 일반 오류 메시지 (내부 정보 노출 없음)', () => {
  const sim = baseSim();
  delete sim.props.GEMINI_KEY;
  const r = sim.post({ action: 'ask', app: 'yerang-k/eumun-quiz', question: '질문', clientId: 'e2' });
  assert.strictEqual(r.ok, false);
  assert.ok(!/GEMINI_KEY/.test(r.error));
});

t('제미나이 키는 주소가 아니라 헤더로 보냄', () => {
  const sim = baseSim();
  sim.post({ action: 'ask', app: 'yerang-k/eumun-quiz', question: '질문', clientId: 'e3' });
  const c = sim.calls.gemini[0];
  assert.ok(!/test-gemini/.test(c.url));
  assert.strictEqual(c.headers['x-goog-api-key'], 'test-gemini');
});

console.log('오류 신고');
t('신고 → Issue 생성(라벨), 연락처는 Issue에 없고 시트에만, 메일 알림', () => {
  const sim = baseSim();
  const r = sim.post({ action: 'report', app: 'yerang-k/eumun-quiz', clientId: 'r1',
    symptom: '저장 버튼을 누르면 오류가 나요 010-9999-8888', context: '문항 추가 후', device: 'Windows / Chrome', contact: 'teacher@school.kr' });
  assert.ok(r.ok, r.error);
  assert.ok(/^R\d{6}-[0-9A-F]{4}$/.test(r.ticket));
  assert.strictEqual(r.issueCreated, true);
  const call = sim.calls.github.find((c) => c.method === 'post');
  assert.strictEqual(call.path, '/repos/yerang-k/eumun-quiz/issues');
  assert.deepStrictEqual(call.body.labels, ['챗봇-신고']);
  assert.ok(!/teacher@school/.test(JSON.stringify(call.body)), '연락처가 Issue에 들어가면 안 됨');
  assert.ok(!/9999-8888/.test(JSON.stringify(call.body)), '전화번호 가림');
  const row = sim.sheets['오류신고'].rows[1];
  assert.strictEqual(row[7], 'teacher@school.kr');
  assert.ok(/issues\/1$/.test(row[8]));
  assert.strictEqual(sim.calls.mail.length, 1);
  assert.strictEqual(sim.calls.mail[0].to, 'admin@example.org');
});

t('라벨 권한 없음(422) → 라벨 없이 재시도', () => {
  const sim = baseSim({ labelForbidden: true });
  const r = sim.post({ action: 'report', app: 'yerang-k/eumun-quiz', symptom: '화면이 멈춰요 계속', clientId: 'r2' });
  assert.ok(r.issueCreated);
  const posts = sim.calls.github.filter((c) => c.method === 'post');
  assert.strictEqual(posts.length, 2);
  assert.ok(!posts[1].body.labels);
});

t('Issue 실패해도 시트·메일로 접수', () => {
  const sim = baseSim({ issueFail: true });
  const r = sim.post({ action: 'report', app: 'yerang-k/eumun-quiz', symptom: '화면이 멈춰요 계속', clientId: 'r3' });
  assert.ok(r.ok);
  assert.strictEqual(r.issueCreated, false);
  assert.ok(/Issue 생성 실패/.test(sim.sheets['오류신고'].rows[1][8]));
  assert.strictEqual(sim.calls.mail.length, 1);
});

t('사용=N 앱·없는 앱·짧은 증상은 거절', () => {
  const sim = baseSim();
  assert.strictEqual(sim.post({ action: 'report', app: 'yerang-k/team-feedback-studio', symptom: '오류가 납니다', clientId: 'r4' }).ok, false);
  assert.strictEqual(sim.post({ action: 'report', app: 'nobody/none', symptom: '오류가 납니다', clientId: 'r4' }).ok, false);
  assert.strictEqual(sim.post({ action: 'report', app: 'yerang-k/eumun-quiz', symptom: '안됨', clientId: 'r4' }).ok, false);
});

t('신고 1시간 5회 제한', () => {
  const sim = baseSim();
  for (let i = 0; i < 5; i++) assert.ok(sim.post({ action: 'report', app: 'yerang-k/eumun-quiz', symptom: '오류가 납니다 ' + i, clientId: 'r5' }).ok);
  assert.strictEqual(sim.post({ action: 'report', app: 'yerang-k/eumun-quiz', symptom: '오류가 납니다 6', clientId: 'r5' }).ok, false);
});

console.log('평가·기타');
t('답변 평가가 해당 기록에 저장', () => {
  const sim = baseSim();
  const r = sim.post({ action: 'ask', app: 'yerang-k/eumun-quiz', question: '질문', clientId: 'f1' });
  assert.ok(sim.post({ action: 'feedback', logId: r.logId, value: 'down' }).ok);
  assert.strictEqual(sim.sheets['질문기록'].rows[1][6], '👎');
  assert.strictEqual(sim.post({ action: 'feedback', logId: r.logId, value: 'bad' }).ok, false);
});

t('잘못된 요청 형식', () => {
  const sim = baseSim();
  const r = JSON.parse(sim.ctx.doPost({ postData: { contents: '{bad json' } }).text);
  assert.strictEqual(r.ok, false);
  assert.strictEqual(sim.post({ action: 'hack' }).ok, false);
});

console.log('\n결과: ' + pass + '개 통과, ' + fail + '개 실패');
process.exit(fail ? 1 : 0);
