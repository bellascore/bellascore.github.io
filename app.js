import {defaultNames, BONUSES, SOLO, TEAMS, TARGETS, parseCards, calculate, totals, roundCount, standing} from './scoring.js';
import {STORAGE_KEY, LEGACY_KEY, DRAFT_KEY, savedValue, deserialize, fresh, endGame, switchMode} from './storage.js';

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const esc = s => String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icon = name => `<svg class="icon" aria-hidden="true"><use href="#${name}"/></svg>`;
const suit = i => `<svg class="suit" aria-hidden="true"><use href="#${['spade','heart','diamond'][i]}"/></svg>`;
const nameTag = (names,i,extra='') => `<span class="name p${i}">${suit(i)}<span class="cut" dir="auto">${esc(names[i])}</span>${extra}</span>`;
const dialog = $('#sheet');
const inner = $('#sheet-inner');
let game, lastSaved = null, storageBlocked = false;
let nextTarget;
const positions = () => game.players.map((_,i)=>i);
const hasTeams = () => game.mode===TEAMS;
const liveTotals = () => totals(game.rounds,game.players.length);
const resultState = () => standing(liveTotals(),game.target);
const targetChoices = (target,action) => TARGETS.map(n=>
  `<button type="button" data-action="${action}" data-target="${n}" aria-pressed="${n===target}">${n}</button>`).join('');
let currentView = '', draft, toastTimer, swReady = false, conflict = false;

