import { escape as esc } from '../copyright/credits.mjs';

const states = {
  active: 'Activos', excluded: 'Excluidos', archived: 'Archivo',
  trash: 'Papelera', deleted: 'Historial de eliminación'
};

function assetCard({ id, name, sha, bytes, state, type, preview, shape, changed }) {
  if (!/^[a-f0-9]{32}$/.test(id) || !/^[a-f0-9]{64}$/.test(sha) ||
      !Object.hasOwn(states, state) || !Number.isSafeInteger(bytes) || bytes < 0)
    throw Error('Invalid management record');
  const media = type === 'video' ? 'Vídeo' : 'Foto';
  const date = changed && state !== 'active'
    ? new Date(changed * 1000).toLocaleString('es-ES', { timeZone: 'Atlantic/Canary' }) : '';
  const image = preview && ['active','excluded'].includes(state)
    ? `<img src="/library/${sha}.thumb.webp" loading="lazy" decoding="async" alt="">`
    : `<span class="placeholder">${states[state]}</span>`;
  return `<li data-state="${state}" data-type="${media === 'Foto' ? 'photo' : 'video'}" data-bytes="${bytes}" hidden>
    <label>
      <span class="frame">${image}<span class="badge">${media}</span>
      ${state === 'deleted' ? '' : `<input type="checkbox" class="pick" value="${id}" aria-label="Seleccionar ${esc(name)}">`}
      </span>
      <bdi>${esc(name)}</bdi>
      <span class="meta"><span class="weight"></span>${shape ? ' · ' + esc(shape) : ''}</span>
      ${date ? `<span class="meta">${esc(date)}</span>` : ''}
    </label>
    <details><summary>SHA-256</summary><code>${sha}</code></details>
  </li>`;
}

