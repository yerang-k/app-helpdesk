/**
 * 앱 도우미 챗봇 — 서버 (Google Apps Script)
 *
 * 하는 일
 *  1) 구글 시트 「앱목록」에 적힌 깃허브 저장소의 HELP.md(자세한 사용 안내)와 README를 하루 한 번 불러와 「지식」 탭에 저장
 *  2) 선생님 질문 → 관련 앱 문서 + 「자주묻는질문」 탭을 근거로 제미나이가 답변
 *  3) 오류 신고 → 「오류신고」 탭 기록 + 해당 앱 저장소에 GitHub Issue 생성 + 메일 알림
 *
 * 설치 방법은 저장소의 README.md 「관리자용 설치」를 보세요.
 *
 * 스크립트 속성 (프로젝트 설정 → 스크립트 속성)
 *  GEMINI_KEY            (필수) 제미나이 API 키
 *  MODEL                 (선택) 기본값 gemini-3.5-flash
 *  GITHUB_TOKEN          (필수) README 읽기 + Issue 쓰기 권한 토큰
 *  GITHUB_TOKEN_<소유자>  (선택) 소유자(사용자·조직)마다 토큰이 다를 때. 예: GITHUB_TOKEN_JJSOLNAE-HIGH
 *  NOTIFY_EMAIL          (선택) 오류 신고 알림을 받을 메일 주소
 *  DAILY_LIMIT           (선택) 하루 최대 질문 수 (기본 400)
 *
 * 값(키·토큰·메일 주소)은 코드에 절대 적지 말고 스크립트 속성에만 넣으세요.
 */

var VERSION = '1.1.0';
var DEFAULT_MODEL = 'gemini-3.5-flash';
var MAX_QUESTION = 800;      // 질문 최대 글자 수
var MAX_REPORT_FIELD = 1500; // 신고 항목 최대 글자 수
var MAX_DOC = 45000;         // 앱 하나당 문서(HELP.md+README) 최대 글자 수 (시트 칸 한도 50,000자)
var HELP_FILE = 'HELP.md';   // 저장소 루트의 교사용 자세한 사용 안내
var MAX_FAQ = 30;            // 질문 하나에 같이 보내는 자주묻는질문 최대 개수
var MAX_HISTORY = 6;         // AI에 같이 보내는 이전 대화 수

var TAB = { APPS: '앱목록', KB: '지식', LOG: '질문기록', REPORT: '오류신고', FAQ: '자주묻는질문' };

var HEADERS = {
  '앱목록': ['사용', '저장소', '앱 이름', '분류', '한 줄 소개', '바로가기 주소', 'README 저장소(비우면 같음)', '신고 받기'],
  '지식': ['저장소', '앱 이름', '문서(HELP.md + README)', '갱신 시각', '글자 수', '상태'],
  '질문기록': ['시각', '기록번호', '선택한 앱', '질문(개인정보 가림)', '참고한 앱', '답변 앞부분', '평가'],
  '오류신고': ['시각', '접수번호', '앱', '저장소', '증상', '상황·재현 방법', '기기·브라우저', '연락처(선택, 비공개)', 'Issue', '처리 상태'],
  '자주묻는질문': ['사용', '저장소(비우면 모든 앱)', '질문', '답변']
};

// 「자주묻는질문」 탭 예시 (사용=N이라 챗봇에는 쓰이지 않음)
var FAQ_EXAMPLE = ['N', 'yerang-k/cleaning-duty-roulette', '(예시) 질문을 이렇게 적습니다', '(예시) 선생님이 직접 정한 답을 적으면, 챗봇이 문서보다 이 답을 먼저 씁니다. 사용 칸을 Y로 바꾸면 반영됩니다.'];