function warning(message) {
  $('#warning').textContent = message;
  $('#warning').hidden = !message;
}
function toast(message) {
  clearTimeout(toastTimer);
  const el = $('#toast');
  el.textContent = message;
  el.hidden = false;
  toastTimer = setTimeout(()=>el.hidden = true, 2500);
}
function loadGame() {
  try {
    lastSaved = savedValue(localStorage);
    game = deserialize(lastSaved);
  } catch {
    game = fresh();
    storageBlocked = true;
    warning('Nije moguće učitati lokalne podatke. Nove runde ostat će samo dok je aplikacija otvorena.');
  }
}
function anotherTabChanged() {
  if (storageBlocked) return false;
  try {
    return savedValue(localStorage) !== lastSaved;
  } catch { return false; }
}
function reloadFromStorage() {
  conflict = false;
  loadGame();
  paint();
  toast('Partija je ažurirana na drugoj kartici.');
}
function commit(change, message) {
  if (anotherTabChanged()) {
    conflict = true;
    closeSheet();
    return;
  }
  change();
  game.revision += 1;
  let stored = false;
  if (!storageBlocked) {
    try {
      const raw = JSON.stringify(game);
      localStorage.setItem(STORAGE_KEY, raw);
      lastSaved = raw;
      stored = true;
      warning('');
    } catch {
      warning('Nema mjesta za spremanje. Promjene su privremene dok ne oslobodiš prostor i spremiš ponovno.');
    }
  }
  closeSheet();
  paint();
  if (message) toast(stored ? message : 'Promjene su samo privremene.');
}
function rememberDraft() {
  if (draft && !storageBlocked) {
    try { sessionStorage.setItem(DRAFT_KEY,JSON.stringify({...draft, mode:game.mode, revision:game.revision})); } catch {}
  }
}
function removeDraft() {
  try { sessionStorage.removeItem(DRAFT_KEY); } catch {}
  draft = null;
}
function restoreDraft() {
  try {
    const d = JSON.parse(sessionStorage.getItem(DRAFT_KEY));
    if (d && (d.mode ?? SOLO) === game.mode && d.revision === game.revision && Number.isInteger(d.index) &&
        d.index >= -1 && d.index < game.rounds.length && positions().includes(d.caller) &&
        Array.isArray(d.values) && d.values.length === game.players.length && d.values.every(s=>typeof s==='string' && s.length<=3) &&
        Array.isArray(d.declarations) && d.declarations.length === game.players.length &&
        d.declarations.every(n=>Number.isSafeInteger(n) && n>=0 && n<10000000)) openRound(d.index,d);
  } catch {}
}
function sheet(title, content, bottom='', view='') {
  currentView = view;
  const wasOpen = dialog.open;
  dialog.classList.toggle('round-editor', view==='round');
  dialog.classList.toggle('pairs-editor', view==='round' && hasTeams());
  inner.innerHTML = `<header class="sheet-top"><h2 id="sheet-title" tabindex="-1">${esc(title)}</h2>
    <button class="tool" type="button" aria-label="Zatvori" data-action="close">${icon('close')}</button></header>
    <div class="sheet-content">${content}</div>
    ${bottom ? `<div class="sheet-bottom">${bottom}</div>` : ''}`;
  if (!wasOpen) dialog.showModal();
  inner.scrollTop = 0;
  $('#sheet-title').focus({preventScroll:true});
}
function closeSheet() {
  if (draft) removeDraft();
  currentView = '';
  if (dialog.open) dialog.close();
  if (conflict) reloadFromStorage();
}
function scoreSize(n) {
  return n>999999?'huge':n>9999?'long':n>999?'medium':'';
}
function paint() {
  const {players, rounds, target, mode} = game;
  const scores = liveTotals();
  const {high,lead,won,tie} = standing(scores,target);
  const pairs = hasTeams();
  $$('[data-action="mode"]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===mode)));
  if (!$('#goals').children.length) $('#goals').innerHTML = targetChoices(target,'target');
  $$('#goals button').forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.target)===target)));
  $('#edit-label').textContent = pairs?'Uredi parove':'Uredi igrače';
  $('#empty p').textContent = pairs
    ? 'Upiši bodove jednog para, a drugi rezultat izračunat će se automatski.'
    : 'Upiši bodove za dva igrača, a treći rezultat izračunat će se automatski.';
  const board = $('#board');
  board.classList.toggle('duo',pairs);
  board.innerHTML = positions().map(i=>{
    const left = Math.max(target-scores[i],0);
    const meter = `<span class="score-progress" role="meter" aria-label="${esc(players[i])}, do cilja" aria-valuemin="0" aria-valuemax="${target}" aria-valuenow="${Math.min(scores[i],target)}">
      <span style="width:${Math.min(100,100*scores[i]/target)}%"></span></span>`;
    return `<div class="score p${i} ${won && lead===i?'winner':''}">
      <span class="watermark">${suit(i)}</span>
      ${nameTag(players,i,lead===i ? `<span class="leader" aria-label="${won?'Pobjeda':'Vodi'}">${icon('crown')}</span>` : '')}
      <strong class="${scoreSize(high)}">${scores[i]}</strong>
      ${rounds.length ? `<span class="left-to-go">${left ? 'Još '+left : 'Cilj dostignut'}</span>${meter}` : ''}
    </div>`;
  }).join('');
  const outcome = $('#outcome');
  outcome.hidden = !(won || tie);
  outcome.innerHTML = won
    ? `${icon('crown')}<span>${pairs?'Pobjednički par':'Pobjednik'} · <b dir="auto">${esc(players[lead])}</b></span>`
    : tie ? 'Izjednačeno na vrhu. Odigrajte još jednu rundu.' : '';
  const primary = $('#active-button button');
  primary.dataset.action = won?'new':'add';
  primary.innerHTML = won?icon('new')+'Nova partija':icon('plus')+'Nova runda';
  $('#count').textContent = rounds.length;
  $('#empty').hidden = !!rounds.length;
  $('#active-button').hidden = !rounds.length;
  $('#round-list').innerHTML = listRounds(game,true);
}
function notes(players,round,result,preview=false) {
  const lines = [];
  const caller = esc(players[round.caller]);
  if (players.length===2) {
    if (result.failed) lines.push(`<span class="fail">Pad · ${caller}${preview && !result.bonus ? ` (za prolaz treba ${result.minimum})` : ''}</span>`);
    if (result.takesAll>=0) {
      const name = esc(players[result.takesAll]);
      const prefix = result.bonus ? 'Štiglja (+90)' : 'Svi bodovi';
      lines.push(`<span>${prefix} · ${name} ${result.scores[result.takesAll]}</span>`);
    }
    return lines.length?`<span class="notes">${lines.join('')}</span>`:'';
  }
  if (result.bonus) lines.push(`Štiglja! ${caller} dobiva još 90 bodova.${result.stolen ? ` Preuzima i ${result.stolen} bodova iz tuđih zvanja.` : ''}`);
  if (result.failed) lines.push(`<span class="fail">Pad · ${caller} dobiva 0 bodova.${preview?` Za prolaz treba ${result.minimum}.`:''}</span>`);
  if (preview && !result.bonus && round.declarations.some((d,i)=>d && !result.confirmed[i])) {
    lines.push('<span class="fail">Zvanja bez bodova iz igre ne računaju se.</span>');
  }
  return lines.length ? `<span class="notes">${lines.join(' ')}</span>` : '';
}
function summary(names,scores,round=null,res=null) {
  return `<span class="trio ${names.length===2?"duo":""}">${names.map((_,i)=>{
    let extra='';
    if (round?.declarations[i]) {
      const d = round.declarations[i];
      extra = res.confirmed[i] ? `<small>+${d} zvanja</small>` :
        `<small class="fail">${d} ${res.bonus || names.length===2?'preuzeto':'nepriznato'}</small>`;
    }
    const fail = res?.failed && i === round.caller;
    return `<span class="score-line p${i}">${nameTag(names,i)}<strong class="${fail?'fail':''}">${scores[i]}</strong>${extra}</span>`;
  }).join('')}</span>`;
}
function listRounds(data, editable=false) {
  const {players,rounds} = data;
  return rounds.map((r,i)=>{
    const res = calculate(r);
    const body = `<span class="round-top"><b>Runda ${i+1}</b>
      <span class="caller ${res.failed?'fail':''}">${players.length===2?"Adut ·":"Zvao"} <span class="cut" dir="auto">${esc(players[r.caller])}</span></span>${editable?icon('pencil'):''}</span>
      ${summary(players,res.scores,r,res)}${notes(players,r,res)}`;
    return editable ? `<div class="round-wrap">
      <button class="swipe-trash" data-action="remove-round" data-index="${i}" tabindex="-1" aria-hidden="true">${icon('trash')}Obriši</button>
      <button type="button" class="round" data-action="edit-round" data-index="${i}" title="Uredi rundu ${i+1}">${body}</button></div>`
      : `<div class="round">${body}</div>`;
  }).reverse().join('');
}