// Runs in the nonce-protected page. All records and tokens are escaped HTML attributes or text.
function manage() {
  const byId = id => document.getElementById(id);
  const state = byId('state'), kind = byId('kind'), search = byId('search');
  const all = byId('all'), dock = byId('dock'), notice = byId('notice');
  const dialog = byId('confirm'), accept = byId('accept'), cancel = byId('cancel'), phrase = byId('phrase');
  const buttons = Array.from(document.querySelectorAll('button[data-action]'));
  const cards = Array.from(document.querySelectorAll('#grid > li'), node => ({
    node, pick:node.querySelector('.pick'), bytes:Number(node.dataset.bytes),
    name:node.querySelector('bdi').textContent, sha:node.querySelector('code').textContent
  }));
  const allowed = {
    active:['exclude','archive','trash'], excluded:['restore','archive','trash'],
    archived:['restore','trash'], trash:['restore','prepare'], deleted:[]
  };
  const hints = {
    active:'Los archivos activos siguen sujetos a revisión editorial y de derechos.',
    excluded:'Se conservan en la biblioteca con la publicación bloqueada.',
    archived:'Los originales permanecen en su carpeta y quedan fuera de la biblioteca activa.',
    trash:'Los originales están en la papelera privada. No hay vaciado automático.',
    deleted:'Registro de eliminaciones definitivas. Estas piezas no se pueden restaurar.'
  };
  const explanations = {
    exclude:'Se bloqueará la publicación de estas piezas y se conservarán sus originales.',
    archive:'Estas piezas saldrán de la biblioteca activa. Podrás restaurarlas desde Archivo.',
    trash:'Los originales pasarán a la papelera privada. Podrás restaurarlos desde allí.',
    restore:'Las piezas volverán al estado anterior. Sus permisos de publicación seguirán sujetos a revisión.',
    prepare:'Vas a solicitar la eliminación definitiva de estos originales. Revisa la lista antes de continuar.',
    delete:'Esta acción es irreversible. Los originales seleccionados se eliminarán definitivamente.'
  };
  const units = ['B','KB','MB','GB','TB'];
  function size(bytes) {
    const n = Math.min(units.length-1, Math.floor(Math.log10(Math.max(1,bytes))/3));
    return (bytes / (1000 ** n)).toLocaleString('es-ES',{maximumFractionDigits:2})+' '+units[n];
  }
  const total = list => list.reduce((sum,c) => sum + c.bytes, 0);
  let visible = [], selected = [], pending = null, busy = false;

  function update() {
    selected = visible.filter(c=>c.pick?.checked);
    const n = selected.length;
    all.checked = n > 0 && n === visible.length;
    all.indeterminate = n > 0 && !all.checked;
    byId('count').textContent = String(n);
    byId('unit').textContent = n === 1 ? 'archivo' : 'archivos';
    byId('size').textContent = size(total(selected));
    byId('size').title = total(selected).toLocaleString('es-ES')+' bytes';
    byId('clear').disabled = n === 0;
    for (const button of buttons) {
      button.hidden = !allowed[state.value].includes(button.dataset.action);
      button.disabled = !n;
    }
  }

  function filter() {
    const query = search.value.trim().toLocaleLowerCase('es');
    const historyOnly = state.value === 'deleted';
    visible = [];
    for (const c of cards) {
      const match = c.node.dataset.state === state.value && (!kind.value || kind.value === c.node.dataset.type) &&
        (c.name.toLocaleLowerCase('es').includes(query) || c.sha.includes(query));
      c.node.hidden = !match;
      if (c.pick) c.pick.checked = false;
      if (match) visible.push(c);
    }
    byId('result').textContent = visible.length+' '+(visible.length === 1 ? 'pieza' : 'piezas')+' · '+size(total(visible));
    all.disabled = visible.length === 0;
    byId('toggle').hidden = dock.hidden = historyOnly;
    byId('empty').hidden = visible.length !== 0;
    byId('hint').textContent = hints[state.value];
    update();
  }

  function toggle(checked) {
    for (const c of visible) if (c.pick) c.pick.checked = checked;
    update();
  }

  function stage(action, title) {
    byId('title').textContent = title;
    byId('detail').textContent = explanations[action];
    byId('step').textContent = action === 'prepare' ? 'Paso 1 de 2' : action === 'delete' ? 'Paso 2 de 2' : 'Confirmar operación';
    byId('verify').hidden = action !== 'delete';
    phrase.value = '';
    accept.textContent = action === 'prepare' ? 'Continuar' : title;
    accept.disabled = action === 'delete';
    accept.classList.toggle('danger', ['delete','prepare','trash'].includes(action));
  }

  function open(button) {
    if (!selected.length || dialog.open || busy) return;
    pending = {action:button.dataset.action,ids:selected.map(c=>c.pick.value),csrf:byId('csrf').value};
    byId('names').replaceChildren(...selected.map(c=>{
      const item = document.createElement('li');
      item.textContent = c.name;
      return item;
    }));
    byId('summary').textContent = selected.length+' '+byId('unit').textContent+' · '+size(total(selected));
    byId('problem').textContent = '';
    stage(pending.action,button.textContent);
    dialog.showModal();
    cancel.focus();
  }

  async function submit() {
    if (busy || !pending || accept.disabled) return;
    if (pending.action === 'delete') {
      if (!phrase.value || phrase.value !== byId('expected').textContent) return;
      pending.phrase = phrase.value;
    }
    busy = cancel.disabled = accept.disabled = true;
    byId('problem').textContent = 'Procesando…';
    try {
      const response = await fetch('/library/manage',{
        method:'POST', credentials:'same-origin', redirect:'error',
        headers:{'Content-Type':'application/json'},body:JSON.stringify(pending)
      });
      const result = await response.json();
      if (!response.ok || result.ok !== true) throw new Error(result.message || 'No se pudo completar la operación.');
      if (pending.action === 'prepare') {
        if (!result.challenge || !result.phrase) throw new Error('No se pudo confirmar la solicitud.');
        pending.action = 'delete';
        pending.challenge = result.challenge;
        byId('expected').textContent = result.phrase;
        stage('delete','Eliminar definitivamente');
        busy = cancel.disabled = false;
        byId('problem').textContent = '';
        phrase.focus();
        return;
      }
      location.reload();
    } catch (error) {
      // The server might already have applied a mutation. Never replay a destructive request.
      busy = cancel.disabled = false;
      pending = null;
      dialog.close();
      notice.textContent = 'No se pudo confirmar el resultado. '+(error instanceof TypeError || error instanceof SyntaxError
        ? 'Comprueba tu conexión.' : error.message)+' Actualiza la lista antes de reintentar.';
      byId('alert').hidden = false;
      byId('refresh').focus();
      toggle(false);
    }
  }

  for (const c of cards) c.node.querySelector('.weight').textContent = size(c.bytes);
  const section = location.hash.slice(1);
  if (Object.hasOwn(allowed,section)) state.value = section;
  state.addEventListener('change',()=>{
    history.replaceState(null,'','#'+state.value);
    filter();
  });
  kind.addEventListener('change',filter);
  search.addEventListener('input',filter);
  all.addEventListener('change',()=>toggle(all.checked));
  byId('clear').addEventListener('click',()=>toggle(false));
  byId('grid').addEventListener('change',update);
  for (const button of buttons) button.addEventListener('click',()=>open(button));
  phrase.addEventListener('input',()=>{
    accept.disabled = busy || !phrase.value || phrase.value !== byId('expected').textContent;
  });
  accept.addEventListener('click',submit);
  cancel.addEventListener('click',()=>dialog.close());
  dialog.addEventListener('cancel',e=>{ if (busy) e.preventDefault(); });
  dialog.addEventListener('close',()=>{ pending = null; phrase.value = ''; });
  byId('refresh').addEventListener('click',()=>location.reload());
  window.addEventListener('pageshow',event=>{ if(event.persisted) location.reload(); });
  filter();
}