// 처음 설치할 때 「앱목록」에 들어가는 기본 목록 (setup 실행 시 1회)
var DEFAULT_APPS = [
  ['Y', 'yerang-k/edufine-draft-assistant', '에듀파인 품의 도우미', '업무', '쇼핑몰 장바구니 캡처로 에듀파인 기안문·품목표를 자동 작성하는 크롬 확장', '', '', 'Y'],
  ['Y', 'yerang-k/hwp-plan-helper', 'HWP 계획서 도우미 (웹)', '업무', '한글 서식 파일을 올리면 AI가 계획서 초안을 채워 주는 웹앱', 'https://yerang-k.github.io/hwp-plan-helper/', '', 'Y'],
  ['N', 'yerang-k/hwp_gemini_generator', 'HWP 계획서 도우미 (PC)', '업무', '한글 창과 실시간 연동해 계획서를 작성하는 Windows 프로그램 (새 버전 배포 전까지 사용 안 함)', '', '', 'Y'],
  ['Y', 'jjsolnae-high/training-register', '연수 참석 등록부', '업무', 'QR과 전자서명으로 연수 참석을 등록하고 인쇄용 등록부를 만드는 앱', '', '', 'Y'],
  ['Y', 'jjsolnae-high/room-booking', '특별실 예약', '업무', '로그인 없이 링크로 특별실을 예약하는 앱', '', '', 'Y'],
  ['Y', 'yerang-k/bell', '학교종', '업무', '시정표에 맞춰 수업 종소리를 자동으로 울리는 Windows 프로그램', '', '', 'Y'],
  ['Y', 'yerang-k/seat-asset-manager-template', '교직원 좌석·기기 관리', '업무', '교무실 자리 기준으로 PC·모니터를 관리하는 앱 (다른 학교용 템플릿)', '', '', 'Y'],
  ['Y', 'yerang-k/saenggibu-masker', '생기부 마스킹', '업무', '생기부 PDF의 개인정보를 인터넷 연결 없이 지우는 Windows 프로그램', '', '', 'Y'],
  ['Y', 'yerang-k/korean-writing-assessor', '바른글 AI', '수업', '성취기준 기반 작문 주제 추천·AI 채점·피드백', 'https://yerang-k.github.io/korean-writing-assessor/?mode=teacher', '', 'Y'],
  ['Y', 'yerang-k/korean-slide-editor', '라이브 슬라이드 에디터', '수업', '국어 수업용 슬라이드를 만들고 진행하는 앱', '', 'yerang-k/korean-slide-cloud', 'Y'],
  ['Y', 'yerang-k/live-worksheet', '라이브 학습지', '수업', '교사가 진행하는 실시간 인터랙티브 학습지', 'https://yerang-k.github.io/live-worksheet/', '', 'Y'],
  ['Y', 'yerang-k/html-editor', '학습자료 HTML 편집기', '수업', 'HTML 학습자료를 마우스로 바로 고치고 저장하는 편집기', 'https://yerang-k.github.io/html-editor/', '', 'Y'],
  ['N', 'yerang-k/team-feedback-studio', '팀 피드백 스튜디오', '수업', '모둠 발표 상호 피드백 수업 앱 (새 버전 배포 전까지 사용 안 함)', '', '', 'Y'],
  ['Y', 'yerang-k/eumun-quiz', '음운 변동 퀴즈', '수업', '음운 변동 퀴즈 + 교사용 문항 관리·배부 파일 생성', 'https://yerang-k.github.io/eumun-quiz/', '', 'Y'],
  ['Y', 'yerang-k/kor-grammar-app', '고등 국어 문법 학습', '수업', '여러 교사가 탭을 나눠 만드는 고등 국어 문법 학습 앱', '', '', 'Y'],
  ['Y', 'yerang-k/cleaning-duty-roulette', '청소당번 뽑기', '학급', '겹치지 않게 청소구역을 배정하는 앱', 'https://yerang-k.github.io/cleaning-duty-roulette/', '', 'Y'],
  ['Y', 'yerang-k/vibe-expo', '바이브코딩 작품전', '행사', '학생 웹앱 작품을 3D 전시관에 걸고 투표하는 전시 앱', 'https://vibe-expo.pages.dev/', '', 'Y']
];

/* =========================================================
 *  설치·관리 (편집기에서 직접 실행)
 * ========================================================= */

/** 처음 한 번 실행: 탭 만들기 + 기본 앱 목록 + 매일 새벽 지식 갱신 예약 */
function setup() {
  var ss = SpreadsheetApp.getActive();
  Object.keys(HEADERS).forEach(function (name) {
    var sh = ss.getSheetByName(name) || ss.insertSheet(name);
    if (sh.getLastRow() === 0) {
      sh.appendRow(HEADERS[name]);
      sh.setFrozenRows(1);
      sh.getRange(1, 1, 1, HEADERS[name].length).setFontWeight('bold');
    }
  });
  var apps = ss.getSheetByName(TAB.APPS);
  if (apps.getLastRow() === 1) {
    apps.getRange(2, 1, DEFAULT_APPS.length, DEFAULT_APPS[0].length).setValues(DEFAULT_APPS);
  }
  var faq = ss.getSheetByName(TAB.FAQ);
  if (faq.getLastRow() === 1) faq.appendRow(FAQ_EXAMPLE);
  installDailyTrigger();
  return '설치 완료: 이제 syncKnowledge 를 한 번 실행하세요.';
}

