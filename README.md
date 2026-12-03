# 앱 도우미 챗봇 (app-helpdesk)

> 선생님이 만든 여러 앱의 **사용법 질문에 답하고**, **오류 신고를 받아 해당 앱 저장소의 Issue로 전달**하는 챗봇입니다.

- **대상**: 앱을 쓰는 동료 교사
- **형태**: 화면은 HTML 파일 한 개(GitHub Pages), 서버는 구글 앱스 스크립트 + 구글 시트, AI는 제미나이
- **지식**: 각 앱 저장소의 README.md를 하루 한 번 자동으로 불러와 근거로 씁니다. 설명서를 고치면 다음 날 답변에 반영됩니다.

## 이런 일을 해요
- 앱을 고르거나 그냥 질문하면, 관련 앱 README만 근거로 단계별로 답합니다. 설명서에 없는 내용은 지어내지 않고 문의를 권합니다.
- 고장으로 보이는 증상이면 「오류로 신고하기」 버튼을 보여 줍니다.
- 「오류·문의 남기기」로 신고하면:
  1. 구글 시트 「오류신고」 탭에 기록
  2. 해당 앱 저장소에 `챗봇-신고` 라벨이 붙은 **GitHub Issue** 생성
  3. 관리자 메일로 알림
- 각 앱 화면에 **💬 버튼 위젯**을 붙이면, 그 앱 기준으로 답하는 챗봇이 열립니다.
- 답변마다 👍/👎 평가가 「질문기록」 탭에 쌓여 설명서를 고칠 곳을 찾기 쉽습니다.

## 구성
```
docs/index.html    채팅 화면 (단독 페이지 + 위젯 안 화면)
docs/widget.js     각 앱에 붙이는 💬 버튼
gas/Code.gs        서버 (앱스 스크립트)
gas/appsscript.json
test/              시험 코드 (서버 시뮬레이션 + 브라우저 시험)
```

## 관리자용 설치 (처음 한 번)

### 1. 구글 시트 + 앱스 스크립트
1. 새 구글 스프레드시트를 만듭니다. (이름 예: `앱 도우미 DB`)
2. 「확장 프로그램 → Apps Script」를 열고 `gas/Code.gs` 내용을 붙여 넣습니다.
3. 편집기 왼쪽 ⚙「프로젝트 설정」에서 「"appsscript.json" 매니페스트 파일을 편집기에 표시」를 켜고, `gas/appsscript.json` 내용으로 바꿉니다.
4. 함수 선택 칸에서 `setup`을 골라 「실행」합니다. (처음 한 번 권한 승인)
   → 「앱목록」「지식」「질문기록」「오류신고」 탭이 생기고, 앱 목록이 미리 채워집니다.

### 2. 키 넣기 (스크립트 속성)
「프로젝트 설정 → 스크립트 속성」에 추가합니다. **값은 코드나 시트에 적지 마세요.**

| 속성 | 필수 | 내용 |
|---|---|---|
| `GEMINI_KEY` | ✅ | 제미나이 API 키 (aistudio.google.com/apikey) |
| `GITHUB_TOKEN` | ✅ | 깃허브 토큰 (아래 3번) |
| `GITHUB_TOKEN_JJSOLNAE-HIGH` | 조직 앱이 있을 때 | 학교 조직 저장소용 토큰 |
| `NOTIFY_EMAIL` | 선택 | 오류 신고 알림 받을 메일 |
| `MODEL` | 선택 | 기본 `gemini-3.5-flash` |
| `DAILY_LIMIT` | 선택 | 하루 최대 질문 수 (기본 400) |

### 3. 깃허브 토큰 만들기 (Fine-grained token)
깃허브 → Settings → Developer settings → Personal access tokens → **Fine-grained tokens** → Generate new token
- **Resource owner**: 본인 계정 (학교 조직 저장소는 조직을 owner로 토큰을 하나 더 만들어 `GITHUB_TOKEN_JJSOLNAE-HIGH`에 넣습니다)
- **Repository access**: Only select repositories → 「앱목록」에 있는 저장소만 선택
- **Permissions**: `Contents: Read-only`, `Issues: Read and write` (Metadata는 자동)
- 만료일을 정하고, 만료 전에 새로 발급해 속성 값만 바꾸면 됩니다.

### 4. 지식 불러오기 → 배포
1. 함수 `syncKnowledge`를 실행합니다. 「지식」 탭의 「상태」가 `정상`인지 확인합니다. (`checkSetup`을 실행하면 설정 상태를 점검할 수 있습니다)
2. 「배포 → 새 배포 → 유형: 웹 앱」, 실행 사용자 **나**, 액세스 **모든 사용자** → 「배포」 → **웹 앱 URL** 복사
3. `docs/index.html` 아래쪽 `CONFIG.API_URL`에 URL을 붙여 넣고 커밋합니다.
4. `docs/widget.js`의 `ENABLED`를 `true`로 바꿉니다. (아래 「켜기 스위치」)
5. 저장소 「Settings → Pages」에서 Source를 「Deploy from a branch」, 브랜치 `main` / 폴더 `/docs`로 저장합니다.
   → 1~2분 뒤 `https://yerang-k.github.io/app-helpdesk/`에서 챗봇이 열립니다.