function editPlayers() {
  const defaults = defaultNames(game.mode);
  const last = defaults.length-1;
  sheet(hasTeams()?'Uredi parove':'Uredi igrače',`<form id="names" class="fields">${game.players.map((name,i)=>`
    <label class="p${i}">${suit(i)}<input name="name${i}" autocomplete="off" maxlength="24" type="text" spellcheck="false"
    aria-label="${hasTeams()?'Naziv para':'Ime igrača'} ${i+1}" placeholder="${defaults[i]}" value="${esc(name)}" enterkeyhint="${i===last?'done':'next'}"></label>`).join('')}</form>`,
    `<div class="action-row"><button type="submit" class="primary" form="names">${hasTeams()?'Spremi parove':'Spremi imena'}</button></div>`,'names');
  const namesInputs = $$('#names input');
  namesInputs.forEach((field,i)=>field.addEventListener('keydown',event=>{
    if (event.key==='Enter' && i<last) {
      event.preventDefault();
      namesInputs[i+1].focus();
    }
  }));
  $('#names').onsubmit = event=>{
    event.preventDefault();
    const names = $$('#names input').map((field,i)=>field.value.trim() || defaults[i]);
    commit(()=>{game.players = names;},hasTeams()?'Parovi su spremljeni.':'Imena su spremljena.');
  };
}
function openRound(index=-1, restored=null) {
  if (index===-1 && resultState().won) return;
  const prior = game.rounds[index];
  const indices=positions(), last=indices.length-1;
  const values = prior ? prior.cards.map(String) : indices.map(()=>'');
  if (prior) values[indices.includes(prior.autoIndex)?prior.autoIndex:last] = '';
  draft = restored || {index,caller:prior?.caller ?? 0,values,sweep:prior?.sweep ?? true,
    declarations:prior?[...prior.declarations]:indices.map(()=>0)};
  const duo = hasTeams()?'duo':'';
  sheet(prior ? 'Uredi rundu ' + (index + 1) : 'Nova runda',`
    <form id="round-form" novalidate>
      <fieldset>
        <legend>${hasTeams()?'Koji je par zvao aduta?':'Tko je zvao aduta?'}</legend>
        <div class="segment trio ${duo}">${indices.map(i=>`<button type="button" class="p${i}" data-action="caller" data-index="${i}" aria-pressed="false">
        ${icon('check')}<span class="cut" dir="auto">${esc(game.players[i])}</span></button>`).join('')}</div>
      </fieldset>
      <fieldset>
        <legend>Bodovi iz igre</legend>
        <button type="button" class="key-done" data-action="keyboard-done">Gotovo</button>
        <div class="cards trio ${duo}">${indices.map(i=>`<label>${nameTag(game.players,i)}
          <input class="p${i}" type="text" inputmode="numeric" pattern="[0-9]*" autocomplete="off" id="card${i}"
            value="${esc(draft.values[i])}" placeholder="0" aria-describedby="hint"
            enterkeyhint="${i===last?'done':'next'}" data-index="${i}"></label>`).join('')}</div>
        <p id="hint" role="status"></p>
        ${hasTeams()?`<label class="sweep-check" hidden><input id="sweep" type="checkbox">Štiglja · svih 8 štihova (+90)</label>`:''}
      </fieldset>
      <fieldset>
        <legend>Zvanja</legend>
        ${hasTeams()?'<p class="bonus-hint">Upiši priznata zvanja za par i dodaj 20 za belu.</p>':''}
        ${indices.map(i=>`<div class="bonus p${i}">
          <div class="line">${nameTag(game.players,i)}<strong id="bonus${i}">+0</strong></div>
          <div class="bonus-row">${BONUSES.map(n=>`<button type="button" data-action="bonus" data-index="${i}" data-value="${n}" aria-label="${esc(game.players[i])}, dodaj ${n}">${n}</button>`).join('')}
            <button type="button" data-action="clear-bonus" data-index="${i}" aria-label="Poništi zvanja za ${esc(game.players[i])}">${icon('close')}</button>
          </div></div>`).join('')}
      </fieldset>
    </form>`,`<div id="live" aria-label="Pregled runde" aria-live="polite"></div>
      <div class="action-row">
        ${prior?`<button type="button" class="destructive icon-only" data-action="remove-round" data-index="${index}" aria-label="Obriši rundu">${icon('trash')}</button>`:''}
        <button form="round-form" id="save-round" class="primary" type="submit" disabled>${prior?'Spremi promjene':'Spremi rundu'}</button>
      </div>`,'round');
  $('#round-form').addEventListener('submit',saveRound);
  $('#sweep')?.addEventListener('change',event=>{
    draft.sweep=event.target.checked;
    refreshRound();
  });
  $$('.cards input').forEach((input,i)=>{
    input.addEventListener('input',()=>{
      draft.values[i] = input.value;
      refreshRound();
    });
    input.addEventListener('keydown',event=>{
      if (event.key === 'Enter') {
        event.preventDefault();
        const next = indices.find(j=>j!==i && !draft.values[j]);
        if (next!==undefined && parseCards(draft.values).incomplete) $('#card'+next).focus();
        else input.blur();
      }
    });
  });
  refreshRound();
}
function refreshRound() {
  const {caller,values,declarations} = draft;
  const parsed = parseCards(values);
  $$('[data-action="caller"]').forEach((btn,i)=>{
    btn.setAttribute('aria-pressed',String(caller===i));
    $('.icon',btn).toggleAttribute('hidden',caller!==i);
  });
  const ready = !!parsed.scores;
  if (hasTeams()) {
    const sweepAvailable = ready && parsed.scores.includes(162);
    $('.sweep-check').hidden = !sweepAvailable;
    if (!sweepAvailable) draft.sweep=true;
    $('#sweep').checked = draft.sweep!==false;
  }
  $('#save-round').disabled = !ready;
  positions().forEach(i=>{
    const field = $('#card'+i);
    const auto = !!parsed.auto?.includes(i);
    field.classList.toggle('auto',auto);
    field.placeholder = auto ? String(parsed.scores[i]) : '0';
    field.setAttribute('aria-invalid', String(!!parsed.error && values[i]!==''));
    $('#bonus'+i).textContent = '+' + declarations[i];
    $('button[data-action="clear-bonus"][data-index="'+i+'"]').disabled = !declarations[i];
  });
  const hint = $('#hint');
  hint.classList.toggle('fail',!!parsed.error);
  const prompt = hasTeams()?'Upiši jedan rezultat. Drugi se računa do 162.':'Upiši dva rezultata. Treći se računa do 162.';
  hint.textContent = parsed.error || (parsed.incomplete ? prompt :
    parsed.auto.length ? 'Automatski izračun · ' + parsed.auto.map(i=>game.players[i]+' = '+parsed.scores[i]).join(', ') : 'Ukupno 162 boda iz igre.');
  const live = $('#live');
  live.hidden = false;
  if (!ready) live.innerHTML = summary(game.players,game.players.map(()=>'–'));
  if (ready) {
    const round = {caller,cards:parsed.scores,declarations,sweep:draft.sweep};
    const result = calculate(round);
    live.innerHTML = summary(game.players,result.scores) + notes(game.players,round,result,true);
    if (result.failed) $$('.score-line strong',live)[caller].classList.add('fail');
  }
  rememberDraft();
}
function saveRound(event) {
  event.preventDefault();
  if (!draft || currentView !== 'round') return;
  const {index,caller,values,declarations} = draft;
  const parsed = parseCards(values);
  if (!parsed.scores) return;
  const round = {caller,cards:parsed.scores,declarations:[...declarations],autoIndex:parsed.auto[0] ?? (game.players.length-1)};
  if (hasTeams()) round.sweep=draft.sweep!==false;
  commit(()=>{
    if (index === -1) game.rounds.push(round);
    else game.rounds[index] = round;
  });
  if (index === -1) window.scrollTo({top:0,behavior:'instant'});
}
function confirmDelete(index) {
  const r = game.rounds[index];
  if (!r) return;
  sheet('Obrisati rundu ' + (index + 1) + '?',`<div class="copy">
      <p>Bodovi iz ove runde oduzet će se od ukupnog rezultata.</p>
    </div><div class="summary" style="margin-top:16px">${summary(game.players,calculate(r).scores)}</div>`,
    `<div class="action-row"><button class="quiet" data-action="cancel-delete">Odustani</button>
    <button class="destructive" data-action="do-delete" data-index="${index}">Obriši</button></div>`,'delete');
}
function newGame() {
  if (!game.rounds.length) return;
  nextTarget=game.target;
  sheet('Nova partija',`<p class="copy">Trenutna partija (${game.mode} do ${game.target}) spremit će se u povijest. ${hasTeams()?'Isti parovi':'Isti igrači'} počinju od nule.</p>
    <div class="summary" style="margin-top:16px">${summary(game.players,liveTotals())}</div>
    <h3 class="past-heading">Cilj nove partije</h3>
    <div class="choices new-targets" role="group" aria-label="Cilj nove partije">${targetChoices(nextTarget,'next-goal')}</div>`,
    `<div class="action-row"><button class="quiet" data-action="close">Odustani</button>
    <button class="primary" data-action="do-new">Započni</button></div>`,'new');
}