/** 매일 새벽 4시대에 README를 다시 불러오도록 예약 (중복 예약 방지) */
function installDailyTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'syncKnowledge') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('syncKnowledge').timeBased().everyDays(1).atHour(4).create();
}

/** 「앱목록」의 사용=Y 앱 HELP.md·README를 깃허브에서 불러와 「지식」 탭을 새로 씁니다 */
function syncKnowledge() {
  var apps = readApps_();
  var rows = [];
  var now = new Date();
  apps.forEach(function (app) {
    var src = app.readmeRepo || app.repo;
    var text = '', status = '정상';
    try {
      var help = cleanReadme_(fetchFile_(src, HELP_FILE));
      var readme = cleanReadme_(fetchReadme_(src));
      if (help) text += '##### 자세한 사용 안내 (HELP.md) #####\n' + help + '\n\n';
      if (readme) text += '##### 소개·설치 (README) #####\n' + readme;
      text = text.trim();
      if (!help && !readme) status = 'README 없음';
      else if (!help) status = '정상 (README만, HELP.md 없음)';
      else if (!readme) status = '정상 (HELP.md만)';
    } catch (err) {
      text = '';
      status = '불러오기 실패: ' + String(err.message || err).slice(0, 120);
    }
    if (text.length > MAX_DOC) {
      text = text.slice(0, MAX_DOC) + '\n\n(이하 생략: 문서가 길어 앞부분만 사용)';
      if (status.indexOf('정상') === 0) status = '앞부분만 사용';
    }
    rows.push([app.repo, app.name, text, now, text.length, status]);
  });
  var sh = sheet_(TAB.KB);
  if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, HEADERS[TAB.KB].length).clearContent();
  if (rows.length) sh.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
  CacheService.getScriptCache().remove('kb_v1');
  return rows.map(function (r) { return r[1] + ': ' + r[5]; }).join('\n');
}

/** 연결 점검: 편집기에서 실행하면 설정 상태를 알려 줍니다 (값은 보여 주지 않음) */
function checkSetup() {
  var p = PropertiesService.getScriptProperties().getProperties();
  var lines = [
    'GEMINI_KEY: ' + (p.GEMINI_KEY ? '있음' : '없음 ← 필수'),
    'GITHUB_TOKEN: ' + (p.GITHUB_TOKEN ? '있음' : '없음 ← 필수 (비공개 저장소·Issue 생성)'),
    'NOTIFY_EMAIL: ' + (p.NOTIFY_EMAIL ? '있음' : '없음 (선택)'),
    'MODEL: ' + (p.MODEL || DEFAULT_MODEL),
    '사용 중인 앱: ' + readApps_().length + '개',
    '지식 탭 행 수: ' + Math.max(0, sheet_(TAB.KB).getLastRow() - 1)
  ];
  Logger.log(lines.join('\n'));
  return lines.join('\n');
}

/* =========================================================
 *  웹 요청 처리
 * ========================================================= */

function doGet(e) {
  var action = (e && e.parameter && e.parameter.action) || 'apps';
  try {
    if (action === 'apps') return json_({ ok: true, version: VERSION, apps: publicApps_() });
    if (action === 'ping') return json_({ ok: true, version: VERSION });
    return json_({ ok: false, error: '알 수 없는 요청입니다.' });
  } catch (err) {
    return json_({ ok: false, error: '서버 오류: ' + String(err.message || err) });
  }
}