> 코드를 고친 뒤에는 「배포 → 배포 관리 → 연필 → 버전: 새 버전 → 배포」로 갱신합니다. 「새 배포」를 누르면 주소가 바뀝니다.

## 앱 추가·빼기
「앱목록」 탭에서 한 줄로 관리합니다. 코드는 고칠 필요가 없습니다.

| 칸 | 설명 |
|---|---|
| 사용 | `Y`면 챗봇에 나옵니다. `N`이면 숨김 |
| 저장소 | `소유자/저장소` (Issue가 생기는 곳) |
| 앱 이름 · 분류 · 한 줄 소개 | 화면과 AI가 앱을 고를 때 씁니다 |
| 바로가기 주소 | 답변 아래 「앱 열기」 버튼 |
| README 저장소 | 설명서가 다른 저장소에 있을 때만 (예: 라이브 슬라이드 에디터 → `yerang-k/korean-slide-cloud`) |
| 신고 받기 | `N`이면 신고 목록에서 빠집니다 |

바꾼 뒤 `syncKnowledge`를 실행하면 바로 반영됩니다. (안 해도 매일 새벽 4시대에 자동 갱신)

## 각 앱에 💬 위젯 붙이기
앱 HTML의 `</body>` 바로 앞에 한 줄을 넣습니다.
```html
<script src="https://yerang-k.github.io/app-helpdesk/widget.js" data-app="yerang-k/eumun-quiz" defer></script>
```

| 속성 | 설명 |
|---|---|
| `data-app` | 「앱목록」의 저장소 이름. 이 앱 기준으로 답합니다 |
| `data-show="manual"` | 처음엔 숨김. 앱이 교사 화면에 들어갈 때 `AppHelpdesk.show()`, 나갈 때 `AppHelpdesk.hide()`를 부릅니다 |
| `data-show-if-url="mode=teacher"` | 주소에 이 글자가 있을 때만 보임 (교사용 주소가 따로 있는 앱) |
| `data-position="left"` | 왼쪽 아래에 붙이기 |

- 앱에서 쓸 수 있는 함수: `AppHelpdesk.show()` `hide()` `open()` `close()` `url()`
- 휴대폰에서는 전체 화면으로 열립니다. 인쇄할 때는 버튼이 나오지 않습니다.
- **웹 화면이 없는 앱**(크롬 확장, Windows 프로그램)은 「도움말·문의」 버튼으로 `https://yerang-k.github.io/app-helpdesk/?app=저장소` 주소를 엽니다.

### 켜기 스위치
`docs/widget.js` 맨 위 `var ENABLED = false;` 인 동안에는 **어떤 앱에도 버튼이 나타나지 않습니다.** 서버(앱스 스크립트) 연결을 마친 뒤 `true`로 바꿔 커밋하면 모든 앱에 한꺼번에 나타납니다.
- 켜기 전에 미리 보려면 앱 주소 끝에 `?helpdesk=preview`를 붙여 여세요.
- 문제가 생기면 다시 `false`로 바꾸면 모든 앱에서 바로 사라집니다.

## 데이터와 개인정보
- **질문**: 전화번호·메일·주민등록번호·계좌번호처럼 보이는 숫자는 서버에서 `[가림]`으로 바꾼 뒤 제미나이로 보내고 「질문기록」에 저장합니다. 학생 이름은 자동으로 가릴 수 없어 화면에서 쓰지 말라고 안내합니다.
- **오류 신고**: 증상·상황·기기 정보는 GitHub Issue에 올라갑니다. **공개 저장소의 Issue는 누구나 볼 수 있습니다.** 신고자가 남긴 연락처는 Issue에 넣지 않고 시트에만 저장합니다.
- **AI 전송 범위**: 질문, 최근 대화 6개, 앱 목록, 관련 앱 README(최대 2개)만 보냅니다.
- **키 보관**: 제미나이 키·깃허브 토큰은 앱스 스크립트 「스크립트 속성」에만 있고, 화면(HTML)에는 없습니다.
- **남용 방지**: 같은 기기 1분 8회, 신고 1시간 5회, 전체 하루 400회(설정 가능)로 제한합니다.

## 문제가 생겼을 때
| 증상 | 확인할 것 |
|---|---|
| 화면에 "관리자 설정이 필요합니다" | `docs/index.html`의 `CONFIG.API_URL`이 비어 있음 |
| "앱 목록을 불러오지 못했습니다" | 웹앱 배포의 액세스가 「모든 사용자」인지, URL이 `/exec`로 끝나는지 |
| 답변이 늘 "답변을 만들지 못했습니다" | `GEMINI_KEY`, `MODEL` 이름 확인 → `checkSetup` 실행, 실행 로그 확인 |
| 특정 앱만 엉뚱하게 답함 | 「지식」 탭 그 앱의 「상태」 확인 (`불러오기 실패: GitHub 404`면 토큰에 저장소가 빠짐) |
| 신고는 되는데 Issue가 안 생김 | 「오류신고」 탭 Issue 칸의 실패 이유 확인 (`GitHub 403`이면 토큰의 Issues 권한) |
| 메일 알림이 안 옴 | `NOTIFY_EMAIL` 속성, 앱스 스크립트 메일 권한 승인 여부 |

## 시험
```bash
node test/server.test.js   # 서버 시뮬레이션 (구글 서비스 흉내)
node test/ui.test.js       # 브라우저 시험 (Playwright 필요)
```