function showMenu() {
  const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  sheet('Više opcija',`<div class="menu">
    <button data-action="new" ${game.rounds.length?'':'disabled'}>${icon('new')}Nova partija</button>
    <button data-action="history">${icon('history')}Povijest partija</button>
    <button data-action="rules">${icon('info')}Pravila bodovanja</button>
    ${standalone?'':`<button data-action="install">${icon('install')}Dodaj na početni zaslon</button>`}
    </div><p class="menu-note">${storageBlocked?'Spremanje na uređaj nije dostupno.':'Imena i partije spremaju se samo u ovom pregledniku ili instaliranoj aplikaciji.'}
    ${swReady?'Aplikacija je dostupna i bez interneta.':''}</p>`,'','menu');
}
function rules() {
  const modeRules=hasTeams()?`
    <li>Upiši rezultat jednog para iz štihova, uključujući 10 bodova za zadnji štih. Drugi par dobiva razliku do 162.</li>
    <li><strong>Zvanja.</strong> Upiši samo priznata zvanja za par. Za belu dodaj 20 bodova.</li>
    <li><strong>Pad.</strong> Par koji je zvao mora imati više bodova od drugog para, uključujući zvanja. Inače svi bodovi i zvanja idu protivnicima.</li>
    <li><strong>Štiglja.</strong> Par koji odnese svih osam štihova dobiva 162 boda, još 90 i sva upisana zvanja. Ako je drugi par odnio štih bez bodova, isključi štiglju.</li>` : `
    <li>Troje igrača dijeli 162 boda. Upiši dva rezultata, uključujući nulu ako treba. Treći se računa automatski.</li>
    <li><strong>Zvanja.</strong> Bodove možeš dodavati više puta. Priznaju se samo igraču s barem jednim bodom iz igre.</li>
    <li><strong>Pad.</strong> Igrač koji je zvao aduta mora osvojiti više od polovice ukupnih bodova sa zvanjima. Ako ne uspije, dobiva nulu. Drugima ostaju njihovi bodovi.</li>
    <li><strong>Štiglja.</strong> Ako igrač koji je zvao osvoji svih 162, dobiva dodatnih 90 bodova i sva zvanja drugih igrača.</li>`;
  sheet('Bodovanje · '+game.mode,`<div class="copy"><ul>${modeRules}
    <li><strong>Cilj.</strong> Na kraju runde pobjeđuje ${hasTeams()?'par':'igrač'} s najviše bodova ako ima barem ${game.target}. Ako je na vrhu izjednačeno, igra se još jedna runda.</li>
    </ul></div>`,'<div class="action-row"><button data-action="close" class="quiet">Zatvori</button></div>','rules');
}
function installHelp() {
  sheet('Dodaj na početni zaslon',`<div class="copy">
    <p><strong>Na iPhoneu</strong></p><ol>
    <li>Otvori Bella Score u Safariju i dodirni <strong>Dijeli</strong>.</li>
    <li>Odaberi <strong>Dodaj na početni zaslon</strong>.</li>
    <li>Uključi <strong>Otvaranje kao web aplikacije</strong> i dodirni <strong>Dodaj</strong>.</li>
    </ol><p>Pokreni aplikaciju putem ikone dok imaš internet. Preglednik i aplikacija na početnom zaslonu mogu imati zasebne partije.</p>
    </div>`,'<div class="action-row"><button data-action="close" class="primary">U redu</button></div>','install');
}
function dateLabel(date) {
  return new Intl.DateTimeFormat('hr-HR',{year:'numeric', month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}).format(date);
}
function archiveInfo(g) {
  const scores = totals(g.rounds,g.players.length);
  const {lead,won} = standing(scores,g.target);
  return `<span class="line"><span>${dateLabel(g.date)}</span><span>${roundCount(g.rounds.length)}</span></span>
    <span class="history-mode">${g.mode}${g.target?' · do '+g.target:''}${won?`<span>${icon('crown')}<span class="cut" dir="auto">${esc(g.players[lead])}</span></span>`:''}</span>
    ${summary(g.players,scores)}`;
}
function history() {
  const content = game.archive.length ? `<div class="archive">${game.archive.map((g,i)=>
    `<button class="archive-item" data-index="${i}" data-action="past">${archiveInfo(g)}</button>`).join('')}</div>` :
    `<div class="history-empty">${icon('history')}<h3>Nema završenih partija</h3>
      <p>Kad odigraš zadnju rundu, u izborniku s tri točke odaberi <strong>Nova partija</strong>. Prethodna će se spremiti ovdje.</p></div>`;
  sheet('Povijest partija',content,game.rounds.length?`<div class="action-row"><button data-action="new" class="primary">${icon('new')}Nova partija</button></div>`:'','history');
}
function pastGame(index) {
  const g = game.archive[index];
  if (!g) return;
  sheet('Završena partija',`<div class="summary">${archiveInfo(g)}</div><h3 class="past-heading">Runde</h3>
    <div class="rounds past">${listRounds(g)}</div>
    <button class="history-delete" data-action="archive-delete" data-index="${index}">${icon('trash')}Obriši partiju</button>`,
    '<div class="action-row"><button class="quiet" data-action="history">Sve partije</button></div>','past');
}
function removeArchived(index) {
  const g = game.archive[index];
  if (!g) return;
  sheet('Obrisati partiju?',`<p class="copy">Ova će se partija trajno obrisati iz povijesti na uređaju.</p>
    <div class="summary" style="margin-top:16px">${archiveInfo(g)}</div>`,`<div class="action-row">
    <button class="quiet" data-action="past" data-index="${index}">Odustani</button>
    <button class="destructive" data-action="archive-remove" data-index="${index}">Obriši</button></div>`,'past-delete');
}