const styles = `
@font-face{font-family:"Cormorant Garamond";src:url(/library/fonts/cormorant.woff2) format("woff2");font-display:swap}
@font-face{font-family:"DM Sans";src:url(/library/fonts/dm.woff2) format("woff2");font-display:swap}
:root{color-scheme:dark;--gold:#C9AA8B;--copper:#C79B7B;--ivory:#EEE9E1;--cream:#F1EEE8;--brown:#171411;--ink:#0B0A09;--muted:#AEB8C4;--line:#c9aa8b40}
*{box-sizing:border-box}
[hidden]{display:none!important}
body{margin:0;background:#080808;color:var(--ivory);font:16px/1.45 "DM Sans",Arial,sans-serif}
main,#bar{width:min(1440px,92%);margin:auto}
main{padding-bottom:32px}
header,.split,#bar,.tools,.brand,.filters,.choices,.selection{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
header,.split,#bar{justify-content:space-between}
header{padding:18px 0;border-bottom:1px solid var(--line)}
.brand,.eyebrow{font-size:.72rem;letter-spacing:.16em;text-transform:uppercase;color:var(--gold)}
.brand strong{font:500 2rem/1 "Cormorant Garamond",Georgia,serif;color:var(--cream);letter-spacing:-.04em}
a{color:var(--gold);padding:11px 0;text-underline-offset:5px}
h1,h2{font:400 clamp(3.1rem,7vw,6.8rem)/.98 "Cormorant Garamond",Georgia,serif;letter-spacing:-.046em}
h1{margin:.48em 0 .32em}
h1 em{color:var(--gold)}
p{color:var(--muted);margin:10px 0}
input,select,button{font:inherit;color:inherit;min-width:0;max-width:100%;margin:0}
select,input:not([type=checkbox]),button{border:1px solid var(--line);border-radius:8px;min-height:46px;padding:10px 14px;background:var(--brown)}
select,button,summary,input[type=checkbox],#toggle,label:has(.pick){cursor:pointer;touch-action:manipulation}
button{color:var(--cream);border-color:#c9aa8b66}
button:disabled{opacity:.42;cursor:default}
button:not(:disabled):hover,select:hover{border-color:var(--gold)}
button.primary{color:#080808;background:var(--gold)}
button.danger{color:var(--cream);border-color:var(--copper);background:#492720}
:focus-visible{outline:3px solid var(--copper);outline-offset:3px}
#search{flex:1 1 270px;background:var(--ink)}
#search::placeholder{color:var(--muted)}
.filters select{flex:1 1 170px}
#hint{font-size:.9rem;min-height:1.45em}
.split{border-top:1px solid var(--line);padding:10px 0;gap:6px;min-height:65px}
input[type=checkbox]{width:24px;height:24px;accent-color:var(--gold);flex-shrink:0}
#toggle{display:flex;gap:10px;align-items:center;min-height:44px}
#result,.meta,summary,code{font-size:.85rem;color:var(--muted)}
#grid{list-style:none;padding:0;margin:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,236px),1fr));gap:18px}
#grid li{min-width:0;background:var(--ink);border:1px solid var(--line);border-radius:10px;overflow-wrap:anywhere;scroll-margin-block:20px 200px}
#grid li:has(:checked){background:var(--brown);border-color:var(--gold);box-shadow:0 0 0 1px var(--gold)}
#grid label,.meta,bdi{display:block}
.frame{display:grid;place-items:center;position:relative;background:var(--brown);aspect-ratio:4/3;border-radius:9px 9px 0 0;overflow:hidden}
.frame img{width:100%;height:100%;object-fit:contain;position:absolute;inset:0}
.placeholder{font:1.55rem/1 "Cormorant Garamond",Georgia,serif;color:var(--gold);padding:16px;text-align:center}
.badge,.pick{position:absolute;background:#080808de;box-shadow:0 0 0 4px #080808de;border-radius:4px}
.badge{bottom:12px;left:14px;font-size:.73rem;letter-spacing:.07em;color:var(--cream);padding:0 4px}
.pick{top:14px;right:14px}
bdi{padding:12px 12px 4px;font-size:.97rem}
.meta,details{padding:0 12px}
summary{padding:12px 0;min-height:44px}
code{display:block;margin-bottom:12px}
#empty{text-align:center;padding:40px 0}
#dock{position:sticky;bottom:0;background:var(--ink);border-top:1px solid var(--line);padding:14px 0 calc(14px + env(safe-area-inset-bottom))}
#bar{gap:10px}
.selection{gap:7px;line-height:1.25}
#count,#size{font-weight:600;color:var(--gold)}
#clear{color:var(--muted);border:0;background:none;text-decoration:underline;text-underline-offset:4px}
#alert{border:1px solid var(--copper);padding:12px;margin:12px 0;overflow-wrap:anywhere}
dialog{background:var(--brown);color:var(--cream);border:1px solid var(--line);border-radius:14px;width:min(92%,540px);max-height:88vh;max-height:88dvh;overflow:auto;padding:clamp(16px,4vw,32px)}
dialog::backdrop{background:#080808db}
dialog h2{margin:.3em 0;font-size:clamp(2rem,6vw,3rem)}
#names{list-style:none;margin:12px 0;overflow:auto;max-height:20vh;padding:8px;background:var(--ink);overflow-wrap:anywhere;color:var(--ivory);font-size:.88rem}
#names li{unicode-bidi:plaintext}
#names li+li{border-top:1px solid var(--line);padding-top:6px;margin-top:6px}
#verify{display:block;margin-top:12px}
#expected{color:var(--gold);user-select:text}
#phrase{display:block;width:100%;margin-top:8px;background:var(--ink)}
.choices{justify-content:flex-end}
@media(max-width:670px){
 header{padding:10px 0;gap:4px}.brand{gap:7px;font-size:.62rem}.brand strong{font-size:1.6rem}
 .filters,.tools{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;width:100%}
 #search{grid-column:span 2;width:100%}
 select{width:100%;padding-inline:6px}
 #grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
 .frame{aspect-ratio:1/1}
 .tools button:last-child:nth-child(odd),.tools button:only-child{grid-column:1/-1}
 .tools button{padding:9px 5px;font-size:.9rem;line-height:1.2}
 #bar{gap:4px}
 #dock{padding:3px 0 calc(8px + env(safe-area-inset-bottom))}
 .selection{font-size:.92rem;width:100%}
 #clear{padding-inline:6px;margin-left:auto}
 .meta,details,bdi{font-size:.85rem;padding-inline:8px}
 .placeholder{font-size:1.3rem}
 #result{margin-left:auto}
}
@media(max-height:520px){#dock{position:static}}
@media(max-width:330px){#grid,.filters{grid-template-columns:1fr}#search{grid-column:1}}
`;

