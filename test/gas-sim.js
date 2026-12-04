// Google Apps Script 서비스를 흉내 내어 gas/Code.gs 를 Node에서 실행합니다 (시험용).
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

function createSim(opts) {
  opts = opts || {};
  const sheets = {};
  const props = Object.assign({}, opts.props || {});
  const cache = {};
  const calls = { github: [], gemini: [], mail: [] };

  function makeSheet(name) {
    const rows = [];
    const sh = {
      name, rows,
      getName: () => name,
      getLastRow: () => rows.length,
      appendRow: (r) => { rows.push(r.slice()); },
      setFrozenRows: () => {},
      getRange: (row, col, nr, nc) => {
        nr = nr || 1; nc = nc || 1;
        return {
          setFontWeight: () => {},
          getValues: () => {
            const out = [];
            for (let i = 0; i < nr; i++) {
              const r = rows[row - 1 + i] || [];
              const line = [];
              for (let j = 0; j < nc; j++) line.push(r[col - 1 + j] === undefined ? '' : r[col - 1 + j]);
              out.push(line);
            }
            return out;
          },
          setValues: (vals) => {
            vals.forEach((v, i) => {
              const idx = row - 1 + i;
              rows[idx] = rows[idx] || [];
              v.forEach((x, j) => { rows[idx][col - 1 + j] = x; });
            });
          },
          setValue: (v) => { rows[row - 1] = rows[row - 1] || []; rows[row - 1][col - 1] = v; },
          clearContent: () => {
            for (let i = 0; i < nr; i++) { const r = rows[row - 1 + i]; if (r) for (let j = 0; j < nc; j++) r[col - 1 + j] = ''; }
          }
        };
      }
    };
    return sh;
  }
  const ss = {
    getSheetByName: (n) => sheets[n] || null,
    insertSheet: (n) => (sheets[n] = makeSheet(n))
  };

  // 가짜 외부 응답
  const readmes = opts.readmes || {};
  const geminiReply = opts.geminiReply || (() => ({ answer: '테스트 답변', suggestReport: false }));
  let issueNo = 0;

  const UrlFetchApp = {
    fetch: (url, o) => {
      o = o || {};
      if (url.startsWith('https://api.github.com')) {
        const p = url.replace('https://api.github.com', '');
        calls.github.push({ method: o.method, path: p, headers: o.headers, body: o.payload ? JSON.parse(o.payload) : null });
        let m;
        if ((m = p.match(/^\/repos\/(.+?)\/readme$/))) {
          const t = readmes[m[1]];
          return resp(t === undefined ? 404 : 200, t === undefined ? '{"message":"Not Found"}' : t);
        }
        if ((m = p.match(/^\/repos\/([^/]+\/[^/]+)\/contents\/(.+)$/))) {
          const t = (opts.files || {})[m[1] + '/' + decodeURIComponent(m[2])];
          return resp(t === undefined ? 404 : 200, t === undefined ? '{"message":"Not Found"}' : t);
        }
        if ((m = p.match(/^\/repos\/(.+?)\/issues$/)) && o.method === 'post') {
          if (opts.issueFail) return resp(403, '{"message":"forbidden"}');
          const body = JSON.parse(o.payload);
          if (opts.labelForbidden && body.labels) return resp(422, '{"message":"label"}');
          issueNo++;
          return resp(201, JSON.stringify({ html_url: 'https://github.com/' + m[1] + '/issues/' + issueNo }));
        }
        return resp(404, '{}');
      }
      if (url.startsWith('https://generativelanguage.googleapis.com')) {
        const body = JSON.parse(o.payload);
        calls.gemini.push({ url, headers: o.headers, body });
        const prompt = body.contents[0].parts[0].text;
        const out = geminiReply(prompt, body);
        if (out && out.__status) return resp(out.__status, '{}');
        return resp(200, JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] } }] }));
      }
      throw new Error('예상하지 못한 주소: ' + url);
    }
  };
  function resp(code, text) { return { getResponseCode: () => code, getContentText: () => text }; }

  let uuidN = 0;
  const ctx = {
    console: { log() {}, error() {}, warn() {} },
    Logger: { log() {} },
    JSON, Math, Date, String, Number, Array, Object, RegExp, Error, encodeURIComponent,
    SpreadsheetApp: { getActive: () => ss },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (k in props ? props[k] : null),
        setProperty: (k, v) => { props[k] = String(v); },
        deleteProperty: (k) => { delete props[k]; },
        getProperties: () => Object.assign({}, props)
      })
    },
    CacheService: {
      getScriptCache: () => ({
        get: (k) => (k in cache ? cache[k] : null),
        put: (k, v) => { cache[k] = v; },
        remove: (k) => { delete cache[k]; }
      })
    },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    UrlFetchApp,
    Utilities: {
      getUuid: () => { uuidN++; return ('abcdef12' + uuidN).padEnd(8, '0').slice(0, 2) + uuidN.toString(16).padStart(6, '0') + '-0000-4000-8000-000000000000'; },
      formatDate: (d, tz, f) => {
        const k = new Date(d.getTime() + 9 * 3600e3);
        const y = k.getUTCFullYear(), M = String(k.getUTCMonth() + 1).padStart(2, '0'), D = String(k.getUTCDate()).padStart(2, '0');
        return f === 'yyMMdd' ? String(y).slice(2) + M + D : '' + y + M + D;
      },
      sleep: () => {}
    },
    ContentService: {
      MimeType: { JSON: 'json' },
      createTextOutput: (t) => ({ text: t, setMimeType() { return this; } })
    },
    MailApp: { sendEmail: (m) => calls.mail.push(m) },
    ScriptApp: {
      getProjectTriggers: () => [],
      deleteTrigger: () => {},
      newTrigger: () => { const b = { timeBased: () => b, everyDays: () => b, atHour: () => b, create: () => (calls.trigger = true) }; return b; }
    }
  };
  vm.createContext(ctx);
  const code = fs.readFileSync(path.join(__dirname, '..', 'gas', 'Code.gs'), 'utf8');
  vm.runInContext(code, ctx, { filename: 'Code.gs' });

  return {
    ctx, sheets, props, cache, calls,
    post: (obj) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(obj) } }).text),
    get: (p) => JSON.parse(ctx.doGet({ parameter: p || {} }).text)
  };
}

module.exports = { createSim };
