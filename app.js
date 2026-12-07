/* =========================================================================
   こども からだサイン ナビ  /  アプリ本体
   ========================================================================= */
'use strict';

const $  = (s, r) => (r || document).querySelector(s);
const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
const esc = s => String(s == null ? '' : s)
  .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
  .replace(/"/g,'&quot;').replace(/'/g,'&#39;');

const COND_BY_ID = Object.fromEntries(CONDITIONS.map(c => [c.id, c]));
const SIGN_BY_ID = Object.fromEntries(SIGNS.map(s => [s.id, s]));

const U_LABEL = { 1:'見守り', 2:'保護者へ連絡・相談', 3:'当日中に受診', 4:'救急' };
const W_LABEL = { 3:'強く結びつく', 2:'よくある', 1:'ときどき' };

const state = {
  picked: new Set(),
  signFind: '',
  condFind: '',
  cat: 'all',
  urg: 'all'
};

/* ============================== タブ ============================== */
const VIEWS = ['sign','cond','emer','poster','basic','rec'];
function showTab(t){
  VIEWS.forEach(v => { $('#v-' + v).hidden = (v !== t); });
  $$('#tabs button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.t === t)));
  window.scrollTo({ top:0, behavior:'smooth' });
}
$('#tabs').addEventListener('click', e => {
  const b = e.target.closest('button[data-t]');
  if (b) showTab(b.dataset.t);
});
document.addEventListener('click', e => {
  const b = e.target.closest('button[data-go]');
  if (b) showTab(b.dataset.go);
});

/* ============================== モーダル ============================== */
const ov = $('#ov');
function openModal(html){
  $('#modal').innerHTML = html;
  ov.classList.add('on');
  document.body.style.overflow = 'hidden';
  $('#modal').scrollIntoView({ block:'start' });
}
function closeModal(){
  ov.classList.remove('on');
  document.body.style.overflow = '';
}
ov.addEventListener('click', e => {
  if (e.target === ov || e.target.classList.contains('x')) closeModal();
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

/* 埋め込み表示では confirm() が使えないため、ページ内のダイアログで置き換える */
function ask(title, msg, okLabel){
  return new Promise(resolve => {
    openModal(`<div class="mh"><div class="row"><h3>${esc(title)}</h3>
        <button class="x" aria-label="閉じる">✕</button></div></div>
      <div class="mb"><p style="font-size:13.5px;line-height:1.8;margin:0">${esc(msg)}</p>
        <div class="ask">
          <button class="btn g" data-ask="0">キャンセル</button>
          <button class="btn d" data-ask="1">${esc(okLabel || 'OK')}</button>
        </div></div>`);
    const done = v => { ov.removeEventListener('click', h); closeModal(); resolve(v); };
    function h(e){
      const b = e.target.closest('button[data-ask]');
      if (b) return done(b.dataset.ask === '1');
      if (e.target === ov || e.target.classList.contains('x')) done(false);
    }
    ov.addEventListener('click', h);
  });
}

/* ====================== サイン一覧のレンダリング ====================== */
function renderSigns(){
  const q = state.signFind.trim().toLowerCase();
  const host = $('#signList');
  let html = '';

  SIGN_GROUPS.forEach((g, gi) => {
    let list = SIGNS.filter(s => s.g === g.id);
    if (q) list = list.filter(s => (s.t + ' ' + (s.hint||'')).toLowerCase().includes(q));
    if (!list.length) return;

    const openAttr = (q || gi === 0 || list.some(s => state.picked.has(s.id))) ? ' open' : '';
    html += `<details class="sgroup"${openAttr}><summary>${esc(g.label)}
      <span class="gnote">${esc(g.note || '')}</span></summary><div class="body">`;
    list.forEach(s => {
      const on = state.picked.has(s.id);
      html += `<label class="sign${on ? ' on' : ''}${s.red ? ' red' : ''}">
        <input type="checkbox" data-sid="${esc(s.id)}"${on ? ' checked' : ''}>
        <span class="tx">${esc(s.t)}${s.hint ? `<span class="hint">${esc(s.hint)}</span>` : ''}</span>
      </label>`;
    });
    html += '</div></details>';
  });

  host.innerHTML = html || '<div class="empty">一致するサインがありません。別の言葉でお試しください。</div>';
}

$('#signList').addEventListener('change', e => {
  const cb = e.target.closest('input[data-sid]');
  if (!cb) return;
  if (cb.checked) state.picked.add(cb.dataset.sid); else state.picked.delete(cb.dataset.sid);
  cb.closest('.sign').classList.toggle('on', cb.checked);
  renderResults();
});
$('#signFind').addEventListener('input', e => { state.signFind = e.target.value; renderSigns(); });
$('#signClear').addEventListener('click', () => {
  state.picked.clear(); renderSigns(); renderResults();
});

/* ============================== 候補の算出 ============================== */
function score(){
  const picked = Array.from(state.picked).map(id => SIGN_BY_ID[id]).filter(Boolean);
  const map = {};
  picked.forEach(s => {
    (s.c || []).forEach(([cid, w]) => {
      if (!COND_BY_ID[cid]) return;
      if (!map[cid]) map[cid] = { id:cid, sum:0, hits:[] };
      map[cid].sum += w;
      map[cid].hits.push({ sign:s.t, w });
    });
  });
  const arr = Object.values(map);
  arr.forEach(r => { r.c = COND_BY_ID[r.id]; });
  arr.sort((a,b) =>
    b.sum - a.sum ||
    b.hits.length - a.hits.length ||
    b.c.urgency - a.c.urgency
  );
  return { picked, arr };
}

function renderResults(){
  const { picked, arr } = score();
  const n = picked.length;

  /* 選択中のサイン */
  $('#picked').innerHTML = picked
    .map(s => `<span data-del="${esc(s.id)}">${esc(s.t)}</span>`).join('');

  $('#pickCount').textContent = n
    ? `${n}個のサインから、${arr.length}件の候補が挙がりました。`
    : 'サインを選ぶと、ここに候補が並びます。';

  /* 緊急サインの警告 */
  const reds = picked.filter(s => s.red);
  $('#redZone').innerHTML = reds.length
    ? `<div class="redbox">
         <h4>⚠ 緊急の可能性があるサインが選ばれています</h4>
         <ul>${reds.map(s => `<li><b>${esc(s.t)}</b>${s.hint ? '：' + esc(s.hint) : ''}</li>`).join('')}</ul>
         <div style="margin-top:9px"><button class="btn sm" id="goEmer">緊急対応の手順を開く</button></div>
       </div>`
    : '';

  /* 候補一覧 */
  const host = $('#results');
  if (!n){
    host.innerHTML = '<div class="empty">左のリストから、気づいた様子を<br>いくつか選んでください。<br><br>2〜3個選ぶと絞り込みやすくなります。</div>';
    return;
  }
  if (!arr.length){
    host.innerHTML = '<div class="empty">該当する候補がありません。<br>別のサインも選んでみてください。</div>';
    return;
  }

  const top = arr[0].sum;
  host.innerHTML = arr.slice(0, 10).map(r => {
    const pct = Math.max(8, Math.round(r.sum / top * 100));
    const strong = r.hits.filter(h => h.w === 3).length;
    const lbl = (r.hits.length >= 3 && strong >= 2) ? 'よく合う'
              : (strong >= 1) ? '合う点がある' : '一部が合う';
    const why = r.hits.slice().sort((a,b) => b.w - a.w).slice(0,3)
      .map(h => esc(h.sign)).join(' ／ ');
    return `<div class="res" data-cid="${esc(r.id)}">
      <div class="top">
        <span class="nm">${esc(r.c.name)}</span>
        <span class="u-tag u${r.c.urgency}">${U_LABEL[r.c.urgency]}</span>
      </div>
      <div class="bar"><i style="width:${pct}%"></i></div>
      <div class="pc">${lbl}・${r.hits.length}個のサインが一致</div>
      <div class="one">${esc(r.c.one)}</div>
      <div class="why">一致：${why}</div>
    </div>`;
  }).join('') +
  `<div class="pc" style="margin-top:12px;color:var(--ink-weak);font-size:11.5px;line-height:1.7">
     ※ 並び順は「選んだサインとの結びつきの強さ」であって、確からしさの順位でも診断でもありません。
     上位にない病気でないとは言えません。気になることがあれば受診につないでください。
   </div>`;
}

$('#picked').addEventListener('click', e => {
  const sp = e.target.closest('span[data-del]');
  if (!sp) return;
  state.picked.delete(sp.dataset.del);
  renderSigns(); renderResults();
});
$('#results').addEventListener('click', e => {
  const r = e.target.closest('.res');
  if (r) openCond(r.dataset.cid);
});
$('#redZone').addEventListener('click', e => {
  if (e.target.id === 'goEmer') showTab('emer');
});

/* ============================== 疾患の詳細 ============================== */
function openCond(id){
  const c = COND_BY_ID[id];
  if (!c) return;
  const ul = a => (a && a.length) ? `<ul>${a.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p>—</p>';

  openModal(`
    <div class="mh">
      <div class="row">
        <h3>${esc(c.name)}</h3>
        <button class="x" aria-label="閉じる">✕</button>
      </div>
      <div style="display:flex;gap:7px;align-items:center;flex-wrap:wrap;margin-top:7px">
        <span class="u-tag u${c.urgency}">${U_LABEL[c.urgency]}</span>
        <span class="cat" style="font-size:11.5px;color:var(--ink-weak)">${esc(c.cat)}・${esc((c.season||[]).join('／'))}</span>
      </div>
    </div>
    <div class="mb">
      <div class="blk"><div class="box info">${esc(c.one)}</div></div>

      <div class="blk"><h4>みられる症状</h4>${ul(c.signs)}</div>

      <div class="blk"><h4>経過・特徴</h4><p>${esc(c.course)}</p>
        <dl class="kv" style="margin-top:9px"><dt>潜伏期間</dt><dd>${esc(c.incubation)}</dd></dl>
      </div>

      <div class="blk"><h4>施設での対応</h4>${ul(c.site)}</div>

      <div class="blk"><h4>受診・119の目安</h4>
        <div class="box care">${(c.seeDoctor||[]).map(x => `・${esc(x)}`).join('<br>') || '—'}</div>
      </div>

      <div class="blk"><h4>利用再開（登園）のめやす</h4>
        <dl class="kv">
          <dt>めやす</dt><dd>${esc(c.back.rule)}</dd>
          <dt>法的区分</dt><dd>${esc(c.back.law)}</dd>
          <dt>必要書類</dt><dd>${esc(c.back.doc)}</dd>
        </dl>
        <p style="font-size:11.5px;color:var(--ink-weak);margin-top:8px;line-height:1.7">
          自治体・事業所により運用が異なります。必ず最新の自治体様式と主治医の指示を優先してください。</p>
      </div>

      ${c.dev && c.dev !== '—' ? `<div class="blk"><div class="box dev">
        <h5>🧩 発達特性のある子で気をつけたいこと</h5>${esc(c.dev)}</div></div>` : ''}

      ${c.miss && c.miss !== '—' ? `<div class="blk"><div class="box miss">
        <h5>💡 見落としやすいポイント</h5>${esc(c.miss)}</div></div>` : ''}

      <div class="blk" style="margin-bottom:0"><div class="box warn" style="font-size:12px">
        このページは職員が観察・記録・連絡をするための参考情報です。診断・治療の判断には使えません。
        迷ったら #8000（小児救急電話相談）やかかりつけ医へご相談ください。</div></div>
    </div>`);
}

/* ============================== 病気一覧 ============================== */
function renderCondFilters(){
  const cats = ['all', ...Array.from(new Set(CONDITIONS.map(c => c.cat)))];
  $('#catChips').innerHTML = cats.map(c =>
    `<button class="chip${state.cat === c ? ' on' : ''}" data-cat="${esc(c)}">${c === 'all' ? 'すべての分類' : esc(c)}</button>`
  ).join('');
  $('#urgChips').innerHTML = ['all','4','3','2','1'].map(u =>
    `<button class="chip${state.urg === u ? ' on' : ''}" data-urg="${u}">${u === 'all' ? 'すべての緊急度' : U_LABEL[u]}</button>`
  ).join('');
}
function renderConds(){
  const q = state.condFind.trim().toLowerCase();
  const list = CONDITIONS.filter(c => {
    if (state.cat !== 'all' && c.cat !== state.cat) return false;
    if (state.urg !== 'all' && String(c.urgency) !== state.urg) return false;
    if (!q) return true;
    const hay = [c.name, c.kana, c.one, c.cat, (c.signs||[]).join(' ')].join(' ').toLowerCase();
    return hay.includes(q);
  }).sort((a,b) => b.urgency - a.urgency || a.kana.localeCompare(b.kana, 'ja'));

  $('#condGrid').innerHTML = list.length ? list.map(c => `
    <div class="card" data-cid="${esc(c.id)}">
      <div class="ttl">${esc(c.name)}</div>
      <div class="meta">
        <span class="u-tag u${c.urgency}">${U_LABEL[c.urgency]}</span>
        <span class="cat">${esc(c.cat)}</span>
      </div>
      <div class="one">${esc(c.one)}</div>
    </div>`).join('')
    : '<div class="empty">一致する項目がありません。</div>';
}
$('#condFind').addEventListener('input', e => { state.condFind = e.target.value; renderConds(); });
$('#catChips').addEventListener('click', e => {
  const b = e.target.closest('button[data-cat]'); if (!b) return;
  state.cat = b.dataset.cat; renderCondFilters(); renderConds();
});
$('#urgChips').addEventListener('click', e => {
  const b = e.target.closest('button[data-urg]'); if (!b) return;
  state.urg = b.dataset.urg; renderCondFilters(); renderConds();
});
$('#condGrid').addEventListener('click', e => {
  const c = e.target.closest('.card'); if (c) openCond(c.dataset.cid);
});

/* ============================== 緊急対応 ============================== */
function renderEmer(){
  $('#emerList').innerHTML = EMERGENCY.map(e => `
    <details class="eacc">
      <summary>
        <span class="ic">${e.icon}</span>
        <span><span class="t">${esc(e.title)}</span><br><span class="l">${esc(e.lead)}</span></span>
      </summary>
      <div class="ebody">
        <div class="blk"><h4>手順</h4><ol class="steps">${e.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol></div>
        ${e.dont.length ? `<div class="blk"><h4>してはいけないこと</h4>
          <div class="box care">${e.dont.map(d => `✕ ${esc(d)}`).join('<br>')}</div></div>` : ''}
        ${e.call119.length ? `<div class="blk"><h4>119番する判断</h4>
          <div class="box warn">${e.call119.map(d => `・${esc(d)}`).join('<br>')}</div></div>` : ''}
        ${e.after ? `<div class="blk" style="margin-bottom:0"><h4>そのあと・平常時の備え</h4>
          <div class="box info">${esc(e.after)}</div></div>` : ''}
      </div>
    </details>`).join('');
}

/* ============================== 基礎知識 ============================== */
function renderBasic(){
  $('#basicList').innerHTML = BASICS.map(b => `
    <details class="eacc">
      <summary><span class="ic">${b.icon}</span><span class="t">${esc(b.title)}</span></summary>
      <div class="ebody"><div style="font-size:13.5px;line-height:1.9">
        ${b.body.map(l => l === '' ? '<div style="height:10px"></div>' : `<div>${esc(l)}</div>`).join('')}
      </div></div>
    </details>`).join('');
  $('#srcList').innerHTML = SOURCES.map(s =>
    `<li><a href="${esc(s.u)}" target="_blank" rel="noopener">${esc(s.t)}</a></li>`).join('');
}

/* ============================== 壁貼りシート ============================== */
const TODAY = new Date().toLocaleDateString('ja-JP');
const SH_FOOT = `<div class="sh-foot">
  <div class="m">このシートは職員がその場で動くための手順です。診断や治療の判断には使えません。
    判断に迷ったら高いほうに合わせ、119または #8000 へ。基準や連絡先は定期的に見直してください。</div>
  <div class="dt">こども からだサイン ナビ／${esc(TODAY)} 時点</div></div>`;

const SH_ROLES = `<div class="sect">
  <h2 class="b">今日の役割分担（朝のうちに書く）</h2>
  <div class="roles">
    ${['119番通報','本人に付き添う','薬・器具を持ってくる','他の子を誘導','記録・保護者連絡']
      .map(k => `<div class="r"><div class="k">${esc(k)}</div><div class="w"></div></div>`).join('')}
  </div>
  <div class="fill">
    <div class="x"><div class="k">事業所名・住所（救急隊に伝える）</div><div class="w"></div></div>
    <div class="x"><div class="k">AEDの設置場所</div><div class="w"></div></div>
  </div></div>`;

function sheetFlags(){
  return `<div class="sheet" data-k="flags">
    <div class="sh-top"><span class="ic">🚨</span>
      <div><h1>この様子があれば、ためらわず動く</h1>
        <p class="lead2">迷ったら119。通報をためらって失われる時間のほうが危険です。</p></div>
      <div class="tag">緊急サイン判断シート<br>見やすい場所に掲示</div></div>
    <div class="sh-body">
      <div class="call-big"><div class="big">119</div>
        <div class="tx">通報は「<b>○○さん、119番お願いします</b>」と<b>人を指名して</b>頼む。<br>
          「誰か」では誰も動きません。伝えるのは ①事業所名と住所 ②子どもの年齢 ③今の様子 ④いつから。</div></div>
      <div class="tel">
        <div class="t"><div class="n">#8000</div><div class="l">小児救急電話相談<br>夜間・休日</div></div>
        <div class="t"><div class="n">#7119</div><div class="l">救急安心センター<br>地域による</div></div>
        <div class="t"><div class="n">072-727-2499</div><div class="l">中毒110番（大阪・24時間）<br>つくば 029-852-9999</div></div>
      </div>
      <div class="sect"><h2 class="b">このサイン → この動き</h2>
        <div class="flag">${RED_FLAGS.map(r =>
          `<div class="f"><div class="s">${esc(r.t)}</div><div class="a">${esc(r.a)}</div></div>`).join('')}</div></div>
      ${SH_ROLES}
    </div>${SH_FOOT}</div>`;
}
function sheetEmer(e){
  return `<div class="sheet" data-k="${esc(e.id)}">
    <div class="sh-top"><span class="ic">${e.icon}</span>
      <div><h1>${esc(e.title)}</h1><p class="lead2">${esc(e.lead)}</p></div>
      <div class="tag">緊急対応シート<br>その場で上から順に</div></div>
    <div class="sh-body">
      <div class="sect"><h2 class="b">手順</h2>
        <ol class="st">${e.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol></div>
      ${e.dont.length ? `<div class="sect"><h2 class="b">してはいけないこと</h2>
        <div class="bx no">${e.dont.map(d => `<span class="ln">✕ ${esc(d)}</span>`).join('')}</div></div>` : ''}
      ${e.call119.length ? `<div class="sect"><h2 class="b">119番する判断</h2>
        <div class="bx call">${e.call119.map(d => `<span class="ln">・${esc(d)}</span>`).join('')}</div></div>` : ''}
      ${e.after ? `<div class="sect"><h2 class="b">そのあと・平常時の備え</h2>
        <div class="bx aft">${esc(e.after)}</div></div>` : ''}
      <div class="sect"><div class="fill">
        <div class="x"><div class="k">この子の主治医・医療機関／電話</div><div class="w"></div></div>
        <div class="x"><div class="k">保護者連絡先</div><div class="w"></div></div>
      </div></div>
    </div>${SH_FOOT}</div>`;
}
const SHEETS = [{ k:'flags', label:'🚨 緊急サイン判断シート（まずこの1枚）' }]
  .concat(EMERGENCY.map(e => ({ k:e.id, label:`${e.icon} ${e.title}` })));

function renderPoster(){
  $('#pStage').innerHTML = sheetFlags() + EMERGENCY.map(sheetEmer).join('');
  $('#pPick').innerHTML = SHEETS.map(s =>
    `<option value="${esc(s.k)}">${esc(s.label)}</option>`).join('');
  showSheet('flags');
}
function showSheet(k){
  $$('#pStage .sheet').forEach(el => el.classList.toggle('hide', el.dataset.k !== k));
}
$('#pPick').addEventListener('change', e => showSheet(e.target.value));
$('#pPrint').addEventListener('click', () => {
  showSheet($('#pPick').value);
  try { window.print(); } catch (_) { /* 埋め込み表示では使えない */ }
});
$('#pCopy').addEventListener('click', async () => {
  const sh = $('#pStage .sheet:not(.hide)');
  const txt = sh ? sh.innerText.replace(/\n{3,}/g, '\n\n').trim() : '';
  try { await navigator.clipboard.writeText(txt); $('#pCopy').textContent = 'コピーしました'; }
  catch { $('#pCopy').textContent = 'コピーできませんでした'; }
  setTimeout(() => { $('#pCopy').textContent = '文面をコピー'; }, 1600);
});

/* ============================== 緊急サイン（SOS） ============================== */
$('#sosBtn').addEventListener('click', () => {
  openModal(`
    <div class="mh"><div class="row">
      <h3>🚨 この様子があれば、ためらわず動く</h3>
      <button class="x" aria-label="閉じる">✕</button>
    </div></div>
    <div class="mb">
      <div class="blk"><div class="box warn" style="font-weight:700">
        迷ったら119。通報をためらって失われる時間のほうが危険です。</div></div>
      ${RED_FLAGS.map(r => `
        <div class="blk">
          <h4>${esc(r.t)}</h4>
          <div class="box care">→ ${esc(r.a)}</div>
        </div>`).join('')}
      <div class="blk" style="margin-bottom:0"><div class="box info">
        相談先：小児救急電話相談 <b>#8000</b>（夜間・休日）／救急安心センター <b>#7119</b>（地域による）／
        中毒110番 大阪 072-727-2499・つくば 029-852-9999</div></div>
    </div>`);
});

/* ============================== 観察記録 ============================== */
const LS_KEY = 'kodomo-medical-records-v1';
const loadRecs = () => { try { return JSON.parse(localStorage.getItem(LS_KEY) || '[]'); } catch { return []; } };
const saveRecs = a => localStorage.setItem(LS_KEY, JSON.stringify(a));

function buildText(){
  const v = id => ($('#' + id).value || '').trim();
  const t = v('rTime');
  const when = t ? t.replace('T', ' ') : '';
  const L = [];
  L.push('【観察記録】' + (v('rName') ? ' ' + v('rName') : ''));
  if (when) L.push('気づいた日時：' + when);
  L.push('');
  if (v('rWhat'))   L.push('■ 気づいたこと\n' + v('rWhat'));
  const vital = [v('rTemp'), v('rVital')].filter(Boolean).join(' ／ ');
  if (vital)        L.push('\n■ 体温・全身の状態\n' + vital);
  const io = [v('rIntake'), v('rToilet')].filter(Boolean).join(' ／ ');
  if (io)           L.push('\n■ 食事・水分・排泄\n' + io);
  if (v('rDiff'))   L.push('\n■ ふだんとの違い\n' + v('rDiff'));
  if (v('rCare'))   L.push('\n■ 施設での対応と経過\n' + v('rCare'));
  if (v('rCand'))   L.push('\n■ 気になっていること\n' + v('rCand') + '（職員の見立てであり診断ではありません）');
  L.push('\n―――');
  L.push('※ この記録は施設職員による観察の記録です。診断ではありません。');
  L.push('記録作成：' + new Date().toLocaleString('ja-JP'));
  return L.join('\n');
}
function renderRecs(){
  const a = loadRecs();
  $('#recList').innerHTML = a.length ? a.map((r, i) => `
    <div class="rec">
      <div class="rh"><span class="rn">${esc(r.name || '（名前なし）')}</span>
        <span class="rd">${esc(r.at)}</span></div>
      <div class="rb">${esc(r.text.slice(0, 160))}${r.text.length > 160 ? '…' : ''}</div>
      <div style="display:flex;gap:7px;margin-top:9px">
        <button class="btn g sm" data-open="${i}">全文</button>
        <button class="btn d sm" data-del="${i}">削除</button>
      </div>
    </div>`).join('')
    : '<div class="empty">保存された記録はまだありません。</div>';
}
$('#rMake').addEventListener('click', () => { $('#rOut').textContent = buildText(); });
$('#rCopy').addEventListener('click', async () => {
  const t = $('#rOut').textContent.trim();
  const txt = (!t || t === 'ここに記録文が表示されます。') ? buildText() : t;
  $('#rOut').textContent = txt;
  try { await navigator.clipboard.writeText(txt); $('#rCopy').textContent = 'コピーしました'; }
  catch { $('#rCopy').textContent = 'コピーできませんでした'; }
  setTimeout(() => { $('#rCopy').textContent = 'コピー'; }, 1600);
});
$('#rSave').addEventListener('click', () => {
  const text = buildText();
  const a = loadRecs();
  a.unshift({ name: ($('#rName').value || '').trim(), at: new Date().toLocaleString('ja-JP'), text });
  saveRecs(a.slice(0, 200));
  renderRecs();
  $('#rOut').textContent = text;
});
$('#rPrint').addEventListener('click', () => {
  if ($('#rOut').textContent.trim() === 'ここに記録文が表示されます。') $('#rOut').textContent = buildText();
  try { window.print(); } catch (_) { /* 埋め込み表示では使えない。コピーをお使いください */ }
});
$('#rReset').addEventListener('click', () => {
  ['rName','rTime','rWhat','rTemp','rVital','rIntake','rToilet','rDiff','rCare','rCand']
    .forEach(id => { $('#' + id).value = ''; });
  $('#rOut').textContent = 'ここに記録文が表示されます。';
});
$('#recList').addEventListener('click', e => {
  const o = e.target.closest('button[data-open]');
  const d = e.target.closest('button[data-del]');
  const a = loadRecs();
  if (o){
    const r = a[+o.dataset.open];
    openModal(`<div class="mh"><div class="row"><h3>${esc(r.name || '観察記録')}</h3>
      <button class="x" aria-label="閉じる">✕</button></div></div>
      <div class="mb"><div class="out">${esc(r.text)}</div></div>`);
  }
  if (d){
    const i = +d.dataset.del;
    ask('記録を削除します', 'この記録を削除します。元に戻せません。よろしいですか？', '削除する')
      .then(ok => { if (!ok) return; const b = loadRecs(); b.splice(i, 1); saveRecs(b); renderRecs(); });
  }
});
$('#rClearAll').addEventListener('click', () => {
  ask('保存をすべて削除します', 'この端末に保存した記録をすべて削除します。元に戻せません。よろしいですか？', 'すべて削除する')
    .then(ok => { if (!ok) return; saveRecs([]); renderRecs(); });
});

/* ============================== 起動 ============================== */
renderSigns();
renderResults();
renderCondFilters();
renderConds();
renderEmer();
renderPoster();
renderBasic();
renderRecs();
(function initTime(){
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  $('#rTime').value = d.toISOString().slice(0, 16);
})();
console.log('こども からだサイン ナビ：疾患 ' + CONDITIONS.length + ' / サイン ' + SIGNS.length + ' 件');