export function renderManagement({ rows, csrf, nonce }) {
  const options = Object.entries(states).map(([state,label])=>
    `<option value="${state}">${label} (${rows.filter(r=>r.state===state).length})</option>`).join('');
  return `<!doctype html><html lang="es"><head><meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Gestión de archivos · TBC Our Company</title><style nonce="${esc(nonce)}">${styles}</style></head>
  <body><main>
    <header><span class="brand"><strong>TBC</strong> Our Company</span><a href="/library">← Biblioteca privada</a></header>
    <h1>Gestión de <em>archivos</em></h1>
    <noscript>Activa JavaScript para gestionar los archivos.</noscript>
    <div id="alert" role="alert" hidden><p id="notice"></p><button id="refresh">Actualizar lista</button></div>
    <div class="filters">
      <input id="search" type="search" autocomplete="off" placeholder="Buscar por nombre o SHA-256" aria-label="Buscar por nombre o SHA-256">
      <select id="state" aria-label="Estado">${options}</select>
      <select id="kind" aria-label="Tipo"><option value="">Todos los tipos</option><option value="photo">Fotografías</option><option value="video">Vídeos</option></select>
    </div>
    <p id="hint"></p>
    <div class="split"><label id="toggle"><input id="all" type="checkbox">Seleccionar visibles</label><span id="result" role="status"></span></div>
    <ul id="grid">${rows.map(assetCard).join('')}</ul><p id="empty" hidden>No hay archivos en esta vista.</p>
  </main>
  <footer id="dock"><div id="bar">
    <div class="selection"><span role="status" aria-atomic="true"><span id="count">0</span> <span id="unit">archivos</span> · <span id="size">0 B</span></span><button id="clear" disabled>Limpiar</button></div>
    <div class="tools">
      <button data-action="restore" class="primary" hidden>Restaurar</button>
      <button data-action="exclude" disabled>Excluir de publicación</button>
      <button data-action="archive" disabled>Archivar</button>
      <button data-action="trash" disabled>Mover a papelera</button>
      <button data-action="prepare" class="danger" hidden>Eliminar definitivamente</button>
    </div>
  </div></footer>
  <input id="csrf" type="hidden" value="${esc(csrf)}">
  <dialog id="confirm" aria-labelledby="title" aria-describedby="detail summary">
    <span class="eyebrow" id="step"></span><h2 id="title"></h2>
    <p id="detail"></p><strong id="summary"></strong><ul id="names" tabindex="0"></ul>
    <label id="verify" hidden>Escribe <strong id="expected"></strong> para confirmar
      <input id="phrase" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false">
    </label>
    <p id="problem" role="status"></p><div class="choices"><button id="cancel" autofocus>Cancelar</button><button class="primary" id="accept">Continuar</button></div>
  </dialog>
  <script nonce="${esc(nonce)}">(${manage.toString()})();</script></body></html>`;
}