// A horizontal gesture only exposes the delete button. It never removes data.
let gesture = null;
let swipedAt = 0;
const list = $('#round-list');
function expose(row, open) {
  row.classList.toggle('exposed',open);
  const trash = row.previousElementSibling;
  trash.setAttribute('aria-hidden',String(!open));
  trash.tabIndex = open ? 0 : -1;
}
function hideSwipes(except=null) {
  $$('.round.exposed',list).forEach(row=>{if (row!==except) expose(row,false);});
}
list.addEventListener('pointerdown',event=>{
  const row = event.target.closest('button.round');
  if (!row || event.pointerType==='mouse' || !event.isPrimary) return;
  hideSwipes(row);
  gesture = {row,id:event.pointerId,x:event.clientX,y:event.clientY,open:row.classList.contains('exposed'),start:false};
});
list.addEventListener('pointermove',event=>{
  if (!gesture || event.pointerId !== gesture.id) return;
  const dx = event.clientX - gesture.x, dy = event.clientY - gesture.y;
  if (!gesture.start && Math.abs(dx)<9 && Math.abs(dy)<9) return;
  if (!gesture.start && Math.abs(dx)<Math.abs(dy)) {gesture=null;return;}
  if (!gesture.start) {
    gesture.start = true;
    gesture.row.setPointerCapture(event.pointerId);
    gesture.row.classList.add('dragging');
  }
  gesture.dx = dx;
  gesture.row.style.setProperty('--offset',Math.min(0,Math.max(-80,dx - (gesture.open?80:0)))+'px');
});
function finishGesture(event) {
  if (!gesture || event.pointerId !== gesture.id) return;
  const {row,open,dx,start}=gesture;
  if (start) {
    row.classList.remove('dragging');
    row.style.removeProperty('--offset');
    expose(row,event.type==='pointercancel'?open:(open?dx<26:dx< -28));
    swipedAt = Date.now();
  }
  gesture = null;
}
list.addEventListener('pointerup',finishGesture);
list.addEventListener('pointercancel',finishGesture);

