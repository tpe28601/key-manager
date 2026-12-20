/* Key Manager 1.4.0 前端（ui-kit 4.0.1）
 * 同一份頁面跑在兩種環境：
 *  - 桌面版：pywebview 注入 window.pywebview.api（pywebviewready 事件）
 *  - 網頁版（Dev-Toolbox）：web-adapter.js 用 fetch 模擬同一組 API，並設 window.KM_WEB_MODE
 * 沒有後端時只顯示「連線中」，不再拿範例資料頂替（1.3.x 會在 2.5 秒後顯示假金鑰）。 */
(function () {
  'use strict';

  /* ---------- 小工具 ---------- */
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function ic(n, s) { return '<i data-tb-icon="' + n + '"' + (s ? ' data-size="' + s + '"' : '') + '></i>'; }
  function paint(el) { if (window.TbIcons) window.TbIcons.render(el || document); }
  function shortFp(fp) { return String(fp || '').replace(/(.{4})/g, '$1 ').trim(); }
  function tail(fp, n) { return '…' + String(fp || '').slice(-(n || 8)); }
  function norm(p) { return String(p || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase(); }
  function toast(msg, kind) { if (window.tbToast) window.tbToast(msg, { kind: kind || 'ok' }); }
  function fmtDate(v) {
    if (!v) return '不過期';
    var d = new Date(v);
    if (isNaN(d.getTime())) return String(v);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  var WEB = function () { return !!window.KM_WEB_MODE; };
  var EMBEDDED = document.documentElement.dataset.embedded === '1' || new URLSearchParams(location.search).get('embedded') === '1';

  /* ---------- API ---------- */
  var bridge = null;
  async function api(method) {
    var args = Array.prototype.slice.call(arguments, 1);
    if (!bridge || typeof bridge[method] !== 'function' && !WEB()) throw new Error('後端沒有提供 ' + method);
    try {
      var r = await bridge[method].apply(bridge, args);
      return r == null ? { ok: true } : r;
    } catch (e) {
      return { ok: false, error: (e && e.message) || String(e) };
    }
  }
  function errText(r, fallback) { return (r && (typeof r.error === 'string' ? r.error : r.error && r.error.message)) || fallback || '操作失敗'; }
  function report(r, okMsg) {
    if (r && r.ok) { if (okMsg !== false && (okMsg || r.message)) toast(okMsg || r.message); return true; }
    toast(errText(r), 'danger');
    return false;
  }

  /* ---------- 狀態 ---------- */
  var S = {
    page: 'v-home', ssh: [], sshSel: '', gpg: [], gpgSel: '', usage: { ssh: {}, gpg: {}, notes: [] },
    git: null, profiles: [], globalPath: '', env: null, agent: null,
    backups: [], deletedSsh: [], bakSel: '', bakFilter: 'all', loaded: {}
  };
  var loading = {};

  function sshUsage(name) { return S.usage.ssh[name] || []; }
  function gpgUsage(fp) { return S.usage.gpg[fp] || []; }

  /* ---------- 共用讀取 ---------- */
  async function loadUsage() {
    var r = await api('get_key_usage');
    S.usage = r.ok ? { ssh: r.ssh || {}, gpg: r.gpg || {}, notes: r.notes || [] } : { ssh: {}, gpg: {}, notes: [] };
  }
  async function loadSshData() {
    var r = await api('list_ssh_keys');
    S.ssh = r.keys || [];
    S.sshError = r.ok ? '' : errText(r, 'SSH 讀取失敗');
    S.agentStatus = r.agent_status || '';
    S.agentAvailable = !!r.agent_available;
  }
  async function loadGpgData() {
    var r = await api('list_gpg_keys');
    S.gpg = r.keys || [];
    S.gpgError = r.ok ? '' : errText(r, 'GPG 讀取失敗');
  }
  async function loadGitData() {
    var res = await Promise.all([api('read_git_config'), api('list_git_profiles')]);
    S.git = res[0].ok ? res[0].config : null;
    S.gitError = res[0].ok ? '' : errText(res[0], 'Git 設定讀取失敗');
    S.profiles = res[1].profiles || [];
    S.globalPath = res[1].global_path || '';
    S.profilesError = res[1].ok ? '' : errText(res[1], '資料夾設定讀取失敗');
  }

  /* ================= 總覽 ================= */
  function gpgStateTag(k) {
    if (k.state === 'revoked') return '<span class="km-tag km-tag--danger">已撤銷</span>';
    if (k.state === 'expired') return '<span class="km-tag km-tag--danger">已過期</span>';
    if (k.state === 'soon') return '<span class="km-tag km-tag--warn">' + Math.max(0, k.days_left) + ' 天後到期</span>';
    return '';
  }
  function attentionItems() {
    var items = [];
    if (S.env && !S.env.git_found) items.push({ sev: 'danger', icon: 'circle-x', t: '找不到 Git for Windows', s: '找過 C:\\Program Files\\Git、PATH 上的 git 和 %LOCALAPPDATA%\\Programs\\Git。Git 設定、GPG 和 SSH Agent 都需要它。' });
    S.gpg.forEach(function (k) {
      var uses = gpgUsage(k.fingerprint).length;
      var who = esc(k.user_id || k.email || k.name);
      if (k.state === 'expired' || k.state === 'revoked') {
        items.push({ sev: uses ? 'danger' : 'warn', icon: 'circle-x', t: 'GPG 金鑰' + (k.state === 'expired' ? '已過期' : '已撤銷') + '：' + who,
          s: uses ? '還有 ' + uses + ' 處設定用它簽章，commit 會簽章失敗，請改選其他金鑰' : fmtDate(k.expires_at) + (k.state === 'expired' ? ' 到期' : '') + '，目前沒有地方使用，可以刪除', go: 'v-gpg', gpg: k.fingerprint });
      } else if (k.state === 'soon') {
        items.push({ sev: 'warn', icon: 'triangle-alert', t: 'GPG 金鑰 ' + Math.max(0, k.days_left) + ' 天後到期：' + who,
          s: uses ? uses + ' 處設定用它簽章，到期前記得延長或換金鑰' : fmtDate(k.expires_at) + ' 到期', go: 'v-gpg', gpg: k.fingerprint });
      }
    });
    S.profiles.forEach(function (p) {
      (p.warnings || []).forEach(function (w) {
        if (/^external：/.test(w)) return;
        items.push({ sev: 'warn', icon: 'triangle-alert', t: '資料夾設定「' + esc(p.name) + '」', s: esc(w), go: 'v-git' });
      });
    });
    if (S.git && !!S.git.commit_gpgsign !== !!S.git.tag_gpgsign) items.push({ sev: 'info', icon: 'info', t: 'Commit 和 Tag 的自動簽章不一致', s: '只有其中一項開啟。到「Git 設定」按一次套用就會同步。', go: 'v-git' });
    (S.usage.notes || []).forEach(function (n) { items.push({ sev: 'info', icon: 'info', t: '使用位置可能不完整', s: esc(n) }); });
    return items;
  }
  function renderHome() {
    var loaded = S.agent ? S.agent.identities.length : null;
    var bad = S.gpg.filter(function (k) { return k.state === 'expired' || k.state === 'revoked'; }).length;
    var soon = S.gpg.filter(function (k) { return k.state === 'soon'; }).length;
    var g = S.git || {};
    var signOn = g.commit_gpgsign && g.tag_gpgsign;
    var gpgLine = bad || soon ? [bad ? bad + ' 把已過期或撤銷' : '', soon ? soon + ' 把 30 天內到期' : ''].filter(Boolean).join(' · ') : (S.gpgError ? esc(S.gpgError) : '都在有效期限內');
    $('#homeMetrics').innerHTML =
      '<button type="button" class="tb-metric" data-go="v-ssh"><span class="tb-metric__label">SSH 金鑰</span><span class="tb-metric__value">' + S.ssh.length + ' 把</span><span class="km-metric__line"><span class="tb-dot' + (S.agentAvailable ? ' tb-dot--ok' : '') + '"></span>' + esc(S.agentStatus ? 'Agent：' + S.agentStatus : 'Agent') + '</span></button>' +
      '<button type="button" class="tb-metric' + (bad ? ' tb-metric--danger' : soon ? ' tb-metric--warn' : '') + '" data-go="v-gpg"><span class="tb-metric__label">GPG 金鑰</span><span class="tb-metric__value">' + S.gpg.length + ' 把</span><span class="km-metric__line">' + gpgLine + '</span></button>' +
      '<button type="button" class="tb-metric" data-go="v-git"><span class="tb-metric__label">全域作者</span><span class="tb-metric__value km-ellipsis">' + esc(g.name || '尚未設定') + '</span><span class="km-metric__line">' + esc(g.email || '尚未設定 Email') + '</span></button>' +
      '<button type="button" class="tb-metric' + (signOn ? ' tb-metric--ok' : '') + '" data-go="v-git"><span class="tb-metric__label">全域簽章</span><span class="tb-metric__value">' + (signOn ? '已啟用' : g.commit_gpgsign || g.tag_gpgsign ? '部分啟用' : '未啟用') + '</span><span class="km-metric__line">' + (g.signing_key ? 'Commit＋Tag · ' + tail(g.signing_key) : '沒有指定簽章金鑰') + '</span></button>';
    var items = attentionItems();
    var n = items.filter(function (x) { return x.sev !== 'info'; }).length;
    $('#attnN').textContent = String(items.length);
    $('#attnN').className = 'tb-badge' + (n ? ' tb-badge--warn' : ' tb-badge--ok');
    var tabn = $('#tabnHome'); tabn.hidden = !n; tabn.textContent = String(n);
    $('#attnList').innerHTML = items.length ? items.map(function (a) {
      return '<div class="tb-list__item"' + (a.go ? ' role="button" tabindex="0" data-go="' + a.go + '"' : '') + (a.gpg ? ' data-gpg-go="' + a.gpg + '"' : '') + '><span class="km-sev km-sev--' + a.sev + '">' + ic(a.icon, 16) + '</span>' +
        '<div class="tb-list__main"><div class="tb-list__title">' + a.t + '</div><div class="tb-list__sub">' + a.s + '</div></div>' + (a.go ? ic('chevron-right', 16) : '') + '</div>';
    }).join('') : '<div class="tb-empty km-empty">' + ic('circle-check', 18) + ' 目前沒有需要處理的事</div>';
    var e = S.env || {};
    $('#envKv').innerHTML =
      '<dt>Git</dt><dd>' + (e.git_found ? '<code>' + esc(e.git_root) + '</code>' + (e.git_version ? '<span class="km-tag km-tag--ok">' + esc(e.git_version) + '</span>' : '') : '<span class="km-tag km-tag--danger">找不到</span>') + '</dd>' +
      '<dt>GPG</dt><dd><code>Git Bash gpg</code></dd>' +
      '<dt>SSH 資料夾</dt><dd><code>' + esc(e.ssh_dir || '') + '</code></dd>' +
      '<dt>全域設定檔</dt><dd><code>' + esc(e.global_config || S.globalPath) + '</code></dd>' +
      '<dt>資料夾設定</dt><dd>' + S.profiles.length + ' 份 · ' + S.profiles.reduce(function (n, p) { return n + (p.folders || []).length; }, 0) + ' 個資料夾</dd>' +
      '<dt>備份資料夾</dt><dd><code>' + esc(e.backups_dir || '') + '</code></dd>';
    paint($('#v-home'));
  }
  async function loadHome() {
    var envP = api('environment').then(function (r) { S.env = r.ok ? r : null; });
    var agentP = api('list_ssh_agent').then(function (r) { S.agent = r.ok ? r : null; });
    await Promise.all([envP, agentP, loadSshData(), loadGpgData(), loadGitData(), loadUsage()]);
    renderHome();
  }

  /* ================= SSH ================= */
  function usageHtml(list) {
    if (!list.length) return '<div class="km-empty-use">沒有任何設定使用這把金鑰</div>';
    return '<div class="km-usage">' + list.map(function (u) {
      var icn = u.scope === 'global' ? 'git-branch' : u.scope === 'ssh-host' ? 'server' : 'folder';
      return '<div class="km-use">' + ic(icn, 15) + '<span class="km-ellipsis">' + esc(u.label) + '</span>' +
        (u.profile ? '<span class="km-tag">' + esc(u.profile) + '</span><a class="km-use__go" href="#" data-go="v-git">前往設定</a>' : '') + '</div>';
    }).join('') + '</div>';
  }
  function algoLabel(a) { return String(a || '').replace(/^ssh-/, '').replace(/^ecdsa-sha2-/, 'ECDSA ').toUpperCase(); }
  function renderSsh() {
    $('#sshDir').textContent = S.sshDir || '—';
    var agentOn = S.agentAvailable;
    $('#agentDot').className = 'tb-dot' + (agentOn ? ' tb-dot--ok' : '');
    $('#agentText').textContent = 'SSH Agent：' + (S.agentStatus || '未知');
    var q = ($('#sshSearch').value || '').trim().toLowerCase();
    var list = S.ssh.filter(function (k) { return !q || (k.name + ' ' + k.comment + ' ' + k.fingerprint).toLowerCase().indexOf(q) >= 0; });
    if (!S.ssh.some(function (k) { return k.name === S.sshSel; })) S.sshSel = S.ssh.length ? S.ssh[0].name : '';
    $('#sshList').innerHTML = (list.length ? list.map(function (k) {
      var uses = sshUsage(k.name).length;
      var tags = (k.agent_loaded ? '<span class="km-tag km-tag--ok" title="已載入 SSH Agent">Agent</span>' : '') +
        (!k.has_private_key ? '<span class="km-tag km-tag--warn">只有公開金鑰</span>' : '') +
        (uses ? '<span class="km-tag" title="使用位置">' + uses + ' 處</span>' : '');
      var sel = S.sshSel === k.name;
      return '<button type="button" class="km-key' + (sel ? ' is-sel' : '') + '" role="option" aria-selected="' + sel + '" data-ssh="' + esc(k.name) + '"><span class="km-key__ic">' + ic('key', 16) + '</span>' +
        '<span class="km-ellipsis"><div class="km-key__name">' + esc(k.name) + '</div><div class="km-key__sub">' + esc(algoLabel(k.algorithm)) + (k.comment ? ' · ' + esc(k.comment) : '') + '</div></span>' +
        '<span class="km-key__tags">' + tags + '</span></button>';
    }).join('') : '<div class="tb-empty km-empty">' + (S.sshError ? esc(S.sshError) : q ? '沒有符合的金鑰' : '這個資料夾沒有 SSH 公開金鑰（.pub）') + '</div>') +
      (S.ssh.length ? '<div class="km-listfoot">' + S.ssh.length + ' 把 · 只列出有 .pub 的金鑰</div>' : '');
    var k = S.ssh.filter(function (x) { return x.name === S.sshSel; })[0];
    if (!k) {
      $('#sshDetail').innerHTML = '<div class="tb-empty km-empty">' + ic('key', 22) + '<div>還沒有 SSH 金鑰。按「建立 SSH 金鑰」建立一把，再把公開金鑰貼到 GitHub 等服務。</div></div>';
      paint($('#v-ssh')); return;
    }
    $('#sshDetail').innerHTML =
      '<div class="km-dhead"><span class="km-dhead__ic">' + ic('key', 22) + '</span><div class="km-dhead__main"><h2 class="km-dhead__title">' + esc(k.name) + '</h2>' +
      '<div class="km-dhead__tags"><span class="km-tag km-tag--accent">' + esc(k.algorithm) + '</span>' + (k.agent_loaded ? '<span class="km-tag km-tag--ok">' + ic('check', 12) + '已載入 Agent</span>' : '<span class="km-tag">未載入 Agent</span>') +
      (k.has_private_key ? '<span class="km-tag">有私鑰</span>' : '<span class="km-tag km-tag--warn">只有公開金鑰</span>') + '</div></div></div>' +
      '<div class="km-actions"><button type="button" class="tb-btn tb-btn--primary tb-btn--sm" data-act="ssh-copy">' + ic('copy') + '複製公開金鑰</button><button type="button" class="tb-btn tb-btn--sm" data-act="ssh-export">' + ic('download') + '匯出 .pub</button>' +
      (k.agent_loaded ? '<button type="button" class="tb-btn tb-btn--sm" data-act="ssh-unagent">' + ic('x') + '從 Agent 移除</button>' : '<button type="button" class="tb-btn tb-btn--sm" data-act="ssh-agent"' + (k.has_private_key ? '' : ' disabled title="沒有私鑰，不能加入 Agent"') + '>' + ic('plus') + '加入 Agent</button>') +
      '<span class="tb-spacer"></span><button type="button" class="tb-btn tb-btn--ghost tb-btn--danger tb-btn--sm" data-act="ssh-del">' + ic('trash-2') + '刪除</button></div>' +
      '<div><div class="km-sub">公開金鑰</div><pre class="km-pub" id="sshPub">讀取中…</pre></div>' +
      '<dl class="tb-kv"><dt>指紋</dt><dd><code>' + esc(k.fingerprint) + '</code><button type="button" class="tb-kv__copy" title="複製指紋" data-tb-copy="' + esc(k.fingerprint) + '">' + ic('copy', 14) + '</button></dd>' +
      '<dt>Comment</dt><dd>' + esc(k.comment || '—') + '</dd>' +
      '<dt>私鑰</dt><dd><code>' + esc(k.has_private_key ? k.private_path : '（沒有）') + '</code></dd>' +
      '<dt>公開金鑰</dt><dd><code>' + esc(k.public_path) + '</code></dd></dl>' +
      '<div><div class="km-sub">使用位置</div>' + usageHtml(sshUsage(k.name)) + '</div>';
    paint($('#v-ssh'));
    var want = k.name;
    api('get_ssh_public_key_text', k.name).then(function (r) {
      var pre = $('#sshPub');
      if (pre && S.sshSel === want) pre.textContent = r.ok ? String(r.text || '').trim() : errText(r);
    });
  }
  async function loadSsh() {
    var dirP = api('get_ssh_directory').then(function (r) { S.sshDir = r.ssh_dir || ''; });
    await Promise.all([dirP, loadSshData(), loadUsage()]);
    renderSsh();
  }
  function curSsh() { return S.ssh.filter(function (x) { return x.name === S.sshSel; })[0]; }

  async function copyText(method, arg, serverMethod, label) {
    var r = await api(method, arg);
    if (r.ok && navigator.clipboard && window.isSecureContext) {
      try { await navigator.clipboard.writeText(String(r.text || '').trim()); toast('已複製' + label); return; } catch (e) { /* 改用後端 */ }
    }
    report(await api(serverMethod, arg), '已複製' + label);
  }
  function download(filename, text) {
    var url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    var a = document.createElement('a'); a.href = url; a.download = filename; document.body.append(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }
  async function exportKey(webMethod, desktopMethod, arg) {
    if (WEB()) {
      var r = await api(webMethod, arg);
      if (!report(r, false)) return;
      download(r.filename, r.text);
      toast('已下載 ' + r.filename + '（瀏覽器的下載資料夾）');
      return;
    }
    var d = await api(desktopMethod, arg);
    if (d.ok && d.cancelled) return;
    report(d, d.ok ? '已匯出到 ' + d.path : '');
  }
  async function deleteSsh() {
    var k = curSsh(); if (!k) return;
    var uses = sshUsage(k.name);
    var msg = '私鑰和 .pub 會移到 SSH 資料夾裡的 .km-deleted，可以在「備份與還原」還原。';
    if (uses.length) msg += '\n\n目前有 ' + uses.length + ' 處使用它：' + uses.map(function (u) { return u.label; }).join('、') + '。刪除後這些設定會連不上。';
    if (k.agent_loaded) msg += '\n\n它也在 SSH Agent 裡，會一起移除。';
    var ok = await window.tbConfirm({ title: '刪除 SSH 金鑰「' + k.name + '」？', message: msg, accept: '移到已刪除', danger: true });
    if (!ok) return;
    var r = await api('delete_ssh_key', k.name);
    if (report(r)) { S.sshSel = ''; await loadSsh(); }
  }

  /* SSH 資料夾 */
  async function pickFolder(start, title) {
    if (!WEB()) {
      var r = await api('select_folder', start || '');
      return r.ok && !r.cancelled ? r.path : null;
    }
    if (!window.TbDirPicker) return null;
    var fetchDir = function (path, opts) {
      if (opts && opts.scan) return bridge.browse_directories(path || '', true, opts.depth || 2, opts.limit || 50);
      return bridge.browse_directories(path || '');
    };
    /* 已經有 modal 時，挑選器要包在另一個 top-layer dialog 裡才不會被遮住 */
    var host = document.querySelector('dialog[open]') ? document.createElement('dialog') : null;
    var opener = document.activeElement, picked = null;
    try {
      var req = window.TbDirPicker.open({ title: title || '選擇資料夾', start: start || '', dirsOnly: true, fetchDir: fetchDir });
      var root = document.querySelector('.tb-dp');
      if (root && host) {
        host.className = 'km-picker-dialog';
        host.addEventListener('cancel', function (e) { e.preventDefault(); });
        document.body.append(host); host.append(root); host.showModal();
      }
      picked = await req;
    } catch (e) { toast((e && e.message) || String(e), 'danger'); }
    finally {
      if (host) { await new Promise(function (r) { setTimeout(r, 0); }); if (host.open) host.close(); host.remove(); }
      if (opener && opener.focus) opener.focus({ preventScroll: true });
    }
    return picked || null;
  }
  async function changeSshDir() {
    if (!WEB()) {
      var r = await api('select_ssh_directory');
      if (r.ok && r.cancelled) return;
      if (report(r, 'SSH 資料夾已改成 ' + r.ssh_dir)) await loadSsh();
      return;
    }
    var p = await pickFolder(S.sshDir, '選擇 SSH 資料夾');
    if (!p) return;
    var res = await api('set_ssh_directory', p);
    if (report(res, 'SSH 資料夾已改成 ' + res.ssh_dir)) await loadSsh();
  }

  /* SSH Agent */
  async function loadAgent() {
    var r = await api('list_ssh_agent');
    S.agent = r.ok ? r : { available: false, managed: !!r.managed, identities: [], status: errText(r) };
    var a = S.agent;
    var badge = $('#agentBadge');
    badge.textContent = a.available ? '執行中' + (a.managed ? ' · Key Manager 啟動' : '') : (a.status || '未啟動');
    badge.className = 'tb-badge' + (a.available ? ' tb-badge--ok' : '');
    $('#agentStart').hidden = !!a.available;
    $('#agentStop').hidden = !(a.available && a.managed);
    $('#agentClear').disabled = !(a.available && a.identities.length);
    $('#agentEmpty').hidden = !a.available || a.identities.length > 0;
    $('#agentEmpty').textContent = a.available ? 'Agent 目前沒有載入任何金鑰' : '';
    $('#agentList').innerHTML = (a.identities || []).map(function (x) {
      return '<div class="tb-list__item km-agentrow"><span class="km-key__ic">' + ic('key', 16) + '</span><div class="tb-list__main"><div class="tb-list__title">' + esc(x.local_name || x.comment || '(沒有名稱)') +
        (x.local_name ? '' : ' <span class="km-tag">不在 SSH 資料夾</span>') + '</div><div class="tb-list__sub">' + esc(x.algorithm) + ' · ' + esc(x.fingerprint) + '</div></div>' +
        '<button type="button" class="tb-btn tb-btn--sm" data-agent-rm="' + esc(x.fingerprint) + '" data-label="' + esc(x.local_name || x.comment || x.fingerprint) + '">' + ic('x') + '移除</button></div>';
    }).join('');
    if (!a.available) $('#agentList').innerHTML = '<div class="tb-empty km-empty">Agent 沒有在執行。按「啟動 Agent」由 Key Manager 啟動一個（之後只能由 Key Manager 停止）。</div>';
    paint($('#agent-dialog'));
  }
  async function agentAction(fn) {
    var box = $('#agent-dialog'); box.classList.add('km-busy');
    try { await fn(); } finally { box.classList.remove('km-busy'); }
    await loadAgent();
    if (S.page === 'v-ssh') await loadSsh();
  }

  /* 建立 SSH */
  var sshAlgo = 'ed25519', fileCheckTimer = null;
  async function openSshCreate() {
    sshAlgo = 'ed25519';
    $$('#sshAlgo .tb-seg__btn').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.v === sshAlgo)); });
    ['#sshComment', '#sshPass', '#sshPass2'].forEach(function (s) { $(s).value = ''; });
    $('#sshPassErr').hidden = true; $('#sshFileErr').hidden = true; $('#sshLiteNote').hidden = true;
    if (S.git && S.git.email) $('#sshComment').value = S.git.email;
    await suggestFile();
    window.tbDialog($('#ssh-dialog')).open();
    $('#sshFile').focus(); $('#sshFile').select();
  }
  async function suggestFile() {
    var r = await api('suggest_ssh_filename', sshAlgo);
    $('#sshFile').value = r.filename || (sshAlgo === 'ed25519' ? 'id_ed25519' : 'id_rsa');
    S.sshDir = r.ssh_dir || S.sshDir;
    updateFileHint();
  }
  function updateFileHint() {
    var name = $('#sshFile').value.trim();
    var sep = S.sshDir && S.sshDir.indexOf('/') >= 0 && S.sshDir.indexOf('\\') < 0 ? '/' : '\\';
    $('#sshFileHint').innerHTML = name ? '會建立 <code>' + esc(S.sshDir + sep + name) + '</code> 和 <code>.pub</code>' : '';
    clearTimeout(fileCheckTimer);
    fileCheckTimer = setTimeout(async function () {
      var err = $('#sshFileErr');
      if (name && !/^[A-Za-z0-9._-]+$/.test(name)) { err.textContent = '檔名只能用英數字、點、底線、減號'; err.hidden = false; return; }
      var r = await api('ssh_filename_taken', name);
      err.textContent = '這個檔名已經有金鑰了，請換一個';
      err.hidden = !(r.ok && r.taken);
    }, 250);
  }
  function passCheck() {
    var a = $('#sshPass').value, b = $('#sshPass2').value;
    $('#sshPassErr').hidden = !b || a === b;
    $('#sshLiteNote').hidden = !(a && S.env && S.env.has_cryptography === false);
  }
  async function submitSsh() {
    var name = $('#sshFile').value.trim();
    if (!name) { $('#sshFile').focus(); return; }
    if (!$('#sshFileErr').hidden) { $('#sshFile').focus(); return; }
    if ($('#sshPass').value !== $('#sshPass2').value) { $('#sshPassErr').hidden = false; $('#sshPass2').focus(); return; }
    var btn = $('#ssh-submit'); btn.disabled = true; btn.textContent = '建立中…';
    var r = await api('create_ssh_key', { filename: name, comment: $('#sshComment').value, algorithm: sshAlgo, passphrase: $('#sshPass').value });
    btn.disabled = false; btn.textContent = '建立';
    if (!r.ok) { dlgError($('#ssh-dialog'), errText(r, '建立失敗')); return; }
    $('#sshPass').value = $('#sshPass2').value = '';
    window.tbDialog($('#ssh-dialog')).close();
    toast('已建立 SSH 金鑰 ' + name);
    S.sshSel = name;
    go('v-ssh'); await loadSsh();
  }

  /* ================= GPG ================= */
  function renderGpg() {
    var q = ($('#gpgSearch').value || '').trim().toLowerCase();
    var list = S.gpg.filter(function (k) { return !q || (k.user_id + ' ' + k.email + ' ' + k.fingerprint).toLowerCase().indexOf(q) >= 0; });
    if (!S.gpg.some(function (k) { return k.fingerprint === S.gpgSel; })) S.gpgSel = S.gpg.length ? S.gpg[0].fingerprint : '';
    $('#gpgList').innerHTML = (list.length ? list.map(function (k) {
      var uses = gpgUsage(k.fingerprint).length, sel = S.gpgSel === k.fingerprint;
      return '<button type="button" class="km-key' + (sel ? ' is-sel' : '') + '" role="option" aria-selected="' + sel + '" data-gpg="' + k.fingerprint + '"><span class="km-key__ic">' + ic('shield', 16) + '</span>' +
        '<span class="km-ellipsis"><div class="km-key__name">' + esc(k.name || k.user_id) + '</div><div class="km-key__sub">' + esc(k.email) + ' · ' + tail(k.fingerprint) + '</div></span>' +
        '<span class="km-key__tags">' + gpgStateTag(k) + (uses ? '<span class="km-tag">' + uses + ' 處</span>' : '') + '</span></button>';
    }).join('') : '<div class="tb-empty km-empty">' + (S.gpgError ? esc(S.gpgError) : q ? '沒有符合的金鑰' : '找不到有私鑰的 GPG 金鑰') + '</div>') +
      (S.gpg.length ? '<div class="km-listfoot">' + S.gpg.length + ' 把有私鑰的 GPG 金鑰</div>' : '');
    var k = S.gpg.filter(function (x) { return x.fingerprint === S.gpgSel; })[0];
    if (!k) {
      $('#gpgDetail').innerHTML = '<div class="tb-empty km-empty">' + ic('shield', 22) + '<div>還沒有 GPG 金鑰。建立一把後，可以設成 Git 的簽章金鑰，讓 commit 顯示已驗證。</div></div>';
      paint($('#v-gpg')); return;
    }
    var isGlobal = S.git && S.git.signing_key && S.git.signing_key.toUpperCase() === k.fingerprint.toUpperCase();
    var dead = k.state === 'expired' || k.state === 'revoked';
    var warn = k.state === 'soon' ? '<div class="tb-callout tb-callout--warn">' + ic('triangle-alert') + '<div>' + Math.max(0, k.days_left) + ' 天後（' + fmtDate(k.expires_at) + '）到期。到期前可以在 Git Bash 執行 <code>gpg --quick-set-expire ' + k.fingerprint + ' 2y</code> 延長，指紋不變；GitHub 等服務上要重新上傳公開金鑰。</div></div>'
      : dead ? '<div class="tb-callout tb-callout--danger">' + ic('circle-x') + '<div>這把金鑰' + (k.state === 'expired' ? '已過期' : '已撤銷') + '，不能再用來簽章。' + (gpgUsage(k.fingerprint).length ? '下面的設定還在用它，請改選其他金鑰。' : '目前沒有地方使用它。') + '</div></div>' : '';
    $('#gpgDetail').innerHTML =
      '<div class="km-dhead"><span class="km-dhead__ic">' + ic('shield', 22) + '</span><div class="km-dhead__main"><h2 class="km-dhead__title">' + esc(k.user_id || k.name) + '</h2>' +
      '<div class="km-dhead__tags"><span class="km-tag km-tag--accent">' + esc(k.algorithm) + '</span>' + gpgStateTag(k) + (isGlobal ? '<span class="km-tag km-tag--ok">全域簽章金鑰</span>' : '') + '</div></div></div>' + warn +
      '<div class="km-actions"><button type="button" class="tb-btn tb-btn--primary tb-btn--sm" data-act="gpg-copy">' + ic('copy') + '複製公開金鑰</button><button type="button" class="tb-btn tb-btn--sm" data-act="gpg-export">' + ic('download') + '匯出 .asc</button>' +
      (isGlobal ? '' : '<button type="button" class="tb-btn tb-btn--sm" data-act="gpg-global"' + (dead ? ' disabled' : '') + '>' + ic('signature') + '設為全域簽章金鑰</button>') +
      '<span class="tb-spacer"></span><button type="button" class="tb-btn tb-btn--ghost tb-btn--danger tb-btn--sm" data-act="gpg-del">' + ic('trash-2') + '刪除</button></div>' +
      '<dl class="tb-kv"><dt>指紋</dt><dd><code>' + shortFp(k.fingerprint) + '</code><button type="button" class="tb-kv__copy" title="複製指紋" data-tb-copy="' + k.fingerprint + '">' + ic('copy', 14) + '</button></dd>' +
      '<dt>Email</dt><dd>' + esc(k.email || '—') + '</dd><dt>建立</dt><dd>' + fmtDate(k.created_at) + '</dd><dt>到期</dt><dd>' + fmtDate(k.expires_at) + '</dd></dl>' +
      '<div><div class="km-sub">使用位置</div>' + usageHtml(gpgUsage(k.fingerprint)) + '</div>';
    paint($('#v-gpg'));
  }
  async function loadGpg() {
    var cfgP = api('read_git_config').then(function (r) { if (r.ok) S.git = r.config; });
    await Promise.all([cfgP, loadGpgData(), loadUsage()]);
    renderGpg();
  }
  function curGpg() { return S.gpg.filter(function (x) { return x.fingerprint === S.gpgSel; })[0]; }
  async function deleteGpg() {
    var k = curGpg(); if (!k) return;
    var uses = gpgUsage(k.fingerprint);
    var msg = '私鑰和公開金鑰都會從 GnuPG 刪除，無法還原。建議先匯出備份。';
    if (uses.length) msg += '\n\n目前有 ' + uses.length + ' 處用它簽章：' + uses.map(function (u) { return u.label; }).join('、') + '。刪除後這些 Repo 的 commit 會簽章失敗。';
    var ok = await window.tbConfirm({ title: '刪除 GPG 金鑰？', message: (k.user_id || k.email) + '\n' + shortFp(k.fingerprint) + '\n\n' + msg, accept: '刪除', danger: true });
    if (!ok) return;
    var r = await api('delete_gpg_key', k.fingerprint);
    if (report(r)) { S.gpgSel = ''; await loadGpg(); }
  }
  async function setGlobalSigning(fp) {
    var r = await api('save_git_signing', fp, true);
    if (report(r, '已設為全域簽章金鑰，Commit 和 Tag 會自動簽章')) await refresh();
  }

  /* 建立 GPG（可能要等 Pinentry 最多 5 分鐘） */
  var gpgRunning = false;
  function openGpgCreate() {
    if (!gpgRunning) {
      $('#gpgFields').hidden = false; $('#gpgWait').hidden = true;
      $('#gpg-submit').disabled = false; $('#gpg-submit').textContent = '建立'; $('#gpg-cancel').textContent = '取消';
      if (S.git) { if (!$('#gpgName').value) $('#gpgName').value = S.git.name || ''; if (!$('#gpgEmail').value) $('#gpgEmail').value = S.git.email || ''; }
    }
    window.tbDialog($('#gpg-dialog')).open();
  }
  async function submitGpg() {
    if (gpgRunning) return;
    var name = $('#gpgName').value.trim(), email = $('#gpgEmail').value.trim();
    if (!name) { $('#gpgName').focus(); return; }
    if (!/^[^@\s]+@[^@\s]+$/.test(email)) { dlgError($('#gpg-dialog'), 'Email 格式不正確'); $('#gpgEmail').focus(); return; }
    gpgRunning = true;
    $('#gpgFields').hidden = true; $('#gpgWait').hidden = false;
    $('#gpg-submit').disabled = true; $('#gpg-submit').textContent = '等待密碼…'; $('#gpg-cancel').textContent = '在背景等待';
    var r = await api('create_gpg_key', { name: name, email: email, algorithm: $('#gpgAlgo').value, expire: $('#gpgExpire').value });
    gpgRunning = false;
    $('#gpgFields').hidden = false; $('#gpgWait').hidden = true;
    $('#gpg-submit').disabled = false; $('#gpg-submit').textContent = '建立'; $('#gpg-cancel').textContent = '取消';
    var dlg = window.tbDialog($('#gpg-dialog'));
    if (!r.ok) {
      if (dlg.isOpen()) dlgError($('#gpg-dialog'), errText(r, '建立 GPG 金鑰失敗')); else toast(errText(r, '建立 GPG 金鑰失敗'), 'danger');
      return;
    }
    dlg.close();
    $('#gpgName').value = ''; $('#gpgEmail').value = '';
    toast('GPG 金鑰建立完成');
    if (S.page === 'v-gpg' || S.page === 'v-home') await refresh();
  }

  /* ================= Git 設定 ================= */
  var gitBase = { name: '', email: '', key: '', sign: false };
  function keyLabel(fp) {
    var k = S.gpg.filter(function (x) { return x.fingerprint.toUpperCase() === String(fp).toUpperCase(); })[0];
    return k ? esc(k.name || k.user_id) + ' ' + tail(fp) + (k.state === 'expired' || k.state === 'revoked' ? ' <span class="km-tag km-tag--danger">' + (k.state === 'expired' ? '已過期' : '已撤銷') + '</span>' : '') : tail(fp, 16);
  }
  function sshKeyFromCommand(cmd) {
    var m = /-i\s+"([^"]+)"|-i\s+([^\s"]+)/i.exec(cmd || '');
    var raw = (m && (m[1] || m[2])) || '';
    var k = S.ssh.filter(function (x) { return x.has_private_key && norm(x.private_path) === norm(raw); })[0];
    return { path: raw, key: k ? k.name : '', short: raw.replace(/\\/g, '/').split('/').pop() };
  }
  function renderGit() {
    var g = S.git;
    $('#gitWarn').hidden = !S.gitError && !S.profilesError;
    $('#gitWarnText').textContent = S.gitError || S.profilesError || '';
    if (g) {
      gitBase = { name: g.name || '', email: g.email || '', key: g.signing_key || '', sign: !!(g.commit_gpgsign && g.tag_gpgsign) };
      $('#gName').value = gitBase.name; $('#gEmail').value = gitBase.email; $('#gSign').checked = gitBase.sign;
      $('#gFile').textContent = S.globalPath || '';
      $('#gProgram').textContent = 'gpg.program：' + (g.gpg_program || 'Git 內建 gpg.exe');
    }
    var sel = $('#gKey');
    var opts = '<option value="">（不指定）</option>' + S.gpg.map(function (k) {
      var dead = k.state === 'expired' || k.state === 'revoked';
      return '<option value="' + k.fingerprint + '"' + (dead ? ' disabled' : '') + '>' + esc(k.user_id || k.email) + ' — ' + tail(k.fingerprint, 16) + (k.state === 'expired' ? '（已過期）' : k.state === 'revoked' ? '（已撤銷）' : k.state === 'soon' ? '（' + Math.max(0, k.days_left) + ' 天後到期）' : '') + '</option>';
    }).join('');
    if (gitBase.key && !S.gpg.some(function (k) { return k.fingerprint.toUpperCase() === gitBase.key.toUpperCase(); })) opts += '<option value="' + esc(gitBase.key) + '">目前設定：' + esc(gitBase.key) + '（這台電腦找不到）</option>';
    sel.innerHTML = opts;
    sel.value = (S.gpg.filter(function (k) { return k.fingerprint.toUpperCase() === gitBase.key.toUpperCase(); })[0] || {}).fingerprint || gitBase.key;
    updateGitDirty();
    renderProfiles();
    paint($('#v-git'));
  }
  function updateGitDirty() {
    var idDirty = $('#gName').value.trim() !== gitBase.name || $('#gEmail').value.trim() !== gitBase.email;
    $('#gSaveId').disabled = !idDirty;
    $('#gSaveId').classList.toggle('tb-btn--primary', idDirty);
    var key = $('#gKey').value, sign = $('#gSign').checked;
    var signDirty = key.toUpperCase() !== gitBase.key.toUpperCase() || sign !== gitBase.sign || (S.git && !!S.git.commit_gpgsign !== !!S.git.tag_gpgsign);
    $('#gSaveSign').disabled = !signDirty || (sign && !key);
    $('#gSaveSign').classList.toggle('tb-btn--primary', signDirty && !(sign && !key));
    var k = S.gpg.filter(function (x) { return x.fingerprint === key; })[0];
    $('#gKeyLine').innerHTML = key ? '指紋 <code>' + shortFp(key) + '</code>' + (k ? (k.expires_at ? '<span class="km-tag' + (k.state === 'soon' ? ' km-tag--warn' : ' km-tag--ok') + '">' + fmtDate(k.expires_at) + ' 到期</span>' : '<span class="km-tag">不過期</span>') : '') +
      (sign ? '' : '<span class="tb-muted">（自動簽章關閉時，只記住金鑰，不會簽章）</span>') : (sign ? '<span style="color:var(--tb-danger)">開啟自動簽章前要先選一把金鑰</span>' : '<span class="tb-muted">沒有指定簽章金鑰</span>');
  }
  function renderProfiles() {
    var box = $('#profiles');
    $('#profilesEmpty').hidden = S.profiles.length > 0;
    box.innerHTML = S.profiles.map(function (p, i) {
      var f = p.fields || {};
      function v(x) { return x == null || x === '' ? '<span class="km-inherit">沿用全域</span>' : esc(x); }
      var ssh = f['core.sshCommand'] ? sshKeyFromCommand(f['core.sshCommand']) : null;
      var sign = f['user.signingkey'] ? keyLabel(f['user.signingkey']) : '';
      if (f['commit.gpgsign'] === 'true') sign += (sign ? ' · ' : '') + '自動簽章';
      else if (f['commit.gpgsign'] === 'false') sign += (sign ? ' · ' : '') + '關閉自動簽章';
      var warns = (p.warnings || []).filter(function (w) { return !/^external：/.test(w); });
      var orderWarn = (p.folders || []).some(function (x) { return (x.overridden_keys || []).length; });
      var kind = p.kind === 'external' ? '<span class="km-tag km-tag--warn" title="你自己在全域 .gitconfig 手寫的 includeIf">手寫設定</span>' : p.kind === 'unsupported' ? '<span class="km-tag">唯讀</span>' : '';
      return '<article class="tb-card km-pf"><div class="km-pf__head"><span class="km-key__ic">' + ic('folder', 16) + '</span><div class="km-ellipsis"><div class="km-pf__name">' + esc(p.name) + '</div>' + (p.note ? '<div class="km-pf__note">' + esc(p.note) + '</div>' : '') + '</div>' + kind +
        (p.kind === 'unsupported' ? '' : '<button type="button" class="tb-btn tb-btn--ghost tb-btn--icon tb-btn--sm" data-pfmenu="' + i + '" aria-label="「' + esc(p.name) + '」的更多動作">' + ic('ellipsis') + '</button>') + '</div>' +
        '<div class="km-pf__folders">' + (p.folders || []).map(function (x) { return '<code title="' + esc(x.condition) + '">' + esc(x.folder || x.condition) + '</code>'; }).join('') + '</div>' +
        (p.kind === 'unsupported' ? '' : '<dl class="km-pf__rows"><dt>作者</dt><dd>' + v(f['user.name']) + '</dd><dt>Email</dt><dd>' + v(f['user.email']) + '</dd>' +
        '<dt>簽章</dt><dd>' + (sign || '<span class="km-inherit">沿用全域</span>') + '</dd>' +
        '<dt>SSH 金鑰</dt><dd>' + (ssh ? esc(ssh.key || ssh.short || '自訂指令') + (p.ssh_command_custom ? ' <span class="km-tag">自訂指令</span>' : '') : '<span class="km-inherit">沿用全域</span>') + '</dd></dl>') +
        warns.map(function (w) {
          var isOrder = /會被蓋掉/.test(w);
          return '<div class="tb-callout tb-callout--warn">' + ic('triangle-alert') + '<div>' + esc(w) + '</div>' + (isOrder && orderWarn ? '<button type="button" class="tb-btn tb-btn--sm" data-pffix="' + i + '">修正順序</button>' : '') + '</div>';
        }).join('') + '</article>';
    }).join('');
    paint(box);
    $$('[data-pfmenu]', box).forEach(function (b) {
      var p = S.profiles[+b.dataset.pfmenu];
      window.tbMenu(b, [
        { label: '編輯', icon: 'pencil', onClick: function () { openProfile(p); } },
        { label: '修正順序（移到全域檔最後）', icon: 'arrow-down', onClick: function () { fixOrder(p); } },
        { label: '檢查生效值', icon: 'search', onClick: function () { openCheck(((p.folders || [])[0] || {}).folder || ''); } },
        '-',
        { label: '刪除', icon: 'trash-2', danger: true, onClick: function () { deleteProfile(p); } }
      ], { align: 'end' });
    });
  }
  async function loadGit() {
    await Promise.all([loadGitData(), loadGpgData(), loadSshData()]);
    renderGit();
  }
  async function saveIdentity() {
    var r = await api('save_git_identity', $('#gName').value.trim(), $('#gEmail').value.trim());
    if (report(r, '全域作者已儲存')) await loadGit();
  }
  async function saveSigning() {
    var r = await api('save_git_signing', $('#gKey').value, $('#gSign').checked);
    if (report(r, $('#gSign').checked ? '全域簽章已啟用（Commit 與 Tag）' : '已關閉全域自動簽章')) await loadGit();
  }
  async function fixOrder(p) {
    var r = await api('fix_profile_order', p.id);
    if (report(r)) await loadGit();
  }
  async function deleteProfile(p) {
    var folders = (p.folders || []).map(function (x) { return x.folder || x.condition; }).join('\n');
    var note = p.kind === 'managed' ? '可以在「備份與還原」還原這份設定和它的資料夾。' : '只會移除全域 .gitconfig 裡指到它的 includeIf，檔案本身不會刪。';
    var ok = await window.tbConfirm({ title: '刪除資料夾設定「' + p.name + '」？', message: '這些資料夾會改回沿用全域設定：\n' + folders + '\n\n' + note, accept: '刪除', danger: true });
    if (!ok) return;
    if (report(await api('delete_git_profile', p.id))) await loadGit();
  }

  /* 資料夾設定對話框 */
  var pfEdit = null;
  var PF_ROWS = [
    { key: 'user.name', label: '作者名稱', type: 'text' },
    { key: 'user.email', label: 'Email', type: 'email' },
    { key: 'user.signingkey', label: '簽章金鑰', type: 'gpg' },
    { key: 'commit.gpgsign', label: 'Commit 自動簽章', type: 'bool' },
    { key: 'tag.gpgSign', label: 'Tag 自動簽章', type: 'bool' },
    { key: 'core.sshCommand', label: 'SSH 金鑰', type: 'ssh' }
  ];
  function globalValue(key) {
    var g = S.git || {};
    var map = { 'user.name': g.name, 'user.email': g.email, 'user.signingkey': g.signing_key ? tail(g.signing_key, 16) : '', 'commit.gpgsign': g.commit_gpgsign ? '啟用' : '停用', 'tag.gpgSign': g.tag_gpgsign ? '啟用' : '停用', 'core.sshCommand': '' };
    return map[key] || '';
  }
  function folderRow(value) {
    var row = document.createElement('div');
    row.className = 'km-folder';
    row.innerHTML = ic('folder', 15) + '<input class="tb-input tb-input--mono" placeholder="例如 D:/Work" spellcheck="false" aria-label="資料夾">' +
      '<button type="button" class="tb-btn tb-btn--sm" data-pf-browse>' + ic('folder-open') + '瀏覽</button><button type="button" class="tb-btn tb-btn--ghost tb-btn--icon tb-btn--sm" data-pf-rm aria-label="移除這個資料夾">' + ic('x') + '</button>';
    row.querySelector('input').value = value || '';
    $('#pfFolders').append(row);
    paint(row);
    return row;
  }
  async function openProfile(p) {
    pfEdit = p || null;
    dlgError($('#profile-dialog'), '');
    $('#pfDlgT').textContent = p ? '編輯資料夾設定：' + p.name : '新增資料夾設定';
    $('#pfExtNote').hidden = !(p && p.kind === 'external');
    $('#pfName').value = p ? p.name : '';
    $('#pfNote').value = p ? p.note || '' : '';
    $('#pfFolders').innerHTML = '';
    var folders = p ? (p.folders || []).map(function (x) { return x.folder; }).filter(Boolean) : [];
    (folders.length ? folders : ['']).forEach(folderRow);
    if (!S.ssh.length || !S.gpg.length) await Promise.all([loadSshData(), loadGpgData()]);
    var f = (p && p.fields) || {};
    var html = '';
    PF_ROWS.forEach(function (row) {
      var cur = f[row.key];
      var custom = cur != null && cur !== '';
      var input = '';
      if (row.type === 'text' || row.type === 'email') input = '<input class="tb-input" data-pf-val type="' + row.type + '" autocomplete="off">';
      else if (row.type === 'bool') input = '<select class="tb-input" data-pf-val><option value="true">啟用</option><option value="false">停用</option></select>';
      else if (row.type === 'gpg') input = '<select class="tb-input" data-pf-val>' + S.gpg.map(function (k) {
        var dead = k.state === 'expired' || k.state === 'revoked';
        return '<option value="' + k.fingerprint + '"' + (dead ? ' disabled' : '') + '>' + esc(k.user_id || k.email) + ' — ' + tail(k.fingerprint) + (k.state === 'soon' ? '（' + Math.max(0, k.days_left) + ' 天後到期）' : dead ? '（' + (k.state === 'expired' ? '已過期' : '已撤銷') + '）' : '') + '</option>';
      }).join('') + '<option value="__custom">其他（貼上完整指紋）…</option></select><input class="tb-input tb-input--mono" data-pf-custom placeholder="40 個字元的 GPG 指紋" hidden>';
      else if (row.type === 'ssh') input = '<select class="tb-input" data-pf-val>' + S.ssh.filter(function (k) { return k.has_private_key; }).map(function (k) {
        return '<option value="' + esc(k.name) + '">' + esc(k.name) + '（' + esc(algoLabel(k.algorithm)) + '）</option>';
      }).join('') + '<option value="__custom">自訂 sshCommand…</option></select><input class="tb-input tb-input--mono" data-pf-custom placeholder=\'ssh -i "C:/keys/id_work" -o IdentitiesOnly=yes\' hidden>';
      var gv = globalValue(row.key);
      html += '<div class="km-fieldtable__k">' + row.label + '<code>' + row.key + '</code></div>' +
        '<div class="tb-seg" data-pf-row="' + row.key + '"><button type="button" class="tb-seg__btn" data-mode="inherit" aria-pressed="' + !custom + '">沿用全域</button><button type="button" class="tb-seg__btn" data-mode="set" aria-pressed="' + custom + '">指定</button></div>' +
        '<div class="km-fieldtable__v" data-pf-box="' + row.key + '"><span class="km-inherit" data-pf-inh>' + (row.key === 'core.sshCommand' ? '用 Git 預設的 SSH 設定' : '目前全域：' + esc(gv || '未設定')) + '</span>' + input + '</div>';
    });
    $('#pfFields').innerHTML = html;
    PF_ROWS.forEach(function (row) {
      var box = $('[data-pf-box="' + row.key + '"]'), val = box.querySelector('[data-pf-val]'), custom = box.querySelector('[data-pf-custom]');
      var cur = f[row.key];
      if (cur != null && cur !== '') {
        if (row.type === 'gpg') {
          var known = S.gpg.some(function (k) { return k.fingerprint.toUpperCase() === String(cur).toUpperCase(); });
          val.value = known ? S.gpg.filter(function (k) { return k.fingerprint.toUpperCase() === String(cur).toUpperCase(); })[0].fingerprint : '__custom';
          if (!known) custom.value = cur;
        } else if (row.type === 'ssh') {
          var hit = sshKeyFromCommand(cur);
          if (hit.key && !(p && p.ssh_command_custom)) val.value = hit.key; else { val.value = '__custom'; custom.value = cur; }
        } else val.value = cur;
      } else if (row.type === 'text' || row.type === 'email') {
        val.value = row.key === 'user.name' ? (S.git && S.git.name) || '' : (S.git && S.git.email) || '';
      }
      syncPfRow(row.key);
    });
    paint($('#profile-dialog'));
    window.tbDialog($('#profile-dialog')).open();
    $('#pfName').focus();
  }
  function syncPfRow(key) {
    var seg = $('[data-pf-row="' + key + '"]'), box = $('[data-pf-box="' + key + '"]');
    var set = seg.querySelector('[data-mode="set"]').getAttribute('aria-pressed') === 'true';
    box.querySelector('[data-pf-inh]').hidden = set;
    var val = box.querySelector('[data-pf-val]'), custom = box.querySelector('[data-pf-custom]');
    val.hidden = !set;
    if (custom) custom.hidden = !set || val.value !== '__custom';
  }
  async function submitProfile() {
    var dlg = $('#profile-dialog');
    var name = $('#pfName').value.trim();
    if (!name) { dlgError(dlg, '請輸入名稱'); $('#pfName').focus(); return; }
    var folders = $$('#pfFolders input').map(function (i) { return i.value.trim(); }).filter(Boolean);
    if (!folders.length) { dlgError(dlg, '至少要有一個資料夾'); return; }
    var fields = {};
    var bad = '';
    PF_ROWS.forEach(function (row) {
      var set = $('[data-pf-row="' + row.key + '"] [data-mode="set"]').getAttribute('aria-pressed') === 'true';
      var box = $('[data-pf-box="' + row.key + '"]'), val = box.querySelector('[data-pf-val]'), custom = box.querySelector('[data-pf-custom]');
      if (row.type === 'ssh') {
        if (!set) return;
        if (val.value === '__custom') { if (!custom.value.trim()) bad = '請輸入自訂的 sshCommand'; else fields.ssh_command = custom.value.trim(); }
        else if (val.value) fields.ssh_key = val.value;
        return;
      }
      if (!set) { fields[row.key] = null; return; }
      var v = val.value === '__custom' ? custom.value.replace(/\s/g, '') : val.value.trim();
      if (!v) bad = row.label + '選了「指定」但沒有填值';
      fields[row.key] = v;
    });
    if (bad) { dlgError(dlg, bad); return; }
    var payload = { name: name, note: $('#pfNote').value.trim(), folders: folders, fields: fields };
    if (pfEdit) payload.id = pfEdit.id;
    var btn = $('#pfSave'); btn.disabled = true;
    var r = await api('save_git_profile', payload);
    btn.disabled = false;
    if (!r.ok) { dlgError(dlg, errText(r, '儲存失敗')); return; }
    window.tbDialog(dlg).close();
    toast(r.message || '資料夾設定已儲存');
    await loadGit();
  }

  /* 檢查生效值 */
  function openCheck(path) {
    if (path) $('#checkPath').value = path;
    $('#checkOut').innerHTML = '';
    window.tbDialog($('#check-dialog')).open();
    $('#checkPath').focus();
    if (path) runCheck();
  }
  async function runCheck() {
    var path = $('#checkPath').value.trim();
    if (!path) { $('#checkPath').focus(); return; }
    var out = $('#checkOut');
    out.innerHTML = '<div class="km-connecting"><span class="tb-spinner"></span>檢查中…</div>';
    if (!S.profiles.length) await loadGitData();
    var r = await api('check_effective_git_config', path);
    if (!r.ok) { out.innerHTML = '<div class="tb-callout tb-callout--danger">' + ic('circle-x') + '<div>' + esc(errText(r)) + '</div></div>'; paint(out); return; }
    if (!r.is_repo) { out.innerHTML = '<div class="tb-callout tb-callout--warn">' + ic('triangle-alert') + '<div>' + esc(r.note || '這裡不是 Git Repo') + '</div></div>'; paint(out); return; }
    var byPath = {};
    S.profiles.forEach(function (p) { if (p.path) byPath[norm(p.resolved_path || p.path)] = p; });
    var hits = {}, rows = (r.rows || []).map(function (x) {
      var p = byPath[norm(x.origin)];
      if (p && x.value) hits[p.name] = (hits[p.name] || 0) + 1;
      var src = !x.value ? '<span class="tb-muted">沒有設定</span>' : p ? '<span class="km-tag km-tag--accent">資料夾設定：' + esc(p.name) + '</span>' : '<span class="km-tag">' + esc(x.scope === 'global' ? '全域' : x.scope === 'local' ? 'Repo 本身' : x.scope === 'system' ? '系統' : x.scope || '—') + '</span>';
      return '<tr><td>' + esc(x.key) + '</td><td>' + esc(x.value || '—') + '</td><td>' + src + (x.origin ? '<span class="km-checktable__path tb-muted tb-small">' + esc(x.origin) + '</span>' : '') + '</td></tr>';
    }).join('');
    var names = Object.keys(hits);
    var summary = names.length ? '<div class="tb-callout km-checkok">' + ic('circle-check') + '<div>這個 Repo 套用了資料夾設定「' + names.map(esc).join('」「') + '」，' + names.reduce(function (n, k) { return n + hits[k]; }, 0) + ' 個欄位來自那裡。</div></div>'
      : '<div class="tb-callout">' + ic('info') + '<div>這個 Repo 沒有套用任何資料夾設定，全部用全域或 Repo 自己的設定。</div></div>';
    out.innerHTML = (r.note ? '<div class="tb-callout tb-callout--warn km-checkwarn">' + ic('triangle-alert') + '<div>' + esc(r.note) + '</div></div>' : '') + summary +
      '<div class="tb-table-wrap"><table class="tb-table km-checktable"><thead><tr><th>設定</th><th>實際值</th><th>來源</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
    paint(out);
  }

  /* ================= 備份與還原 ================= */
  var BAK_GROUP = { global: '全域 .gitconfig', profile: '資料夾設定', repo: 'Repo 設定', 'deleted-profile': '已刪除', 'deleted-ssh': '已刪除', unknown: '其他' };
  function bakItems() {
    var items = S.backups.map(function (b) {
      var kind = b.target === 'global' || b.target === 'profile' || b.target === 'repo' || b.target === 'deleted-profile' ? b.target : 'unknown';
      var label = kind === 'global' ? '全域 .gitconfig' : kind === 'profile' ? '資料夾設定：' + (b.profile_name || b.profile_id) : kind === 'repo' ? 'Repo：' + b.repo : kind === 'deleted-profile' ? '已刪除的資料夾設定：' + (b.profile_name || b.profile_id) : b.base;
      return { id: 'b:' + b.name, kind: kind, label: label, time: b.modified, raw: b };
    });
    S.deletedSsh.forEach(function (d) {
      items.push({ id: 's:' + d.id, kind: 'deleted-ssh', label: '已刪除的 SSH 金鑰：' + d.name, time: d.deleted, raw: d });
    });
    var order = ['global', 'profile', 'repo', 'deleted-profile', 'deleted-ssh', 'unknown'];
    items.sort(function (a, b) { return order.indexOf(a.kind) - order.indexOf(b.kind) || String(b.time).localeCompare(String(a.time)); });
    return items;
  }
  function renderBak() {
    var all = bakItems();
    var list = all.filter(function (b) { return S.bakFilter === 'all' || b.kind === S.bakFilter || (S.bakFilter === 'deleted' && b.kind.indexOf('deleted') === 0); });
    if (!list.some(function (b) { return b.id === S.bakSel; })) S.bakSel = list.length ? list[0].id : '';
    var last = '', html = '';
    list.forEach(function (b) {
      var g = BAK_GROUP[b.kind];
      if (g !== last) { html += '<div class="km-bakgroup">' + g + '</div>'; last = g; }
      var icn = b.kind === 'deleted-ssh' ? 'key' : b.kind === 'repo' ? 'git-branch' : b.kind === 'global' ? 'file-text' : 'folder';
      var sel = S.bakSel === b.id;
      html += '<button type="button" class="km-key' + (sel ? ' is-sel' : '') + '" role="option" aria-selected="' + sel + '" data-bak="' + esc(b.id) + '"><span class="km-key__ic">' + ic(icn, 16) + '</span>' +
        '<span class="km-ellipsis"><div class="km-key__name">' + esc(b.label) + '</div><div class="km-key__sub">' + esc(b.time) + (b.raw.pinned ? ' · 最早的一份' : '') + '</div></span>' +
        '<span class="km-key__tags">' + (b.raw.pinned ? '<span class="km-tag km-tag--accent" title="永久保留，不會被清掉">原始檔</span>' : '') + '</span></button>';
    });
    $('#bakList').innerHTML = html || '<div class="tb-empty km-empty">' + (all.length ? '這個分類沒有備份' : 'Key Manager 改設定前會自動備份，這裡還沒有任何備份') + '</div>';
    paint($('#bakList'));
    renderBakDetail(list.filter(function (b) { return b.id === S.bakSel; })[0]);
  }
  async function renderBakDetail(b) {
    var box = $('#bakDetail');
    if (!b) { box.innerHTML = '<div class="tb-empty km-empty">' + ic('history', 22) + '<div>從左邊選一份備份就能預覽內容。每個設定檔保留最近 20 份，加上最早的一份原始檔。</div></div>'; paint(box); return; }
    var head = '<div class="km-dhead"><span class="km-dhead__ic">' + ic('history', 22) + '</span><div class="km-dhead__main"><h2 class="km-dhead__title">' + esc(b.label) + '</h2><div class="km-dhead__tags"><span class="km-tag">' + esc(b.time) + '</span>' + (b.raw.pinned ? '<span class="km-tag km-tag--accent">永久保留</span>' : '') + '</div></div></div>';
    if (b.kind === 'deleted-ssh') {
      var d = b.raw;
      box.innerHTML = head + '<div class="km-actions"><button type="button" class="tb-btn tb-btn--primary tb-btn--sm" data-act="ssh-restore"' + (d.restorable ? '' : ' disabled') + '>' + ic('history') + '還原到 SSH 資料夾</button><span class="tb-spacer"></span><button type="button" class="tb-btn tb-btn--ghost tb-btn--danger tb-btn--sm" data-act="ssh-purge">' + ic('trash-2') + '永久刪除</button></div>' +
        (d.restorable ? '' : '<div class="tb-callout tb-callout--warn">' + ic('triangle-alert') + '<div>SSH 資料夾已有同名檔案（' + esc(d.conflict.join('、')) + '），先改名或刪掉它才能還原。</div></div>') +
        '<dl class="tb-kv"><dt>檔案</dt><dd><code>' + esc(d.files.join('、')) + '</code></dd><dt>位置</dt><dd><code>' + esc(d.path) + '</code></dd>' + (d.fingerprint ? '<dt>指紋</dt><dd><code>' + esc(d.fingerprint) + '</code></dd>' : '') + (d.comment ? '<dt>Comment</dt><dd>' + esc(d.comment) + '</dd>' : '') + '</dl>';
      paint(box); return;
    }
    var raw = b.raw;
    var target = raw.path ? '還原到 <code>' + esc(raw.path) + '</code>' : '找不到還原位置，請用「開啟備份資料夾」手動複製';
    box.innerHTML = head + '<div class="km-actions"><button type="button" class="tb-btn tb-btn--primary tb-btn--sm" data-act="bak-restore"' + (raw.restorable ? '' : ' disabled') + '>' + ic('history') + '還原這份</button><button type="button" class="tb-btn tb-btn--sm" data-act="bak-copy">' + ic('copy') + '複製內容</button>' +
      '<span class="tb-spacer"></span><span class="tb-muted tb-small">' + (raw.restorable ? '還原前會先備份目前的檔案' : '') + '</span></div>' +
      '<div class="tb-muted tb-small">' + target + (raw.folders && raw.folders.length ? '；資料夾：' + raw.folders.map(esc).join('、') : '') + '</div>' +
      '<pre class="km-preview" id="bakPre">讀取中…</pre>';
    paint(box);
    var want = b.id;
    var r = await api('read_config_backup', raw.name);
    var pre = $('#bakPre');
    if (pre && S.bakSel === want) pre.textContent = r.ok ? r.text + (r.truncated ? '\n…（檔案太大，只顯示前面一部分）' : '') : errText(r);
  }
  async function loadBak() {
    var res = await Promise.all([api('list_config_backups'), api('list_deleted_ssh_keys'), api('list_git_profiles')]);
    S.backups = res[0].backups || [];
    S.deletedSsh = res[1].items || [];
    if (res[2].ok) S.profiles = res[2].profiles || [];
    if (!res[0].ok) toast(errText(res[0], '讀取備份失敗'), 'danger');
    renderBak();
  }
  function curBak() { return bakItems().filter(function (b) { return b.id === S.bakSel; })[0]; }
  async function restoreBak() {
    var b = curBak(); if (!b) return;
    var ok = await window.tbConfirm({ title: '還原這份備份？', message: b.label + '（' + b.time + '）\n\n' + (b.raw.path ? '會覆蓋：' + b.raw.path + '\n' : '') + '目前的檔案會先備份一份，之後還能再還原回來。', accept: '還原' });
    if (!ok) return;
    if (report(await api('restore_config_backup', b.raw.name))) await loadBak();
  }
  async function openRepoBackup() {
    $('#repoPath').value = $('#repoPath').value || '';
    dlgError($('#repo-dialog'), '');
    window.tbDialog($('#repo-dialog')).open();
  }
  async function submitRepoBackup() {
    var path = $('#repoPath').value.trim();
    if (!path) { $('#repoPath').focus(); return; }
    var recursive = $('#repoScope [data-v="recursive"]').getAttribute('aria-pressed') === 'true';
    var btn = $('#repoGo'); btn.disabled = true; btn.textContent = '備份中…';
    var r = await api('create_repo_config_backups', path, recursive);
    btn.disabled = false; btn.textContent = '建立備份';
    if (!r.ok) { dlgError($('#repo-dialog'), errText(r, '備份失敗')); return; }
    window.tbDialog($('#repo-dialog')).close();
    toast(r.message + ((r.failures || []).length ? '，' + r.failures.length + ' 個失敗' : ''), (r.failures || []).length ? 'warn' : 'ok');
    S.bakFilter = 'repo';
    $$('#bakChips .tb-chip').forEach(function (c) { c.setAttribute('aria-pressed', String(c.dataset.chip === 'repo')); });
    await loadBak();
  }

  /* ---------- 對話框錯誤（toast 會被 modal 蓋住，所以錯誤寫在對話框裡） ---------- */
  function dlgError(dlg, msg) {
    var content = dlg.querySelector('.tb-dialog__content');
    var box = content.querySelector('.km-dlgerr');
    if (!msg) { if (box) box.remove(); return; }
    if (!box) { box = document.createElement('div'); box.className = 'tb-callout tb-callout--danger km-dlgerr'; box.setAttribute('role', 'alert'); content.prepend(box); }
    box.innerHTML = ic('circle-x') + '<div>' + esc(msg) + '</div>';
    paint(box);
  }

  /* ---------- 分頁與重新整理 ---------- */
  var tabs = null;
  var LOADERS = { 'v-home': loadHome, 'v-ssh': loadSsh, 'v-gpg': loadGpg, 'v-git': loadGit, 'v-bak': loadBak };
  function go(id) { if (tabs && tabs.current() !== id) tabs.select(id); else onTab(id); }
  async function onTab(id) {
    S.page = id;
    if (loading[id]) return;
    loading[id] = true;
    try { await LOADERS[id](); } catch (e) { toast((e && e.message) || String(e), 'danger'); }
    finally { loading[id] = false; }
  }
  async function refresh() {
    var b = $('#refreshBtn'); b.classList.add('km-busy');
    try { await onTab(S.page); } finally { b.classList.remove('km-busy'); }
  }

  /* ---------- 深淺色（桌面版 private_mode 不會保留 localStorage，所以存在後端設定） ---------- */
  function paintMode() {
    var m = window.TbTheme ? window.TbTheme.get().mode : 'light';
    var dark = m === 'dark' || (m === 'system' && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
    var b = $('#modeBtn');
    b.innerHTML = ic(dark ? 'sun' : 'moon');
    b.title = dark ? '切換成淺色' : '切換成深色';
    b.setAttribute('aria-label', b.title);
    paint(b);
  }
  async function toggleMode() {
    if (!window.TbTheme) return;
    var m = window.TbTheme.get().mode;
    var dark = m === 'dark' || (m === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
    window.TbTheme.set(dark ? 'light' : 'dark');
    paintMode();
    if (!WEB() && bridge && bridge.set_theme) { try { await bridge.set_theme(dark ? 'light' : 'dark'); } catch (e) { /* 不影響使用 */ } }
  }
  async function restoreTheme() {
    if (WEB() || EMBEDDED || !bridge || !bridge.get_theme) return;
    try { var r = await bridge.get_theme(); if (r && r.ok && window.TbTheme && !new URLSearchParams(location.search).get('theme')) window.TbTheme.set(r.theme); } catch (e) { /* 預設 */ }
    paintMode();
  }

  /* ---------- 事件 ---------- */
  function segBind(seg, onChange) {
    seg.addEventListener('click', function (e) {
      var b = e.target.closest('.tb-seg__btn'); if (!b) return;
      $$('.tb-seg__btn', seg).forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      if (onChange) onChange(b);
    });
  }
  function enterSubmits(dlgSel, fn) {
    $(dlgSel).addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' || e.isComposing) return;
      var t = e.target;
      if (!t.matches('input:not([type=checkbox]):not([type=radio])')) return;
      if (t.closest('.km-folder')) return;
      e.preventDefault(); fn();
    });
  }
  function bind() {
    document.addEventListener('click', function (e) {
      var t = e.target.closest('[data-ssh],[data-gpg],[data-bak],[data-go],[data-act],[data-chip],[data-agent-rm],[data-pffix],[data-pf-browse],[data-pf-rm]');
      if (!t) return;
      if (t.dataset.ssh != null && t.matches('.km-key')) { S.sshSel = t.dataset.ssh; renderSsh(); return; }
      if (t.dataset.gpg != null && t.matches('.km-key')) { S.gpgSel = t.dataset.gpg; renderGpg(); return; }
      if (t.dataset.bak != null) { S.bakSel = t.dataset.bak; renderBak(); return; }
      if (t.dataset.chip) { $$('#bakChips .tb-chip').forEach(function (c) { c.setAttribute('aria-pressed', String(c === t)); }); S.bakFilter = t.dataset.chip; renderBak(); return; }
      if (t.dataset.pffix != null) { fixOrder(S.profiles[+t.dataset.pffix]); return; }
      if (t.dataset.agentRm != null) {
        var fp = t.dataset.agentRm;
        agentAction(async function () { report(await api('remove_ssh_agent_key', fp)); });
        return;
      }
      if (t.hasAttribute('data-pf-browse')) {
        var input = t.closest('.km-folder').querySelector('input');
        pickFolder(input.value.trim(), '選擇資料夾').then(function (p) { if (p) input.value = p; });
        return;
      }
      if (t.hasAttribute('data-pf-rm')) {
        var row = t.closest('.km-folder');
        if ($$('#pfFolders .km-folder').length > 1) row.remove(); else row.querySelector('input').value = '';
        return;
      }
      if (t.dataset.go) {
        e.preventDefault();
        var g = t.dataset.go;
        if (g === 'ssh-new') { go('v-ssh'); openSshCreate(); }
        else if (g === 'gpg-new') { go('v-gpg'); openGpgCreate(); }
        else if (g === 'check') { openCheck(''); }
        else { if (t.dataset.gpgGo) S.gpgSel = t.dataset.gpgGo; go(g); }
        return;
      }
      var act = t.dataset.act;
      var k = curSsh(), gk = curGpg();
      if (act === 'ssh-copy' && k) copyText('get_ssh_public_key_text', k.name, 'copy_ssh_public_key', ' ' + k.name + ' 的公開金鑰');
      else if (act === 'ssh-export' && k) exportKey('get_ssh_public_key_text', 'export_ssh_public_key', k.name);
      else if (act === 'ssh-agent' && k) api('add_ssh_key_to_agent', k.name).then(function (r) { if (report(r)) loadSsh(); });
      else if (act === 'ssh-unagent' && k) api('remove_ssh_agent_key', k.fingerprint).then(function (r) { if (report(r)) loadSsh(); });
      else if (act === 'ssh-del') deleteSsh();
      else if (act === 'gpg-copy' && gk) copyText('get_gpg_public_key_text', gk.fingerprint, 'copy_gpg_public_key', ' GPG 公開金鑰');
      else if (act === 'gpg-export' && gk) exportKey('get_gpg_public_key_text', 'export_gpg_public_key', gk.fingerprint);
      else if (act === 'gpg-global' && gk) setGlobalSigning(gk.fingerprint);
      else if (act === 'gpg-del') deleteGpg();
      else if (act === 'bak-restore') restoreBak();
      else if (act === 'bak-copy') { var pre = $('#bakPre'); if (pre && navigator.clipboard) navigator.clipboard.writeText(pre.textContent).then(function () { toast('已複製'); }, function () { toast('瀏覽器不允許複製', 'warn'); }); }
      else if (act === 'ssh-restore') {
        var b = curBak();
        if (b) api('restore_deleted_ssh_key', b.raw.id).then(function (r) { if (report(r)) loadBak(); });
      } else if (act === 'ssh-purge') {
        var bb = curBak();
        if (bb) window.tbConfirm({ title: '永久刪除「' + bb.raw.name + '」？', message: '私鑰會從硬碟刪除，之後無法還原。', accept: '永久刪除', danger: true }).then(function (ok) {
          if (ok) api('purge_deleted_ssh_key', bb.raw.id).then(function (r) { if (report(r)) loadBak(); });
        });
      }
    });
    /* 鍵盤：總覽的需要注意清單 */
    $('#attnList').addEventListener('keydown', function (e) { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-go]')) { e.preventDefault(); e.target.click(); } });
    $('#refreshBtn').onclick = refresh;
    document.addEventListener('keydown', function (e) { if (e.key === 'F5' && !e.ctrlKey) { e.preventDefault(); refresh(); } });
    $('#modeBtn').onclick = toggleMode;
    document.addEventListener('tb-theme-change', paintMode);
    $('#sshSearch').addEventListener('input', renderSsh);
    $('#gpgSearch').addEventListener('input', renderGpg);
    $('#sshNew').onclick = openSshCreate;
    $('#gpgNew').onclick = openGpgCreate;
    $('#agentBtn').onclick = function () { window.tbDialog($('#agent-dialog')).open(); loadAgent(); };
    $('#agentStart').onclick = function () { agentAction(async function () { report(await api('start_ssh_agent')); }); };
    $('#agentStop').onclick = async function () {
      if (await window.tbConfirm({ title: '停止 SSH Agent？', message: '停止由 Key Manager 啟動的 SSH Agent，裡面暫存的金鑰都會清掉。', accept: '停止', danger: true }))
        agentAction(async function () { report(await api('stop_ssh_agent')); });
    };
    $('#agentClear').onclick = async function () {
      if (await window.tbConfirm({ title: '從 Agent 移除全部金鑰？', message: '只清掉 Agent 裡暫存的金鑰，硬碟上的檔案不會刪。', accept: '全部移除', danger: true }))
        agentAction(async function () { report(await api('clear_ssh_agent')); });
    };
    window.tbMenu($('#sshDirBtn'), [
      { label: '選擇其他資料夾…', icon: 'folder-open', onClick: changeSshDir },
      { label: '在檔案總管開啟', icon: 'external-link', onClick: function () { api('open_ssh_folder').then(function (r) { if (!r.ok) toast(errText(r), 'warn'); }); } },
      '-',
      { label: '恢復預設（使用者資料夾的 .ssh）', icon: 'refresh-cw', onClick: function () { api('reset_ssh_directory').then(function (r) { if (report(r, 'SSH 資料夾已恢復預設')) loadSsh(); }); } }
    ], {});
    segBind($('#sshAlgo'), function (b) { sshAlgo = b.dataset.v; suggestFile(); });
    $('#sshFile').addEventListener('input', updateFileHint);
    $('#sshPass').addEventListener('input', passCheck);
    $('#sshPass2').addEventListener('input', passCheck);
    $('#ssh-submit').onclick = submitSsh; enterSubmits('#ssh-dialog', submitSsh);
    $('#gpg-submit').onclick = submitGpg; enterSubmits('#gpg-dialog', submitGpg);
    ['#gName', '#gEmail'].forEach(function (s) { $(s).addEventListener('input', updateGitDirty); });
    $('#gKey').addEventListener('change', updateGitDirty);
    $('#gSign').addEventListener('change', updateGitDirty);
    $('#gSaveId').onclick = saveIdentity;
    $('#gSaveSign').onclick = saveSigning;
    $('#pfNew').onclick = function () { openProfile(null); };
    $('#checkBtn').onclick = function () { openCheck(''); };
    $('#pfAddFolder').onclick = async function () {
      var empty = $$('#pfFolders input').filter(function (i) { return !i.value.trim(); })[0];
      var p = await pickFolder('', '選擇要套用的資料夾');
      if (p) { if (empty) empty.value = p; else folderRow(p); }
      else if (!empty) folderRow('').querySelector('input').focus();
    };
    $('#pfFields').addEventListener('click', function (e) {
      var b = e.target.closest('.tb-seg__btn'); if (!b) return;
      var seg = b.closest('[data-pf-row]');
      $$('.tb-seg__btn', seg).forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      syncPfRow(seg.dataset.pfRow);
    });
    $('#pfFields').addEventListener('change', function (e) { var box = e.target.closest('[data-pf-box]'); if (box) syncPfRow(box.dataset.pfBox); });
    $('#pfSave').onclick = submitProfile; enterSubmits('#profile-dialog', submitProfile);
    $('#checkRun').onclick = runCheck;
    $('#checkPath').addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); runCheck(); } });
    $('#checkBrowse').onclick = function () { pickFolder($('#checkPath').value.trim(), '選擇 Repo').then(function (p) { if (p) { $('#checkPath').value = p; runCheck(); } }); };
    $('#bakFolder').onclick = async function () {
      var r = await api('open_backup_folder');
      if (!r.ok) { toast(errText(r), 'danger'); return; }
      if (!r.opened) await window.tbPrompt({ title: '備份資料夾', label: '路徑', readOnly: true, mono: true, value: r.path }).catch(function () {});
    };
    $('#bakRepo').onclick = openRepoBackup;
    segBind($('#repoScope'));
    $('#repoBrowse').onclick = function () { pickFolder($('#repoPath').value.trim(), '選擇 Repo 或上層資料夾').then(function (p) { if (p) $('#repoPath').value = p; }); };
    $('#repoGo').onclick = submitRepoBackup; enterSubmits('#repo-dialog', submitRepoBackup);
    ['#ssh-dialog', '#gpg-dialog', '#profile-dialog', '#repo-dialog'].forEach(function (s) { $(s).addEventListener('close', function () { dlgError($(s), ''); }); });
  }

  /* ---------- 啟動 ---------- */
  async function start(api0) {
    bridge = api0;
    $('#connecting').hidden = true;
    $('#main').hidden = false;
    var info = await api('get_app_info');
    $('#appVer').textContent = info.version_label || info.version || '';
    S.env = null;
    api('environment').then(function (r) { if (r.ok) S.env = r; });
    await restoreTheme();
    tabs = window.tbTabs($('#tabs'), { key: 'km.tab', onChange: function (id) { onTab(id); } });
    onTab(tabs.current() || 'v-home');
  }
  function boot() {
    paint(document);
    paintMode();
    bind();
    var started = false;
    function ready() { if (started || !window.pywebview || !window.pywebview.api) return; started = true; start(window.pywebview.api); }
    window.addEventListener('pywebviewready', ready);
    if (window.pywebview && window.pywebview.api && Object.keys(window.pywebview.api).length) setTimeout(ready, 0);
    setTimeout(function () {
      if (started) return;
      var c = $('#connecting');
      c.classList.add('is-error');
      $('#connectingText').textContent = '連不到 Key Manager 的後端。請用 run_windows.bat（桌面版）或 Dev-Toolbox 開啟，不要直接用瀏覽器開這個檔案。';
    }, 15000);
  }
  window.KeyManagerUI = { state: S, refresh: refresh, go: go };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