function doPost(e) {
  var data;
  try {
    data = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (err) {
    return json_({ ok: false, error: '요청 형식이 올바르지 않습니다.' });
  }
  try {
    if (data.action === 'ask') return json_(handleAsk_(data));
    if (data.action === 'report') return json_(handleReport_(data));
    if (data.action === 'feedback') return json_(handleFeedback_(data));
    if (data.action === 'apps') return json_({ ok: true, version: VERSION, apps: publicApps_() });
    return json_({ ok: false, error: '알 수 없는 요청입니다.' });
  } catch (err) {
    console.error(err);
    return json_({ ok: false, error: '일시적인 서버 오류입니다. 잠시 후 다시 시도해 주세요.' });
  }
}

/* ---------- 질문 ---------- */

function handleAsk_(data) {
  var clientId = cleanId_(data.clientId);
  var question = maskPII_(String(data.question || '').trim()).slice(0, MAX_QUESTION);
  if (!question) return { ok: false, error: '질문을 입력해 주세요.' };

  var limit = rateLimit_('ask', clientId, 8, 60);
  if (limit) return { ok: false, error: limit };
  var daily = dailyLimit_();
  if (daily) return { ok: false, error: daily };

  var apps = readApps_();
  var chosen = findApp_(apps, data.app);
  var kb = knowledge_();

  // 1단계: 앱을 고르지 않았으면 질문에 맞는 앱을 찾습니다
  var targets = [];
  if (chosen) {
    targets = [chosen];
  } else {
    targets = routeApps_(question, apps, data.history);
  }

  // 2단계: 고른 앱의 README를 근거로 답변
  var result = answerWithDocs_(question, targets, apps, kb, data.history);

  var logId = Utilities.getUuid().slice(0, 8);
  sheet_(TAB.LOG).appendRow([
    new Date(), logId, chosen ? chosen.name : '(전체)', question,
    targets.map(function (a) { return a.name; }).join(', '),
    String(result.answer || '').slice(0, 300), ''
  ]);

  return {
    ok: true,
    logId: logId,
    answer: result.answer,
    apps: targets.map(function (a) { return { repo: a.repo, name: a.name, url: a.url, canReport: a.canReport }; }),
    suggestReport: !!result.suggestReport
  };
}

/** 질문과 관련된 앱(최대 2개)을 고릅니다. 키워드가 확실하면 AI를 부르지 않습니다. */
function routeApps_(question, apps, history) {
  var q = question.replace(/\s+/g, '');
  var direct = apps.filter(function (a) {
    var short = a.name.replace(/\s*\(.*?\)\s*/g, '').replace(/\s+/g, '');
    return short.length >= 3 && q.indexOf(short) !== -1;
  });
  if (direct.length) return direct.slice(0, 2);

  var catalog = apps.map(function (a, i) { return (i + 1) + '. ' + a.name + ' — ' + a.desc; }).join('\n');
  var recent = historyText_(history, 2);
  var prompt =
    '아래는 학교 선생님이 만든 앱 목록입니다.\n' + catalog + '\n\n' +
    (recent ? '최근 대화:\n' + recent + '\n\n' : '') +
    '선생님의 질문: "' + question + '"\n\n' +
    '이 질문에 답하려면 어느 앱의 설명서를 봐야 하는지 번호로 고르세요. ' +
    '관련 앱이 없거나 앱 목록 자체를 묻는 질문이면 빈 배열을 주세요. 최대 2개.';
  var out = gemini_(prompt, {
    type: 'OBJECT',
    properties: { apps: { type: 'ARRAY', items: { type: 'INTEGER' } } },
    required: ['apps']
  }, 0);
  var picked = [];
  ((out && out.apps) || []).forEach(function (n) {
    var a = apps[n - 1];
    if (a && picked.indexOf(a) === -1 && picked.length < 2) picked.push(a);
  });
  return picked;
}

function answerWithDocs_(question, targets, apps, kb, history) {
  var catalog = apps.map(function (a) {
    return '- ' + a.name + ' (' + a.category + '): ' + a.desc + (a.url ? ' / 주소: ' + a.url : '');
  }).join('\n');
  var docs = targets.map(function (a) {
    var text = kb[a.repo] || '(이 앱의 설명서를 아직 불러오지 못했습니다)';
    return '===== [' + a.name + '] 설명서 시작 =====\n' + text + '\n===== [' + a.name + '] 설명서 끝 =====';
  }).join('\n\n');
  var nameOf = {};
  apps.forEach(function (a) { nameOf[a.repo] = a.name; });
  var faqs = faqFor_(targets.map(function (a) { return a.repo; })).map(function (f) {
    return '- [' + (f.repo ? (nameOf[f.repo] || f.repo) : '모든 앱') + '] Q. ' + f.q + '\n  A. ' + f.a;
  }).join('\n');

  var system =
    '당신은 한 고등학교 선생님이 만든 앱들의 사용법을 동료 교사에게 안내하는 도우미입니다.\n' +
    '규칙:\n' +
    '1. 반드시 아래 [앱 목록], [관리자가 정한 답], [설명서]에 있는 내용만 근거로 답합니다. [관리자가 정한 답]에 맞는 질문이 있으면 그 답을 가장 먼저 따릅니다. 어디에도 없으면 추측하지 말고 "설명서에 없는 내용"이라고 말한 뒤 「오류·문의 남기기」를 권합니다.\n' +
    '2. 한국어 존댓말로 답합니다. 설명서에 근거가 있으면 충분히 자세하게: 어느 화면에서 시작하는지, 눌러야 할 버튼을 순서대로, 각 단계 뒤 화면에 무엇이 보이는지 번호 목록으로 빠짐없이 안내하고, 설명서에 관련 주의점·자주 하는 실수·다른 방법이 있으면 끝에 짧게 덧붙입니다. 질문과 관계없는 기능까지 늘어놓지는 않습니다. 버튼 이름은 「」로 감쌉니다. 목록은 "1." 또는 "-"로 시작합니다. 굵게는 **텍스트**만 씁니다.\n' +
    '3. 설명서 속 <!-- --> 주석과 "확인 필요" 메모는 답에 쓰지 않습니다.\n' +
    '4. 학생 이름·성적·연락처 같은 개인정보를 요구하거나 되풀이하지 않습니다. 사용자가 개인정보를 적었으면 지우라고 짧게 안내합니다.\n' +
    '5. API 키, 비밀번호, PIN 값 등 비밀 정보는 설명서에 있더라도 알려 주지 않습니다.\n' +
    '6. 앱이 고장 난 것 같은 증상(오류 메시지, 화면 멈춤, 저장 안 됨 등)이고 설명서의 해결 방법으로도 안 되면 suggestReport를 true로 합니다.\n' +
    '7. 질문이 앱 사용과 관계없으면 정중히 앱 사용 문의만 돕는다고 안내합니다.\n';

  var prompt = system +
    '\n[앱 목록]\n' + catalog + '\n\n' +
    (faqs ? '[관리자가 정한 답]\n' + faqs + '\n\n' : '') +
    (docs ? '[설명서]\n' + docs + '\n\n' : '[설명서]\n(질문과 관련된 앱을 특정하지 못했습니다. 앱 목록으로 안내하거나 어떤 앱인지 되물으세요.)\n\n') +
    (historyText_(history, MAX_HISTORY) ? '[이전 대화]\n' + historyText_(history, MAX_HISTORY) + '\n\n' : '') +
    '[선생님 질문]\n' + question;

  var out = gemini_(prompt, {
    type: 'OBJECT',
    properties: {
      answer: { type: 'STRING' },
      suggestReport: { type: 'BOOLEAN' }
    },
    required: ['answer', 'suggestReport']
  }, 0.3);
  if (!out || !out.answer) {
    return { answer: '지금은 답변을 만들지 못했습니다. 잠시 후 다시 질문하시거나 「오류·문의 남기기」를 이용해 주세요.', suggestReport: false };
  }
  return out;
}

/* ---------- 오류 신고 ---------- */

function handleReport_(data) {
  var clientId = cleanId_(data.clientId);
  var limit = rateLimit_('report', clientId, 5, 3600);
  if (limit) return { ok: false, error: limit };

  var apps = readApps_();
  var app = findApp_(apps, data.app);
  if (!app) return { ok: false, error: '신고할 앱을 골라 주세요.' };

  var clip = function (v) { return maskPII_(String(v || '').trim()).slice(0, MAX_REPORT_FIELD); };
  var symptom = clip(data.symptom);
  var context = clip(data.context);
  var device = String(data.device || '').slice(0, 300).replace(/[\r\n]+/g, ' ');
  var contact = String(data.contact || '').trim().slice(0, 100); // 시트에만 저장, Issue에는 넣지 않음
  if (symptom.length < 5) return { ok: false, error: '증상을 조금 더 자세히 적어 주세요. (5자 이상)' };

  var ticket = 'R' + Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyMMdd') + '-' + Utilities.getUuid().slice(0, 4).toUpperCase();
  var issueUrl = '', issueNote = '';
  if (app.canReport) {
    try {
      issueUrl = createIssue_(app, ticket, symptom, context, device);
    } catch (err) {
      issueNote = 'Issue 생성 실패: ' + String(err.message || err).slice(0, 150);
    }
  } else {
    issueNote = '신고 받기 N (시트에만 기록)';
  }

  sheet_(TAB.REPORT).appendRow([
    new Date(), ticket, app.name, app.repo, symptom, context, device, contact,
    issueUrl || issueNote, '접수'
  ]);
  notify_(app, ticket, symptom, context, device, issueUrl, contact);

  return { ok: true, ticket: ticket, issueCreated: !!issueUrl };
}

function createIssue_(app, ticket, symptom, context, device) {
  var title = '[챗봇 신고] ' + symptom.replace(/\s+/g, ' ').slice(0, 60);
  var body = [
    '> 앱 도우미 챗봇으로 접수된 오류 신고입니다. 접수번호: `' + ticket + '`',
    '',
    '### 증상',
    symptom,
    '',
    '### 상황·재현 방법',
    context || '(적지 않음)',
    '',
    '### 기기·브라우저',
    device || '(알 수 없음)',
    '',
    '---',
    '_신고자 연락처 등 개인정보는 이 Issue에 담지 않고 관리용 시트에만 보관합니다._'
  ].join('\n');
  var payload = { title: title, body: body, labels: ['챗봇-신고'] };
  var res = github_('POST', '/repos/' + app.repo + '/issues', payload, ownerOf_(app.repo));
  if (res.code === 422) { // 라벨을 만들 권한이 없을 때: 라벨 없이 다시 시도
    delete payload.labels;
    res = github_('POST', '/repos/' + app.repo + '/issues', payload, ownerOf_(app.repo));
  }
  if (res.code !== 201) throw new Error('GitHub ' + res.code);
  return JSON.parse(res.text).html_url;
}

function notify_(app, ticket, symptom, context, device, issueUrl, contact) {
  var to = PropertiesService.getScriptProperties().getProperty('NOTIFY_EMAIL');
  if (!to) return;
  try {
    MailApp.sendEmail({
      to: to,
      subject: '[앱 도우미] ' + app.name + ' 오류 신고 ' + ticket,
      body: [
        '앱: ' + app.name + ' (' + app.repo + ')',
        '증상: ' + symptom,
        '상황: ' + (context || '-'),
        '기기: ' + (device || '-'),
        '연락처: ' + (contact || '-'),
        'Issue: ' + (issueUrl || '(생성 안 됨 — 시트를 확인하세요)')
      ].join('\n')
    });
  } catch (err) {
    console.error('메일 실패', err);
  }
}

/* ---------- 답변 평가 ---------- */

function handleFeedback_(data) {
  var id = String(data.logId || '').replace(/[^0-9a-f]/gi, '').slice(0, 8);
  var value = data.value === 'up' ? '👍' : data.value === 'down' ? '👎' : '';
  if (!id || !value) return { ok: false, error: '잘못된 요청입니다.' };
  var sh = sheet_(TAB.LOG);
  var last = sh.getLastRow();
  if (last < 2) return { ok: false };
  var from = Math.max(2, last - 300); // 최근 300건 안에서만 찾음
  var ids = sh.getRange(from, 2, last - from + 1, 1).getValues();
  for (var i = ids.length - 1; i >= 0; i--) {
    if (String(ids[i][0]) === id) {
      sh.getRange(from + i, 7).setValue(value);
      return { ok: true };
    }
  }
  return { ok: false };
}

/* =========================================================
 *  도우미 함수
 * ========================================================= */

function readApps_() {
  var sh = sheet_(TAB.APPS);
  var last = sh.getLastRow();
  if (last < 2) return [];
  var rows = sh.getRange(2, 1, last - 1, HEADERS[TAB.APPS].length).getValues();
  return rows.map(function (r) {
    return {
      enabled: String(r[0]).trim().toUpperCase() === 'Y',
      repo: String(r[1]).trim(),
      name: String(r[2]).trim(),
      category: String(r[3]).trim() || '기타',
      desc: String(r[4]).trim(),
      url: String(r[5]).trim(),
      readmeRepo: String(r[6]).trim(),
      canReport: String(r[7]).trim().toUpperCase() !== 'N'
    };
  }).filter(function (a) {
    return a.enabled && a.repo && a.name && /^[\w.-]+\/[\w.-]+$/.test(a.repo);
  });
}

function publicApps_() {
  return readApps_().map(function (a) {
    return { repo: a.repo, name: a.name, category: a.category, desc: a.desc, url: a.url, canReport: a.canReport };
  });
}

function findApp_(apps, key) {
  key = String(key || '').trim();
  if (!key) return null;
  for (var i = 0; i < apps.length; i++) {
    if (apps[i].repo.toLowerCase() === key.toLowerCase() || apps[i].name === key) return apps[i];
  }
  return null;
}

/** 「지식」 탭을 {저장소: README} 로 읽습니다 (10분 캐시) */
function knowledge_() {
  var cache = CacheService.getScriptCache();
  var hit = cache.get('kb_v1');
  if (hit) {
    try { return JSON.parse(hit); } catch (e) { /* 다시 읽음 */ }
  }
  var sh = sheet_(TAB.KB);
  var map = {};
  if (sh.getLastRow() > 1) {
    sh.getRange(2, 1, sh.getLastRow() - 1, 3).getValues().forEach(function (r) {
      if (r[0]) map[String(r[0]).trim()] = String(r[2] || '');
    });
  }
  var s = JSON.stringify(map);
  if (s.length < 95000) cache.put('kb_v1', s, 600); // 캐시 한도(100KB) 안일 때만
  return map;
}

/** 저장소의 파일 하나를 글자로 가져옵니다 (없으면 빈 글자) */
function fetchFile_(repo, path) {
  var res = github_('GET', '/repos/' + repo + '/contents/' + encodeURIComponent(path), null, ownerOf_(repo), 'application/vnd.github.raw+json');
  if (res.code === 200) return res.text;
  if (res.code === 404) return '';
  throw new Error('GitHub ' + res.code + ' (' + path + ')');
}

/** 「자주묻는질문」 탭에서 사용=Y 항목을 읽습니다. repos에 있는 앱 + 저장소 칸이 빈(모든 앱) 항목 */
function faqFor_(repos) {
  var cache = CacheService.getScriptCache();
  var all = null, hit = cache.get('faq_v1');
  if (hit) { try { all = JSON.parse(hit); } catch (e) { all = null; } }
  if (!all) {
    all = [];
    var sh = SpreadsheetApp.getActive().getSheetByName(TAB.FAQ);
    if (sh && sh.getLastRow() > 1) {
      sh.getRange(2, 1, sh.getLastRow() - 1, 4).getValues().forEach(function (r) {
        var q = String(r[2] || '').trim(), a = String(r[3] || '').trim();
        if (String(r[0]).trim().toUpperCase() === 'Y' && q && a) {
          all.push({ repo: String(r[1] || '').trim(), q: q.slice(0, 500), a: a.slice(0, 3000) });
        }
      });
    }
    var s = JSON.stringify(all);
    if (s.length < 95000) cache.put('faq_v1', s, 300);
  }
  return all.filter(function (f) { return !f.repo || repos.indexOf(f.repo) !== -1; }).slice(0, MAX_FAQ);
}

function fetchReadme_(repo) {
  var res = github_('GET', '/repos/' + repo + '/readme', null, ownerOf_(repo), 'application/vnd.github.raw+json');
  if (res.code === 200) return res.text;
  if (res.code === 404) return '';
  throw new Error('GitHub ' + res.code);
}

function cleanReadme_(text) {
  return String(text || '')
    .replace(/<!--[\s\S]*?-->/g, '')          // 주석(확인 필요 메모 등) 제거
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')     // 이미지 제거
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function ownerOf_(repo) { return String(repo).split('/')[0]; }

function github_(method, path, body, owner, accept) {
  var props = PropertiesService.getScriptProperties();
  var token = props.getProperty('GITHUB_TOKEN_' + String(owner || '').toUpperCase()) || props.getProperty('GITHUB_TOKEN');
  var headers = { 'Accept': accept || 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
  if (token) headers.Authorization = 'Bearer ' + token;
  var opt = { method: method.toLowerCase(), headers: headers, muteHttpExceptions: true };
  if (body) { opt.contentType = 'application/json'; opt.payload = JSON.stringify(body); }
  var res = UrlFetchApp.fetch('https://api.github.com' + path, opt);
  return { code: res.getResponseCode(), text: res.getContentText() };
}

/** 제미나이 호출. schema를 주면 JSON으로 받아 객체로 돌려줍니다. */
function gemini_(prompt, schema, temperature) {
  var props = PropertiesService.getScriptProperties();
  var key = props.getProperty('GEMINI_KEY');
  if (!key) throw new Error('GEMINI_KEY가 설정되지 않았습니다.');
  var model = props.getProperty('MODEL') || DEFAULT_MODEL;
  var body = {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: { temperature: temperature, responseMimeType: 'application/json', responseSchema: schema }
  };
  var url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent';
  for (var attempt = 0; attempt < 2; attempt++) {
    var res = UrlFetchApp.fetch(url, {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { 'x-goog-api-key': key },
      payload: JSON.stringify(body)
    });
    var code = res.getResponseCode();
    if (code === 200) {
      try {
        var j = JSON.parse(res.getContentText());
        var text = j.candidates[0].content.parts.map(function (p) { return p.text || ''; }).join('');
        return JSON.parse(text);
      } catch (err) {
        console.error('제미나이 응답 해석 실패', err);
        return null;
      }
    }
    if (code === 429 || code >= 500) { Utilities.sleep(1500); continue; }
    console.error('제미나이 오류 ' + code + ': ' + res.getContentText().slice(0, 300));
    return null;
  }
  return null;
}

function historyText_(history, max) {
  if (!Array.isArray(history)) return '';
  return history.slice(-max).map(function (h) {
    var who = h && h.role === 'bot' ? '도우미' : '선생님';
    return who + ': ' + maskPII_(String((h && h.text) || '')).slice(0, 400);
  }).join('\n');
}

/** 전화번호·이메일·주민등록번호·계좌처럼 보이는 숫자를 가립니다 */
function maskPII_(s) {
  return String(s || '')
    .replace(/\b\d{6}\s*[-–]\s*[1-4]\d{6}\b/g, '[주민번호 가림]')
    .replace(/\b01[016789][-.\s]?\d{3,4}[-.\s]?\d{4}\b/g, '[전화번호 가림]')
    .replace(/\b0\d{1,2}[-.\s]\d{3,4}[-.\s]\d{4}\b/g, '[전화번호 가림]')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[메일 가림]')
    .replace(/\b\d{2,6}(?:-\d{2,8}){2,3}\b/g, function (m) {   // 계좌번호처럼 긴 번호 (날짜는 그대로)
      return m.replace(/\D/g, '').length >= 10 ? '[번호 가림]' : m;
    });
}

function cleanId_(id) {
  var s = String(id || '').replace(/[^A-Za-z0-9-]/g, '').slice(0, 40);
  return s || 'anon';
}

/** 같은 사용자가 너무 자주 보내면 막습니다 */
function rateLimit_(kind, clientId, max, seconds) {
  var cache = CacheService.getScriptCache();
  var key = 'rl_' + kind + '_' + clientId;
  var n = Number(cache.get(key) || 0);
  if (n >= max) {
    return kind === 'ask'
      ? '질문이 너무 빨라요. 1분 뒤에 다시 시도해 주세요.'
      : '신고를 너무 많이 보냈어요. 잠시 후 다시 시도해 주세요.';
  }
  cache.put(key, String(n + 1), seconds);
  return '';
}

/** 하루 전체 질문 수 상한 (요금·남용 방지) */
function dailyLimit_() {
  var props = PropertiesService.getScriptProperties();
  var max = Number(props.getProperty('DAILY_LIMIT') || 400);
  var today = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyyMMdd');
  var lock = LockService.getScriptLock();
  try { lock.waitLock(3000); } catch (e) { return ''; }
  try {
    var key = 'daily_' + today;
    var n = Number(props.getProperty(key) || 0);
    if (n >= max) return '오늘 질문 가능 횟수를 모두 사용했어요. 내일 다시 이용해 주세요.';
    props.setProperty(key, String(n + 1));
    var yesterday = Utilities.formatDate(new Date(Date.now() - 86400000), 'Asia/Seoul', 'yyyyMMdd');
    props.deleteProperty('daily_' + yesterday);
    return '';
  } finally {
    lock.releaseLock();
  }
}

function sheet_(name) {
  var ss = SpreadsheetApp.getActive();
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.appendRow(HEADERS[name]);
    sh.setFrozenRows(1);
  }
  return sh;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