document.addEventListener('click',event=>{
  const btn = event.target.closest('button[data-action]');
  if (!btn) { hideSwipes(); return; }
  const action = btn.dataset.action;
  const i = Number(btn.dataset.index);
  if (action==='edit-round' && Date.now()-swipedAt < 290) return;
  if (action==='edit-round' && btn.classList.contains('exposed')) {hideSwipes();return;}
  hideSwipes();
  switch (action) {
    case 'mode':
      if (btn.dataset.mode!==game.mode) commit(()=>switchMode(game,btn.dataset.mode));
      break;
    case 'target': {
      const target = Number(btn.dataset.target);
      if (TARGETS.includes(target) && target!==game.target) commit(()=>{game.target=target;});
      break;
    }
    case 'next-goal':
      nextTarget = Number(btn.dataset.target);
      $$('.new-targets button').forEach(el=>el.setAttribute('aria-pressed',String(el===btn)));
      break;
    case 'menu': showMenu();break;
    case 'history': history();break;
    case 'past': pastGame(i);break;
    case 'archive-delete': removeArchived(i);break;
    case 'archive-remove':
      commit(()=>game.archive.splice(i,1));history();break;
    case 'install': installHelp();break;
    case 'rules': rules();break;
    case 'new': newGame();break;
    case 'do-new':
      commit(()=>endGame(game,Date.now(),nextTarget),'Prethodna partija je spremljena.');
      window.scrollTo({top:0,behavior:'instant'});break;
    case 'keyboard-done':
      document.activeElement?.blur();
      break;
    case 'players':editPlayers();break;
    case 'close': closeSheet();break;
    case 'add': openRound();break;
    case 'edit-round': openRound(i);break;
    case 'remove-round': confirmDelete(i);break;
    case 'do-delete': commit(()=>game.rounds.splice(i,1),'Runda je obrisana.');break;
    case 'cancel-delete': if (draft) openRound(draft.index,draft);else closeSheet();break;
    case 'caller':
      draft.caller=i;refreshRound();break;
    case 'bonus':
      if (draft.declarations[i]+Number(btn.dataset.value)<10000000) draft.declarations[i]+=Number(btn.dataset.value);
      refreshRound();break;
    case 'clear-bonus': draft.declarations[i]=0;refreshRound();break;
  }
});
dialog.addEventListener('click',event=>{
  if (event.target!==dialog) return;
  const box=dialog.getBoundingClientRect();
  if (event.clientX<box.left || event.clientX>box.right || event.clientY<box.top || event.clientY>box.bottom) closeSheet();
});
dialog.addEventListener('cancel',event=>{
  event.preventDefault();
  if (draft && currentView==='delete') openRound(draft.index,draft);
  else closeSheet();
});
dialog.addEventListener('focusin',event=>{
  const el=event.target;
  if (el.tagName!=='INPUT') return;
  const previous = el.value;
  if (previous) requestAnimationFrame(()=>{if (el===document.activeElement && previous===el.value) el.select();});
});
dialog.addEventListener('click',event=>{
  if (!event.target.closest('input,label,button') && document.activeElement?.tagName==='INPUT') document.activeElement.blur();
});
function syncTabs() {
  if (!anotherTabChanged()) return;
  if (dialog.open) conflict=true;
  else reloadFromStorage();
}
window.addEventListener('storage',event=>{if(event.key===STORAGE_KEY || event.key===LEGACY_KEY || event.key===null)syncTabs();});
window.addEventListener('pageshow',syncTabs);
loadGame();
paint();
restoreDraft();

if ('serviceWorker' in navigator && window.isSecureContext) {
  window.addEventListener('load',async()=>{
    try {
      const registration = await navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'});
      await navigator.serviceWorker.ready;
      swReady = true;
      document.addEventListener('visibilitychange',()=>{
        if (document.visibilityState==='visible') registration.update().catch(()=>{});
      });
    } catch { swReady = false; }
  },{once:true});
}
