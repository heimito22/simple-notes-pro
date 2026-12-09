// Simple Notes Pro — Desktop: orquestrador fino (domínios em notas.js/tarefas.js/config.js)
document.addEventListener('DOMContentLoaded', function () {
var S = window.snDesktop;
if (!S) { document.body.innerHTML='<div style="padding:40px;color:#fff">'+(window.I18N?window.I18N.T('Erro: preload não carregou.'):'Erro: preload não carregou.')+'</div>'; return; }
var $ = function(s){ return document.querySelector(s); };
var shell=$('#shell'), mainNotas=$('#mainNotas'), painelTarefas=$('#painelTarefas'), painelConfig=$('#painelConfig'), painelIA=$('#painelIA');
var grid=$('#grid'); if(!grid){ console.error('DOM incompleto'); return; }

var store={ notas:[], listas:[], pastas:[], tarefas:[], chaveIA:'', config:null };
var config=null;
var view='todas', pastaAtiva=null, query='';
var saveTimer=null, syncTimer=null;
var iaHistorico=[];

function uid(){ return Math.random().toString(36).slice(2,10); }
function locale(){ var l=(window.I18N&&window.I18N.idiomaAtual)?window.I18N.idiomaAtual():'pt'; return l==='en'?'en-US':(l==='es'?'es-ES':'pt-BR'); }
function hoje(){ return new Date().toLocaleDateString(locale()); }
function toast(msg, ms){ var t=$('#toast'); if(!t) return; t.textContent=msg; t.classList.add('show'); setTimeout(function(){ t.classList.remove('show'); }, ms||2200); if(window.Movimento) window.Movimento.toast('#toast'); }
function esc(s){ return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }

var btnMin=$('#btnMin'), btnMax=$('#btnMax'), btnFechar=$('#btnFechar');
if(btnMin) btnMin.onclick=function(){ S.minimizar(); };
if(btnMax) btnMax.onclick=function(){ S.maximizar(); };
if(btnFechar) btnFechar.onclick=function(){ S.fechar(); };

function aplicarTema(){ var dark=!config || config.temaEscuro!==false; document.documentElement.setAttribute('data-tema', dark?'dark':'light'); try{ if(window.LiquidGlass) window.LiquidGlass.aplicar(!!(config && config.liquidGlass)); }catch(e){} }

function showView(v){
  if(v==='tarefas'){ hideAll(); if(painelTarefas) painelTarefas.style.display='flex'; if(window.Movimento) window.Movimento.viewIn('#painelTarefas'); }
  else if(v==='config'){ hideAll(); if(painelConfig) painelConfig.style.display='flex'; if(window.Movimento) window.Movimento.viewIn('#painelConfig'); }
  else if(v==='ia'){ hideAll(); if(painelIA) painelIA.style.display='flex'; if(window.Movimento) window.Movimento.viewIn('#painelIA'); }
  else { hideAllNotas(); }
}
function hideAll(){
  if(mainNotas) mainNotas.style.display='none';
  if(painelTarefas) painelTarefas.style.display='none';
  if(painelConfig) painelConfig.style.display='none';
  if(painelIA) painelIA.style.display='none';
  var ed=$('#editor'); if(ed) ed.style.display='none';
  if(shell) shell.classList.remove('editor-aberto');
}
function hideAllNotas(){
  if(mainNotas) mainNotas.style.display='flex';
  if(painelTarefas) painelTarefas.style.display='none';
  if(painelConfig) painelConfig.style.display='none';
  if(painelIA) painelIA.style.display='none';
}

// --- Modais que substituem prompt() bloqueado no Electron ---
var pastaEmGestao=null, idsMoverPendentes=null, idsApagarPendentes=null, cbApagarPos=null;
function abrirModalNovaPasta(){
  var ov=document.getElementById('modalPasta'); if(!ov) return;
  pastaEmGestao=null;
  document.getElementById('modalPastaTitulo').textContent=T('Nova pasta');
  document.getElementById('modalPastaSub').textContent=T('Digite o nome da nova pasta');
  var inp=document.getElementById('modalPastaInput'); inp.value='';
  document.getElementById('modalPastaAcoesExtras').style.display='none';
  document.getElementById('modalPastaOk').textContent=T('Criar');
  ov.style.display='flex'; setTimeout(function(){ inp.focus(); }, 50);
  if(window.Movimento) window.Movimento.modalIn('.modal-card');
}
function abrirGerirPasta(pasta){
  var ov=document.getElementById('modalPasta'); if(!ov) return;
  pastaEmGestao=pasta;
  document.getElementById('modalPastaTitulo').textContent=T('Gerenciar pasta');
  document.getElementById('modalPastaSub').textContent=T('Renomeie a pasta ou exclua (notas voltam para Todas)');
  var inp=document.getElementById('modalPastaInput'); inp.value=pasta.nome;
  document.getElementById('modalPastaAcoesExtras').style.display='flex';
  document.getElementById('modalPastaOk').textContent=T('Salvar nome');
  ov.style.display='flex'; setTimeout(function(){ inp.focus(); inp.select(); }, 50);
}
function fecharModalPasta(){ var ov=document.getElementById('modalPasta'); if(ov) ov.style.display='none'; }
function confirmarModalPasta(){
  var nome=(document.getElementById('modalPastaInput').value||'').trim();
  if(!nome){ toast(T('Digite um nome')); return; }
  if(pastaEmGestao){
    pastaEmGestao.nome=nome; salvarLocal(); renderNotas(); toast(T('Pasta renomeada'));
  } else {
    store.pastas.push({ id: uid(), nome: nome }); salvarLocal(); renderNotas(); toast(T('Pasta criada'));
  }
  fecharModalPasta();
}
function excluirPastaEmGestao(){
  if(!pastaEmGestao) return;
  var nome=pastaEmGestao.nome, id=pastaEmGestao.id;
  fecharModalPasta();
  // confirmação simples (confirm nativo funciona no renderer, mas usamos modal para ser consistente)
  var ok = window.confirm ? confirm(Tf('Excluir pasta "{nome}"? Notas voltam para Todas.', { nome: nome })) : true;
  if(!ok) return;
  // Tombstone da PASTA: sem isso o celular recria a pasta a cada pull (o merge
  // a vê como "só-local"). Também tomba o detach — remoto sem pastaId vence.
  // À prova de relógio: sempre posterior à versão da pasta que este PC viu.
  var pastaViva=(store.pastas||[]).find(function(x){return String(x.id)===String(id);});
  if(window.Tombstones) window.Tombstones.tombarItem(id, pastaViva);
  store.pastas=store.pastas.filter(function(x){return x.id!==id;});
  (store.notas||[]).forEach(function(n){ if(n.pastaId===id) delete n.pastaId; });
  (store.listas||[]).forEach(function(l){ if(l.pastaId===id) delete l.pastaId; });
  if(pastaAtiva===id){ pastaAtiva=null; view='todas'; var tv=document.getElementById('tituloView'); if(tv) tv.textContent=T('Todas'); document.querySelectorAll('.nav-item').forEach(function(x){x.classList.toggle('ativo', x.dataset.view==='todas');}); }
  salvarLocal(); renderNotas(); toast(T('Pasta excluída'));
}
function abrirModalMover(idsSet){
  idsMoverPendentes=new Set(idsSet);
  var ov=document.getElementById('modalMover'); if(!ov) return;
  var sub=document.getElementById('modalMoverSub');
  sub.textContent=Tf('Mover {n} item(ns) para:', { n: idsMoverPendentes.size });
  var sel=document.getElementById('modalMoverSelect');
  var html='<option value="">'+esc(T('Sem pasta (Todas)'))+'</option>';
  (store.pastas||[]).forEach(function(p){ html+='<option value="'+p.id+'">'+esc(p.nome)+'</option>'; });
  sel.innerHTML=html;
  ov.style.display='flex';
  if(window.Movimento) window.Movimento.modalIn('.modal-card');
}
function fecharModalMover(){ var ov=document.getElementById('modalMover'); if(ov) ov.style.display='none'; idsMoverPendentes=null; }
function confirmarModalMover(){
  if(!idsMoverPendentes) return;
  var pastaId=document.getElementById('modalMoverSelect').value || undefined;
  var ids=new Set(idsMoverPendentes);
  (store.notas||[]).forEach(function(n){ if(ids.has(n.id)) n.pastaId=pastaId; });
  (store.listas||[]).forEach(function(l){ if(ids.has(l.id)) l.pastaId=pastaId; });
  fecharModalMover();
  try{ if(window.snNotas) window.snNotas.limparSelecao(ctx); }catch(e){}
  salvarLocal(); renderNotas(); toast(T('Movidos'));
}
function abrirModalApagarSelecionados(idsSet, cbPos){
  idsApagarPendentes=new Set(idsSet); cbApagarPos=cbPos||null;
  var ov2=document.getElementById('modalApagarSimples'); if(!ov2) return;
  var T=window.I18N?window.I18N.T:function(s){return s;};
  document.getElementById('modalApagarSimplesMsg').textContent=T('Apagar')+' '+idsApagarPendentes.size+' item(ns)? Esta ação não pode ser desfeita.';
  ov2.style.display='flex';
}
function fecharModalApagarSimples(){ var ov=document.getElementById('modalApagarSimples'); if(ov) ov.style.display='none'; }
function confirmarModalApagarSimples(){
  var pend=idsApagarPendentes; var cb=cbApagarPos;
  fecharModalApagarSimples();
  if(!pend) return;
  var ids=new Set(pend);
  // tombstones: a exclusão viaja no backup e o celular obedece (não ressuscita).
  // À prova de relógio: o tombstone é posterior à versão do item que o PC viu.
  if(window.Tombstones){ pend.forEach(function(id){
    var it=(store.notas||[]).find(function(n){return String(n.id)===id;})||(store.listas||[]).find(function(l){return String(l.id)===id;});
    window.Tombstones.tombarItem(id, it);
  }); }
  store.notas=(store.notas||[]).filter(function(n){return !ids.has(n.id);});
  store.listas=(store.listas||[]).filter(function(l){return !ids.has(l.id);});
  idsApagarPendentes=null; cbApagarPos=null;
  try{ if(window.snNotas) window.snNotas.limparSelecao(ctx); }catch(e){}
  salvarLocal(); renderNotas();
  toast(window.I18N?window.I18N.T(T('Excluir')):T('Apagados'));
  if(cb) try{ cb(); }catch(e){}
}
var mAsOv=document.getElementById('modalApagarSimples');
var mAsOk=document.getElementById('modalApagarSimplesOk');
var mAsCancel=document.getElementById('modalApagarSimplesCancelar');
if(mAsOk) mAsOk.addEventListener('click', confirmarModalApagarSimples);
if(mAsCancel) mAsCancel.addEventListener('click', fecharModalApagarSimples);
if(mAsOv) mAsOv.addEventListener('click', function(e){ if(e.target===mAsOv) fecharModalApagarSimples(); });
function abrirModalApagarTudo(){
  var ov=document.getElementById('modalApagar'); if(!ov) return;
  idsApagarPendentes=null; cbApagarPos=null;
  S.googleUsuario().then(function(u){
    var msg=u && u.email ? Tf('Apagar TUDO do PC e da nuvem ({email})? Notas, listas e tarefas serão perdidas. Digite APAGAR para confirmar.', { email: u.email }) : T('Apagar TUDO deste PC (local apenas). Digite APAGAR para confirmar.');
    document.getElementById('modalApagarMsg').textContent=msg;
    document.getElementById('modalApagarInput').value='';
    ov.style.display='flex';
    setTimeout(function(){ var inp=document.getElementById('modalApagarInput'); if(inp) inp.focus(); }, 50);
  }).catch(function(){
    document.getElementById('modalApagarMsg').textContent=T('Apagar TUDO deste PC? Digite APAGAR para confirmar.');
    document.getElementById('modalApagarInput').value='';
    ov.style.display='flex';
    if(window.Movimento) window.Movimento.modalIn('.modal-card');
  });
}
function fecharModalApagar(){ var ov=document.getElementById('modalApagar'); if(ov) ov.style.display='none'; }
function confirmarModalApagar(){
  var v=(document.getElementById('modalApagarInput').value||'').trim().toUpperCase();
  if(v!=='APAGAR'){ toast(T('Digite APAGAR para confirmar')); return; }
  var pend=idsApagarPendentes;
  var cb=cbApagarPos;
  fecharModalApagar();
  if(pend){
    var ids=new Set(pend);
    // tombstones: exclusão viaja no backup (caminho "APAGAR" digitado).
    // À prova de relógio: sempre posterior à versão do item que o PC viu.
    if(window.Tombstones){ pend.forEach(function(id){
      var it=(store.notas||[]).find(function(n){return String(n.id)===id;})||(store.listas||[]).find(function(l){return String(l.id)===id;});
      window.Tombstones.tombarItem(id, it);
    }); }
    store.notas=(store.notas||[]).filter(function(n){return !ids.has(n.id);});
    store.listas=(store.listas||[]).filter(function(l){return !ids.has(l.id);});
    idsApagarPendentes=null; cbApagarPos=null;
    try{ if(window.snNotas) window.snNotas.limparSelecao(ctx); }catch(e){}
    salvarLocal(); renderNotas();
    toast(T('Apagados'));
    if(cb) try{ cb(); }catch(e){}
    return;
  }
  // apagar tudo
  executarApagarTudo();
}

var ctx={
  get store(){ return store; }, set store(v){ store=v; },
  get config(){ return config; }, set config(v){ config=v; },
  get view(){ return view; }, set view(v){ view=v; },
  get pastaAtiva(){ return pastaAtiva; }, set pastaAtiva(v){ pastaAtiva=v; },
  get query(){ return query; }, set query(v){ query=v; },
  get modoVista(){ return modoVista; },
  $, esc: esc, toast: toast, uid: uid, hoje: hoje, S: S, aplicarTema: aplicarTema,
  salvarLocal: salvarLocal, scheduleSave: scheduleSave, salvarConfigPatch: salvarConfigPatch, showView: showView,
  abrirGerirPasta: abrirGerirPasta, abrirMoverSelecionados: abrirModalMover, abrirModalApagarSelecionados: abrirModalApagarSelecionados,
  TagsSync: window.TagsSync,
  refreshConta: function(){ return refreshConta(); }
};

var ultimoPushAt=0, autoPollTimer=null, syncPullEmAndamento=false, haMudancasLocais=false;
/**
 * Gravação local = a ÚNICA porta de saída das alterações do PC. Antes de
 * gravar, carimba `dataModificacao` nos itens que realmente mudaram (comparando
 * com o último estado conhecido): é esse carimbo que faz o merge decidir por
 * item quem é o mais novo, em vez de aceitar cegamente o backup da nuvem.
 */
function salvarLocal(){
  try{ if(window.Merge) window.Merge.carimbarAlterados(store); }catch(e){}
  var payload={ notas: store.notas, listas: store.listas, pastas: store.pastas, tarefas: store.tarefas, chaveIA: '', config: (function(c){ if(!c) return c; var o={}; for(var k in c) if(k!=='chaveIA') o[k]=c[k]; return o; })(config) };
  S.storeSalvar(payload).catch(function(){});
  ultimoPushAt=Date.now();
  haMudancasLocais=true;
  clearTimeout(syncTimer); syncTimer=setTimeout(syncEnviar, 350);
}
function scheduleSave(){ clearTimeout(saveTimer); saveTimer=setTimeout(salvarLocal, 350); }
/** Salva local E sobe para a nuvem na hora — sem esperar o debounce de digitação. */
function salvarEAgora(){ salvarLocal(); clearTimeout(syncTimer); syncEnviar(); }
/** Item pelo id NO MOMENTO do clique: um pull pode ter trocado os objetos. */
function alvoAtual(id){ var t=[].concat(store.notas||[], store.listas||[]); for(var i=0;i<t.length;i++){ if(t[i] && t[i].id===id) return t[i]; } return null; }
async function salvarConfigPatch(patch){
  config=Object.assign({}, config, patch);
  try{ await S.configSalvar(patch); }catch(e){}
  if(patch.temaEscuro!==undefined) aplicarTema();
  ctx.config=config;
  salvarLocal();
}

// ---------- View mode (notes: grade | lista | graph) ----------
var modoVista = 'grade'; // 'grade' | 'lista' | 'graph'
try { var mv = localStorage.getItem('sn_modo_vista'); if(mv==='grade'||mv==='lista'||mv==='graph') modoVista = mv; } catch(e){}

function aplicarModoVista(){
  var g=$('#grid'), gw=$('#graphWrap'), vt=$('#vistaToggle');
  var bGrid=$('#btnGrid'), bLista=$('#btnLista'), bGraph=$('#btnGraph');
  if(vt) vt.style.display = (view==='todas'||view==='fixadas'||view==='pasta') ? '' : 'none';
  var showGraph = (modoVista==='graph' && (view==='todas'||view==='fixadas'||view==='pasta'));
  if(g){
    g.style.display = showGraph ? 'none' : '';
    if(modoVista==='lista') g.classList.add('lista'); else g.classList.remove('lista');
  }
  if(gw) gw.style.display = showGraph ? '' : 'none';
  if(bGrid){ bGrid.classList.toggle('ativo', modoVista==='grade'); bGrid.setAttribute('aria-pressed', modoVista==='grade'?'true':'false'); }
  if(bLista){ bLista.classList.toggle('ativo', modoVista==='lista'); bLista.setAttribute('aria-pressed', modoVista==='lista'?'true':'false'); }
  if(bGraph){ bGraph.classList.toggle('ativo', modoVista==='graph'); bGraph.setAttribute('aria-pressed', modoVista==='graph'?'true':'false'); }
}

function setModoVista(m){
  modoVista = m;
  try { localStorage.setItem('sn_modo_vista', m); } catch(e){}
  aplicarModoVista();
  renderNotas();
}

function renderNotas(){
  aplicarModoVista();
  // Sempre renderiza a UI de notas (liga filtros/seleção/pastas) para o toolbar funcionar nos dois modos.
  if(window.snNotas) window.snNotas.render(ctx); // notas.render() também atualiza o grafo quando ativo
  else if(modoVista==='graph') renderGraphView(); // fallback
}
function renderGraphView(){ if(window.snGraph) window.snGraph.render(ctx); }
function renderTarefas(){ if(window.snTarefas) window.snTarefas.render(ctx); }
function renderConfig(){ if(window.snConfig) window.snConfig.render(ctx); }

async function reagendarTarefas(){
  if(window.snTarefas && window.snTarefas.reagendarTodas) return window.snTarefas.reagendarTodas(ctx);
  var fn = window.proximoDisparo || function(){return null;};
  for(var i=0;i<(store.tarefas||[]).length;i++){
    var tt=store.tarefas[i];
    if(tt.concluida){ try{ await S.alarme.cancelar(tt.id);}catch(e){} continue; }
    var q=fn(tt.recorrencia, tt.horario); if(!q) continue;
    try{ await S.alarme.agendar(tt.id, tt.titulo, q, tt.recorrencia, tt.horario);}catch(e){}
  }
}

// Nav
document.querySelectorAll('.nav-item').forEach(function(el){
  el.addEventListener('click', function(){
    document.querySelectorAll('.nav-item').forEach(function(x){ x.classList.remove('ativo'); });
    el.classList.add('ativo'); view=el.dataset.view;
    if(view==='tarefas' || view==='config' || view==='ia'){
      pastaAtiva=null;
      var tv=$('#tituloView'); if(view==='ia'){ showView('ia'); return; }
      if(tv) tv.textContent=el.textContent.trim().split('\n')[0].trim();
      showView(view);
      if(view==='config') renderConfig();
      if(view==='tarefas') renderTarefas();
      return;
    }
    pastaAtiva=null;
    var tv2=$('#tituloView'); if(tv2) tv2.textContent=el.textContent.trim().split('\n')[0].trim();
    showView('notas'); renderNotas();
  });
});
var btnGrid=$('#btnGrid'), btnLista=$('#btnLista'), btnGraph=$('#btnGraph');
if(btnGrid) btnGrid.onclick=function(){ setModoVista('grade'); };
if(btnLista) btnLista.onclick=function(){ setModoVista('lista'); };
if(btnGraph) btnGraph.onclick=function(){ setModoVista('graph'); };
var busca=$('#busca');
if(busca) busca.addEventListener('input', function(){ query=busca.value.trim().toLowerCase(); if(view==='tarefas') renderTarefas(); else if(view==='config') renderConfig(); else if(view==='ia'){} else { renderNotas(); } });
function atualizarBuscaUI(){ var box=$('#buscaBox'); if(box && busca) box.classList.toggle('tem-texto', !!busca.value); }
if(busca){ busca.addEventListener('input', atualizarBuscaUI); atualizarBuscaUI(); }
var btnLimparBusca=$('#btnLimparBusca');
if(btnLimparBusca) btnLimparBusca.addEventListener('click', function(e){
  e.preventDefault(); e.stopPropagation();
  if(!busca) return;
  busca.value='';
  busca.dispatchEvent(new Event('input', { bubbles:true }));
  busca.focus();
});
// Handler único com prioridade determinística: bloqueio > pin > app (elimina corrida de listeners)
document.addEventListener('keydown', function(e){
  // 1) Bloqueio — quando ativo, consome dígitos/Backspace/Enter/Esc e nada mais passa
  if(bloqueioAtivo){
    var isBloqOverlay=document.getElementById('bloqueioOverlay') && document.getElementById('bloqueioOverlay').style.display==='flex';
    if(isBloqOverlay || bloqueioAtivo){ onBloqueioKey(e); return; }
  }
  // 2) PinOverlay — só quando bloqueio não está visível
  var pinOv=document.getElementById('pinOverlay');
  if(pinOv && pinOv.style.display==='flex' && window.snConfig && window.snConfig.onKeyPin){
    var consumiuPin=window.snConfig.onKeyPin(e);
    if(consumiuPin) return;
    // se Esc/Enter não consumido com 4 dígitos, ainda consome para não cair no app
    if(e.key==='Escape' || e.key==='Enter'){ e.preventDefault(); return; }
  }
  // 3) App normal
  if(e.key==='Escape'){
    if(document.getElementById('modalPasta') && document.getElementById('modalPasta').style.display==='flex'){ fecharModalPasta(); return; }
    if(document.getElementById('modalMover') && document.getElementById('modalMover').style.display==='flex'){ fecharModalMover(); return; }
    if(document.getElementById('modalApagar') && document.getElementById('modalApagar').style.display==='flex'){ fecharModalApagar(); return; }
    if(window.alarmeSom) try{ window.alarmeSom.parar(); }catch(err){}
    var at=$('#alarmToast'); if(at) at.style.display='none';
    var ed=$('#editor'); if(ed && ed.style.display!=='none'){ if(window.snNotas) window.snNotas.salvarEFechar(ctx); return; }
    // pinOverlay já tratado acima; fallback caso snConfig ainda não tenha carregado
    if(document.getElementById('pinOverlay') && document.getElementById('pinOverlay').style.display==='flex'){ var ov=document.getElementById('pinOverlay'); if(ov) ov.style.display='none'; return; }
  }
});
var btnNovaPasta=$('#btnNovaPasta');
if(btnNovaPasta) btnNovaPasta.addEventListener('click', function(){ abrirModalNovaPasta(); });
// bindings dos modais
var mPastaOk=document.getElementById('modalPastaOk'), mPastaCancel=document.getElementById('modalPastaCancelar'), mPastaRen=document.getElementById('btnPastaRenomear'), mPastaDel=document.getElementById('btnPastaExcluir');
if(mPastaOk) mPastaOk.addEventListener('click', confirmarModalPasta);
if(mPastaCancel) mPastaCancel.addEventListener('click', fecharModalPasta);
if(mPastaRen) mPastaRen.addEventListener('click', confirmarModalPasta);
if(mPastaDel) mPastaDel.addEventListener('click', excluirPastaEmGestao);
var mpInp=document.getElementById('modalPastaInput'); if(mpInp) mpInp.addEventListener('keydown', function(e){ if(e.key==='Enter'){ e.preventDefault(); confirmarModalPasta(); } });
document.getElementById('modalPasta').addEventListener('click', function(e){ if(e.target===this) fecharModalPasta(); });
var mMoverOk=document.getElementById('modalMoverOk'), mMoverCancel=document.getElementById('modalMoverCancelar');
if(mMoverOk) mMoverOk.addEventListener('click', confirmarModalMover);
if(mMoverCancel) mMoverCancel.addEventListener('click', fecharModalMover);
document.getElementById('modalMover').addEventListener('click', function(e){ if(e.target===this) fecharModalMover(); });
var mApagarOk=document.getElementById('modalApagarOk'), mApagarCancel=document.getElementById('modalApagarCancelar');
if(mApagarOk) mApagarOk.addEventListener('click', confirmarModalApagar);
if(mApagarCancel) mApagarCancel.addEventListener('click', fecharModalApagar);
var mApagarInp=document.getElementById('modalApagarInput'); if(mApagarInp) mApagarInp.addEventListener('keydown', function(e){ if(e.key==='Enter'){ e.preventDefault(); confirmarModalApagar(); } });
document.getElementById('modalApagar').addEventListener('click', function(e){ if(e.target===this) fecharModalApagar(); });

// Apagar tudo (igual celular) — usa modal nativo
var btnApagarTudo=document.getElementById('btnApagarTudo');
if(btnApagarTudo) btnApagarTudo.addEventListener('click', async function(){ abrirModalApagarTudo(); });
async function executarApagarTudo(){
  var btn=document.getElementById('btnApagarTudo');
  if(btn){ btn.disabled=true; btn.textContent=T('Apagando…'); }
  try{
    var r=await S.storeApagarTudo();
    if(r && r.ok){
      store={ notas:[], listas:[], pastas:[], tarefas:[], chaveIA:'', config:null };
      config=null;
      // Apagar tudo = recomeço: exclusões e o "já conhecido" do merge também zeram
      try{ if(window.Tombstones) window.Tombstones.limpar(); }catch(e){}
      try{ if(window.Merge) window.Merge.reset(); }catch(e){}
      await S.configSalvar({}).catch(function(){});
      var ed=document.getElementById('editor'); if(ed) ed.style.display='none';
      var sh=document.getElementById('shell'); if(sh) sh.classList.remove('editor-aberto');
      if(window.snNotas && window.snNotas.limparSelecao) window.snNotas.limparSelecao(ctx);
      renderNotas(); renderTarefas(); renderConfig();
      toast(r.nuvemOk===false ? T('Apagado localmente (nuvem falhou)') : T('Tudo apagado'));
      setTimeout(function(){ location.reload(); }, 900);
    } else toast((r&&r.erro)||T('Falha ao apagar'));
  }catch(e){ toast(String(e.message||e).slice(0,120)); }
  if(btn){ btn.disabled=false; btn.textContent=T('Apagar tudo'); }
}

// Conta / sync
async function refreshConta(){
  try{
    var hasSecret=await S.googleTemSecret().catch(function(){return false;});
    var hs=$('#hintSecret'); if(hs) hs.style.display=hasSecret?'none':'block';
    var u=await S.googleUsuario().catch(function(){return null;});
    var cn=$('#contaNome'), ce=$('#contaEmail'), av=$('#avatar'), sd=$('#syncDot'), st=$('#syncTxt'), bl=$('#btnLogin');
    var cfgN=$('#cfgContaNome'), cfgE=$('#cfgContaEmail'), cfgS=$('#cfgSyncInfo'), cfgL=$('#btnCfgLogin');
    if(u && u.email){
      if(cn) cn.textContent=u.name||u.email;
      if(ce) ce.textContent=u.email;
      if(cfgN) cfgN.textContent=u.name||u.email;
      if(cfgE) cfgE.textContent=u.email;
      if(cfgS) cfgS.textContent=T('Sincronizado com o Drive');
      if(av){ if(u.photo) av.innerHTML='<img src="'+esc(u.photo)+'" alt="">'; else av.textContent=(u.name||u.email||'?').charAt(0).toUpperCase(); }
      if(sd){ sd.style.background='var(--ok)'; sd.style.boxShadow='0 0 0 4px rgba(52,199,89,.18)'; }
      if(st) st.textContent=T('Sincronizado com o Drive');
      if(bl) bl.textContent=T('Sair');
      if(cfgL) cfgL.textContent=T('Sair');
    } else {
      if(cn) cn.textContent=T('Desconectado');
      if(ce) ce.textContent=hasSecret?T('Faça login para vincular ao celular'):T('Configure o client_secret.txt e faça login');
      if(cfgN) cfgN.textContent=T('Desconectado');
      if(cfgE) cfgE.textContent=hasSecret?T('Faça login para vincular ao celular'):T('Configure o client_secret.txt e faça login');
      if(cfgS) cfgS.textContent=T('Local apenas');
      if(av) av.textContent='?';
      if(sd){ sd.style.background='#6E6E73'; sd.style.boxShadow='none'; }
      if(st) st.textContent=T('Local apenas');
      if(bl) bl.textContent=T('Conectar Google');
      if(cfgL) cfgL.textContent=T('Conectar Google');
    }
  }catch(e){ console.error('refreshConta',e); }
}
/* === ISOLAMENTO DE CONTAS (PC) ===
 * O store.json é ÚNICO para todas as contas — sem isto, os itens da conta
 * anterior eram mergeados com o backup da conta nova e EMPURRADOS para o
 * Drive dela (pastas/notas cruzando de conta para conta).
 * Regra: store.conta grava a quem pertencem os dados locais.
 *  - 'local' = criado offline (migra para a próxima conta que entrar, como sempre)
 *  - email   = dados daquela conta; se entrar OUTRA conta, limpa TUDO antes
 *              do primeiro sync: os dados dela seguem no Drive DELA.
 */
async function isolarContaSeTrocou(){
  try{
    var u=await S.googleUsuario().catch(function(){return null;});
    var email=u&&u.email?String(u.email).toLowerCase():null;
    if(!email) return; // deslogado: nada a fazer
    var contaAtual=store.conta||'local';
    if(contaAtual && contaAtual!=='local' && contaAtual!==email){
      console.log('[conta] troca detectada:',contaAtual,'->',email,'— dados locais isolados');
      store.notas=[]; store.listas=[]; store.pastas=[]; store.tarefas=[];
      store.conta=email;
      try{ if(window.Tombstones) window.Tombstones.limpar(); }catch(e){}
      await S.storeSalvar(store);
      if(window.Merge) window.Merge.registrar(store);
      // UI na hora: a lista antiga precisa sumir IMEDIATAMENTO — sem isto a
      // tela continuava mostrando as notas da conta anterior até o usuário
      // trocar de aba na mão.
      renderNotas(); renderTarefas();
      toast(T('Conta trocada — os dados ficam na conta de cada um.'));
    } else if(store.conta!==email){
      store.conta=email;
      S.storeSalvar(store).catch(function(){});
    }
  }catch(e){ console.warn('[conta] isolarConta falhou:', e&&e.message); }
}

async function doLoginToggle(){
  var u=await S.googleUsuario().catch(function(){return null;});
  if(u && u.email){
    // SAIR: nada da conta pode ficar offline no PC (senão migra para a
    // próxima conta conectada). Os dados dela estão salvos no Drive dela.
    try{ await syncEnviar(); }catch(e){} // última chance de subir mudanças
    await S.googleSair();
    fecharModalChave(null);
    _ultimoCodigoMostrado='';
    store.notas=[]; store.listas=[]; store.pastas=[]; store.tarefas=[];
    store.conta='local';
    try{ if(window.Tombstones) window.Tombstones.limpar(); }catch(e){}
    await S.storeSalvar(store);
    if(window.Merge) window.Merge.registrar(store);
    // UI na hora: sem isto a lista ficava com as notas da conta antiga
    // até o usuário trocar de aba (o store já estava vazio, a tela não).
    renderNotas(); renderTarefas();
    await refreshConta(); renderConfig(); toast(T('Desconectado')); return;
  }
  var st=$('#syncTxt'); if(st) st.textContent=T('Abrindo navegador…');
  var sd=$('#syncDot'); if(sd) sd.style.background='var(--warn)';
  try{
    var r=await S.googleEntrar();
    if(r && r.type==='success'){ await isolarContaSeTrocou(); await refreshConta(); renderConfig(); toast(T('Conectado! Sincronizando…')); await syncBaixar(); }
    else if(r && r.type==='cancelled'){ toast(T('Login cancelado')); await refreshConta(); renderConfig(); }
    else { toast(T('Falha no login')); await refreshConta(); renderConfig(); }
  }catch(e){
    var msg=String(e.message||e);
    toast(msg.slice(0, 900), 9000);
    await refreshConta(); renderConfig();
  }
}
var btnLogin=$('#btnLogin'), btnCfgLogin=$('#btnCfgLogin');
if(btnLogin) btnLogin.onclick=doLoginToggle;
if(btnCfgLogin) btnCfgLogin.onclick=doLoginToggle;

/* === Sync helpers — única fonte de verdade do patch de preferências === */
function montarPatchPreferencias(prefs){
  if(!prefs || typeof prefs!=='object') return null;
  var patch={};
  if(prefs.config && typeof prefs.config==='object'){
    for(var k in prefs.config) if(k!=='pinDesbloqueio' && k!=='chaveIA' && k!=='idioma' && k!=='idiomaEscolhido' && k!=='idiomaEscolhaVersao') patch[k]=prefs.config[k];
  }
  if(typeof prefs.isDark==='boolean') patch.temaEscuro=prefs.isDark;
  return Object.keys(patch).length ? patch : null;
}
/*
 * MARCADOR DO BACKUP NO DRIVE — quem decide se a nuvem mudou é o relógio do
 * SERVIDOR (`modifiedTime`), guardado aqui no aparelho.
 *
 * Antes a comparação era `modifiedTime do Google > ultimaSincronizacao do
 * aparelho`: dois relógios diferentes. Com o PC 2 minutos adiantado, a
 * nuvem nunca parecia "mais nova", o pull automático nunca disparava e o
 * usuário só recebia alteração do celular clicando em Sincronizar. Agora não
 * há relógio de aparelho nenhum no caminho: enquanto o `modifiedTime` do Drive
 * for o mesmo que já vimos, não há nada a fazer.
 */
var META_DRIVE_KEY='sn_drive_meta';
function metaDrive(){ try{ return localStorage.getItem(META_DRIVE_KEY)||null; }catch(e){ return null; } }
function marcarMetaDrive(iso){ if(!iso) return; try{ localStorage.setItem(META_DRIVE_KEY, iso); }catch(e){} }
async function aplicarPreferenciasRemotasDesktop(prefs, metaIso){
  if(!prefs) return false;
  // Só chega aqui quando o backup do Drive mudou (marcador do servidor): o que
  // veio é o estado mais novo da conta. Sem marcador (boot ou falha ao consultar
  // o Drive), aplica apenas se este aparelho nunca sincronizou — assim não há
  // ajuste local recente para perder.
  if(!metaIso){
    var curStore=await S.storeLer().catch(function(){return null;});
    if(curStore && curStore.ultimaSincronizacao) return false;
  }
  var patch=montarPatchPreferencias(prefs);
  if(!patch) return false;
  try{
    var novoCfg=await S.configSalvar(patch);
    config=novoCfg; if(store) store.config=novoCfg; ctx.config=novoCfg;
    if(patch.temaEscuro!==undefined) aplicarTema();
    return true;
  }catch(e){ return false; }
}

/**
 * RECONCILIAÇÃO — caminho ÚNICO de pull (boot, botão Sincronizar e ciclo
 * automático). Antes cada um tinha a sua própria cópia do merge e todas
 * escolhiam o remoto quando o item existia dos dois lados; a edição local feita
 * antes do push chegar era descartada. Agora o merge é por item (o mais novo
 * vence, com tombstones) e o resultado diz se o LOCAL tem algo que a nuvem não
 * tem — aí quem chamou sobe o backup na hora.
 */
async function reconciliarComNuvem(dados, metaIso){
  if(!dados) return { mudou:false, localVenceu:false };

  // ── Captura ANTES de QUALQUER modificação no store ──
  // (tombstone filter, wipe, merge — todos modificam o store;
  //  o snapshot tem que ser do estado ORIGINAL pra detectar mudança)
  var antes=JSON.stringify({ n:store.notas, l:store.listas, p:store.pastas, t:store.tarefas });

  if(window.Tombstones && Array.isArray(dados.apagados)) window.Tombstones.carregar(dados.apagados);

  // ── FILTRO DIRETO POR TOMBSTONE (rede de segurança do merge) ──
  // O merge (mesclarPorItem) já processa tombstones, mas tem condições
  // sutéis que podem falhar (formato de ts, clock skew, edge cases).
  // Este filtro REMOVE na marra qualquer item local que tenha tombstone
  // no backup remoto — mesma lógica do wipe, mas por item. Garantia dupla.
  if (Array.isArray(dados.apagados) && dados.apagados.length > 0) {
    var mapaApagados = {};
    dados.apagados.forEach(function(t) { if (t && t.id) mapaApagados[String(t.id)] = Number(t.ts) || 0; });
    var P2 = window.PoliticaSync;
    if (P2) {
      ['notas','listas','pastas','tarefas'].forEach(function(campo) {
        if (Array.isArray(store[campo]) && store[campo].length > 0) {
          var sobrevivem = [];
          for (var fi = 0; fi < store[campo].length; fi++) {
            var item = store[campo][fi];
            if (!item || item.id == null) { sobrevivem.push(item); continue; }
            var tsAp = mapaApagados[String(item.id)] || 0;
            if (tsAp > 0 && P2.tsDoItem(item) <= tsAp) {
              // tombstone mata este item — não sobrevive
            } else {
              sobrevivem.push(item);
            }
          }
          store[campo] = sobrevivem;
        }
      });
    }
  }

  await aplicarPreferenciasRemotasDesktop(dados.preferencias, metaIso);
  // A chave da IA é segredo do aparelho: nunca vem do backup.
  // ── WIPE MARKER: "apagar tudo" do outro aparelho ──
  // Sem isto, notas que SÓ existiam no PC sobreviviam ao "apagar tudo"
  // do celular (o celular nem sabia que elas existiam pra criar tombstone).
  // O carimbo `wipeAllAt` no backup diz: "tudo antes deste instante morreu".
  var P=window.PoliticaSync;
  var ultimoWipeVisto=0;
  try{ ultimoWipeVisto=Number(localStorage.getItem('sn_wipe_visto')||0)||0; }catch(e){}
  var wipeAllAt=Number(dados.wipeAllAt||0)||0;
  if(P && wipeAllAt>0 && wipeAllAt>ultimoWipeVisto){
    var antesWipe=store.notas.length+store.listas.length+store.pastas.length+store.tarefas.length;
    var rW=P.aplicarWipe(store.notas, wipeAllAt, 0);
    store.notas=rW.itens;
    store.listas=(P.aplicarWipe(store.listas, wipeAllAt, 0)).itens;
    store.pastas=(P.aplicarWipe(store.pastas, wipeAllAt, 0)).itens;
    store.tarefas=(P.aplicarWipe(store.tarefas, wipeAllAt, 0)).itens;
    try{ localStorage.setItem('sn_wipe_visto', String(wipeAllAt)); }catch(e){}
     console.log('[Sync] WIPE processado: sobreviveram', store.notas.length, 'de', antesWipe, 'itens');
   }
   var mesclar=function(remotos, locais){
    if(window.Merge) return window.Merge.mesclar(remotos, locais);
    return { itens: remotos||[], localVenceu:false };
  };
  // RELÓGIO HÍBRIDO: incorpora os carimbos vistos no backup — a próxima
  // edição local carimba acima de tudo que existe na nuvem (a edição feita
  // AGORA nunca "perde" para um carimbo antigo de aparelho com relógio
  // adiantado; era o "o PC não puxa a alteração da nota").
  try{
    if(window.RelogioSync && window.PoliticaSync){
      var maiorVisto=0;
      ['notas','listas','pastas','tarefas'].forEach(function(k){
        var t=window.PoliticaSync.maiorTsDe(dados[k]);
        if(t>maiorVisto) maiorVisto=t;
      });
      window.RelogioSync.avancarCom(maiorVisto);
    }
  }catch(e){}
  var rn=mesclar(dados.notas, store.notas), rl=mesclar(dados.listas, store.listas),
      rp=mesclar(dados.pastas, store.pastas), rt=mesclar(dados.tarefas, store.tarefas);
  var localVenceu = rn.localVenceu||rl.localVenceu||rp.localVenceu||rt.localVenceu;
  store={ notas:rn.itens, listas:rl.itens, pastas:rp.itens, tarefas:rt.itens,
          chaveIA: store.chaveIA||'', config: config,
          ultimaSincronizacao: store.ultimaSincronizacao };
  ctx.store=store;
  // Tudo o que acabou de ser mesclado já é conhecido: não é "mudança local".
  if(window.Merge) window.Merge.registrar(store);
  // Só adota o carimbo do remoto se o local não tem nada pendente — adotá-lo com
  // pendência fazia o app achar que estava em dia e nunca subir a alteração.
  if(!localVenceu && typeof dados.ultimaSincronizacao==='string') store.ultimaSincronizacao=dados.ultimaSincronizacao;
  await S.storeSalvar(store);
  if(metaIso) marcarMetaDrive(metaIso);
  var depois=JSON.stringify({ n:store.notas, l:store.listas, p:store.pastas, t:store.tarefas });
  return { mudou: antes!==depois, localVenceu: localVenceu };
}

// ── CHAVE DE SEGURANÇA DO BACKUP (v2) ──
// A DEK é aleatória e vive no cofre do Windows; o código de recuperação abre o
// backup em outro aparelho. Estas funções só mostram/pedem o código.
var _chaveResolver=null, _ultimoCodigoMostrado='';
function abrirModalChave(opts){
  var ov=$('#modalChave'); if(!ov) return;
  opts=opts||{};
  $('#modalChaveTitulo').textContent=opts.titulo||T('Chave de segurança');
  $('#modalChaveTexto').textContent=opts.texto||'';
  var wrap=$('#modalChaveCodigoWrap'), inp=$('#modalChaveInput'), ok=$('#modalChaveOk'), cop=$('#modalChaveCopiar'), err=$('#modalChaveErro');
  if(err){ err.style.display='none'; err.textContent=''; }
  if(opts.codigo){
    wrap.style.display='block'; inp.style.display='none'; ok.style.display='none'; cop.style.display='';
    $('#modalChaveCodigo').textContent=opts.codigo;
  } else {
    wrap.style.display='none'; inp.style.display=''; ok.style.display=''; cop.style.display='none';
    inp.value='';
    setTimeout(function(){ try{ inp.focus(); }catch(e){} }, 60);
  }
  ov.style.display='flex';
}
function fecharModalChave(valor){
  var ov=$('#modalChave'); if(ov) ov.style.display='none';
  if(_chaveResolver){ var r=_chaveResolver; _chaveResolver=null; r(valor||null); }
}
function mostrarCodigoSeguranca(codigo){
  abrirModalChave({
    codigo:codigo,
    titulo:T('Sua chave de segurança'),
    texto:T('Guarde este código fora do celular/PC. Ele é o único jeito de abrir seu backup em um aparelho novo ou depois de reinstalar. Quem tiver o código e o backup consegue ler; sem ele, nem o Google consegue.')
  });
}
function pedirCodigoSeguranca(){
  if(_chaveResolver) return Promise.resolve(null); // já tem um pedido aberto
  return new Promise(function(res){
    _chaveResolver=res;
    abrirModalChave({
      titulo:T('Digite a chave de segurança'),
      texto:T('Este backup já está protegido por uma chave criada em outro aparelho. Digite o código de 32 caracteres que o app mostrou lá (você também pode vê-lo em Ajustes → Chave de segurança no outro aparelho).')
    });
  });
}

async function syncBaixar(mostrarToast, metaIsoConhecido){
  var st=$('#syncTxt'), sd=$('#syncDot');
  if(st) st.textContent=T('Sincronizando…'); if(sd) sd.style.background='var(--warn)';
  try{
    var metaIso=metaIsoConhecido||null;
    if(!metaIso){
      var m=await S.syncMeta().catch(function(){return null;});
      metaIso=(m && m.ok && m.meta && m.meta.modifiedTime)||null;
    }
    var r=await S.syncBaixar();
    if(r && r.precisaCodigo){
      var codigo=await pedirCodigoSeguranca();
      if(codigo){
        var d=await S.chaveDefinirCodigo(codigo).catch(function(){return null;});
        if(d && d.ok){ return syncBaixar(mostrarToast, null); }
        toast((d&&d.erro)||T('Código incorreto'));
      }
      if(mostrarToast!==false) toast(T('Backup protegido — digite a chave de segurança'));
      return;
    }
    if(r && r.ok){
      if(r.dados){
        var rec=await reconciliarComNuvem(r.dados, metaIso);
        await reagendarTarefas();
        renderNotas(); renderTarefas(); renderConfig();
        // Re-marca o marcador com o valor ATUAL do servidor: a nuvem pode ter
        // mudado entre a leitura da meta e o download (o celular enviou nesse
        // intervalo) — sem isso o poll re-puxava o backup inteiro de novo.
        try{ var m2=await S.syncMeta(); if(m2 && m2.ok && m2.meta && m2.meta.modifiedTime) marcarMetaDrive(m2.meta.modifiedTime); }catch(e){}
        if(rec.localVenceu){ if(mostrarToast!==false) toast(T('Enviando suas alterações para o Drive…')); await syncEnviar(); }
        else if(r.migrarV2){ if(mostrarToast!==false) toast(T('Protegendo o backup com a chave nova…')); await syncEnviar(); }
        else if(mostrarToast!==false) toast(T('Sincronizado com o celular'));
      } else if(mostrarToast!==false){ toast(T('Nenhum backup no Drive — este PC vira a fonte')); await syncEnviar(); }
      // Conta nova SEM backup (ou pós-isolamento): renderiza sempre —
      // antes este ramo não pintava a tela e a lista mostrava a conta
      // anterior até trocar de aba.
      renderNotas(); renderTarefas();
    } else if(mostrarToast!==false){ toast((r&&r.erro)||T('Falha ao sincronizar')); }
  }catch(e){ if(mostrarToast!==false) toast(String(e.message||e).slice(0,120)); }
  if(mostrarToast!==false){ await refreshConta(); renderConfig(); }
}
// Anexos (imagens/áudios do celular) que ainda estão como file:// viram data:uri
// baixando do Drive. Tenta: no boot, 20s depois (retry para sync lento) e 1x por
// minuto — barato porque só busca quando existe src file:// no store local.
async function hidratarAnexosSilencioso(){
  try{
    var u=await S.googleUsuario().catch(function(){return null;});
    if(!u || !u.email) return;
    var temFile=false;
    var notas=(store&&store.notas)||[];
    for(var i=0;i<notas.length;i++){ if(String((notas[i]||{}).conteudo||'').indexOf('file://')!==-1){ temFile=true; break; } }
    if(!temFile) return;
    var r=await S.anexosHidratar().catch(function(){return null;});
    if(r && r.ok && r.total>0){
      var lr=await S.storeLer().catch(function(){return null;});
      if(lr && Array.isArray(lr.notas)){
        store.notas=lr.notas;
        // Re-registra o snapshot do Merge: sem isso a próxima edição carimbava
        // TODAS as notas hidratadas como alteradas e subia o backup GIGANTE
        // (base64 embutido) inteiro para o Drive.
        if(window.Merge) window.Merge.registrar(store);
        renderNotas();
      }
      toast(r.total+' anexo(s) baixado(s) do Drive');
    }
  }catch(e){}
}
// Push SERIALIZADO: dois envios simultâneos podiam terminar fora de ordem e o
// mais antigo sobrescrevia o mais novo na nuvem ("minha alteração não salvou").
var pushEmAndamento=false, pushPendente=false;
async function syncEnviar(){
  if(pushEmAndamento){ pushPendente=true; return; }
  pushEmAndamento=true;
  try{
  var u=await S.googleUsuario().catch(function(){return null;});
  if(!u || !u.email) return;
  try{
    var prefsConfig=config ? (function(c){ var o={}; for(var k in c) if(k!=='pinDesbloqueio'&&k!=='chaveIA'&&k!=='idioma'&&k!=='idiomaEscolhido'&&k!=='idiomaEscolhaVersao') o[k]=c[k]; return o; })(config) : null;
    var agoraIso=new Date().toISOString();
    var payload={ notas: store.notas, listas: store.listas, pastas: store.pastas, tarefas: store.tarefas, apagados: (window.Tombstones?window.Tombstones.serializar():[]), chaveIA: '', preferencias: { isDark: config ? config.temaEscuro!==false : true, config: prefsConfig }, ultimaSincronizacao: agoraIso };
    var r=await S.syncEnviar(payload).catch(function(){return null;});
    if(r && r.precisaCodigo){
      // Backup v2 de outro aparelho: pede o código antes de qualquer escrita.
      toast(T('Backup protegido — digite a chave de segurança'));
      setTimeout(function(){ try{ syncBaixar(); }catch(e){} }, 80);
      return;
    }
    if(r && r.ok){
      if(r.codigoNovo && r.codigoNovo!==_ultimoCodigoMostrado){ _ultimoCodigoMostrado=r.codigoNovo; mostrarCodigoSeguranca(r.codigoNovo); }
      try{ await S.storeSalvar({ ultimaSincronizacao: agoraIso }); store.ultimaSincronizacao=agoraIso; }catch(e){}
      marcarMetaDrive(r.modifiedTime);   // a nuvem agora é ESTE envio: não puxar de volta
      ultimoPushAt=Date.now();
      haMudancasLocais=false;
      var st=$('#syncTxt'), sd=$('#syncDot'); if(st) st.textContent=T('Sincronizado com o Drive'); if(sd) sd.style.background='var(--ok)'; var cs=$('#cfgSyncInfo'); if(cs) cs.textContent=Tf('Sincronizado com o Drive · {hora}', { hora: new Date().toLocaleTimeString(locale()) });
    } else {
      // falhou: o que estava na memória continua pendente e volta a subir
      haMudancasLocais=true;
      var sd2=$('#syncDot'); if(sd2){ sd2.style.background='var(--bad)'; }
      var st2=$('#syncTxt'); if(st2) st2.textContent=T('Falha ao enviar — tentando de novo');
      clearTimeout(syncRetryTimer); syncRetryTimer=setTimeout(syncEnviar, 15000);
    }
  }catch(e){ haMudancasLocais=true; }
  } finally {
    pushEmAndamento=false;
    if(pushPendente){ pushPendente=false; syncEnviar(); }
  }
}
var syncRetryTimer=null;
function iniciarAutoSync(){
  if(autoPollTimer) clearInterval(autoPollTimer);
  autoPollTimer=setInterval(async function(){
    if(syncPullEmAndamento) return;
    // Sem `document.hidden`: o app vive na bandeja e a janela escondida é o caso
    // NORMAL de uso — era aí que a sincronização parava.
    if(Date.now()-ultimoPushAt < 1200) return;
    // PULL-FIRST: mesmo com mudança local pendente, PUXA antes de subir.
    // Antes era DIRTY-FIRST (subia e pulava o pull): isso SOBRESCREVIA
    // exclusões que o celular tinha acabado de subir, sem nunca ver os
    // tombstones. O merge já protege notas locais mais novas
    // (`dataModificacao` + `localVenceu`), então puxar é seguro:
    // a nota recém-criada no PC sobrevive ao merge e é enviada depois.
    try{
      var u2=await S.googleUsuario().catch(function(){return null;});
      if(!u2 || !u2.email) return;
      var metaRes=await S.syncMeta().catch(function(){return null;});
      if(!metaRes || !metaRes.ok || !metaRes.meta || !metaRes.meta.modifiedTime) return;
      var remotoIso=metaRes.meta.modifiedTime;
      if(remotoIso!==metaDrive()){   // a nuvem mudou desde a última vez que vimos
        syncPullEmAndamento=true;
        var rr=await S.syncBaixar().catch(function(){return null;});
        if(rr && rr.ok && rr.dados){
          var rec=await reconciliarComNuvem(rr.dados, remotoIso);
          if(rec.localVenceu){
            // O merge manteve versão local mais nova: sobe agora, senão ela ficaria
            // só neste PC para sempre (a nuvem "já estava em dia" para o poll).
            haMudancasLocais=false;
            ultimoPushAt=Date.now();
            syncEnviar();
          }
          // RENDER INCONDICIONAL após qualquer pull: a interface nunca mais
          // fica para trás esperando clique no botão Sincronizar. Antes o
          // render dependia de `rec.mudou` — se qualquer etapa do fluxo
          // devolvesse "não mudou" com a tela desatualizada, o usuário tinha
          // que atualizar manualmente. Render de sobra é barato; tela velha
          // não é.
          try{ await reagendarTarefas(); }catch(e){}
          renderNotas(); renderTarefas(); renderConfig();
          // puxou nota nova com anexo? hidrata já — não espera o ciclo de 60s
          hidratarAnexosSilencioso();
        }
      }
      // Mudança local pendente? Sobe AGORA (DEPOIS do pull — nunca antes)
      if(haMudancasLocais){
        haMudancasLocais=false;
        ultimoPushAt=Date.now();
        syncEnviar();
      }
    }catch(e){} finally { syncPullEmAndamento=false; }
  }, 3000);
}
var btnSync=$('#btnSync'), btnCfgSync=$('#btnCfgSync');
if(btnSync) btnSync.onclick=function(){ return syncBaixar(); };
if(btnCfgSync) btnCfgSync.onclick=function(){ return syncBaixar(); };
// Modal da chave de segurança (mostrar / pedir)
(function(){
  var ov=$('#modalChave'); if(!ov) return;
  var cancelar=$('#modalChaveCancelar'), copiar=$('#modalChaveCopiar'), ok=$('#modalChaveOk'), inp=$('#modalChaveInput');
  if(cancelar) cancelar.onclick=function(){ fecharModalChave(null); };
  if(copiar) copiar.onclick=function(){
    var c=$('#modalChaveCodigo') ? $('#modalChaveCodigo').textContent : '';
    try{ navigator.clipboard.writeText(c); toast(T('Código copiado')); }
    catch(e){ toast(c); }
  };
  if(ok) ok.onclick=function(){
    var v=inp ? String(inp.value||'').trim() : '';
    if(!v) return;
    fecharModalChave(v);
  };
  if(inp) inp.addEventListener('keydown', function(e){ if(e.key==='Enter'){ e.preventDefault(); if(ok) ok.click(); } });
})();
var btnChave=$('#btnChaveSeguranca');
if(btnChave) btnChave.onclick=async function(){
  var r=await S.chaveRevelar().catch(function(){return null;});
  if(r && r.ok && r.codigo){ mostrarCodigoSeguranca(r.codigo); }
  else{ toast(T('Chave ainda não criada — sincronize para gerar')); }
};
// ao voltar o foco para a janela, puxa na hora se o Drive tem algo mais novo
window.addEventListener('focus', function(){
  if(Date.now()-ultimoPushAt < 1000) return;
  S.syncMeta().then(function(m){
    if(m && m.ok && m.meta && m.meta.modifiedTime && m.meta.modifiedTime!==metaDrive()) syncBaixar(false, m.meta.modifiedTime);
  }).catch(function(){});
});

// ---- Bloqueio PIN ----
var bloqueioTimer=null, bloqueioAtivo=false, bloqueioBuffer='';
// ── ANTI BRUTE-FORCE: rate limiting exponencial no PIN ──
var pinTentativas=0, pinBloqueadoAte=0, pinTimerVisual=null;
function pinPodeTentar(){ return Date.now()>=pinBloqueadoAte; }
function pinRegistroErro(){
  pinTentativas++;
  if(pinTentativas>=3){
    var espera=Math.min(pinTentativas*2000, 30000);
    pinBloqueadoAte=Date.now()+espera;
    var lbl=document.getElementById('bloqueioSub');
    if(lbl){
      clearInterval(pinTimerVisual);
      var fim=pinBloqueadoAte;
      pinTimerVisual=setInterval(function(){
        var resta=fim-Date.now();
        if(resta<=0){ clearInterval(pinTimerVisual); lbl.textContent='Tente novamente'; return; }
        lbl.textContent='Aguarde '+Math.ceil(resta/1000)+'s ('+pinTentativas+' tentativas)';
      },250);
    }
  }
}
function pinResetTentativas(){ pinTentativas=0; pinBloqueadoAte=0; clearInterval(pinTimerVisual); }

function deveBloquear(){ return !!(config && config.exigirBiometriaApp && config.pinDesbloqueio && config.pinDesbloqueio.length===4); }
function mostrarBloqueio(){
  if(!deveBloquear() || bloqueioAtivo) return;
  bloqueioAtivo=true; bloqueioBuffer='';
  var ov=$('#bloqueioOverlay'); if(!ov) return;
  ov.style.display='flex';
  montarBloqueioPad();
  atualizarBloqueioDots();
  setTimeout(function(){ var c=document.querySelector('#bloqueioOverlay .bloqueio-card'); if(c) c.focus(); }, 80);
}
function esconderBloqueio(){
  bloqueioAtivo=false; bloqueioBuffer='';
  var ov=$('#bloqueioOverlay'); if(ov) ov.style.display='none';
}
function onBloqueioKey(e){
  if(!bloqueioAtivo) return false;
  var consumiu=false;
  if(e.key>='0' && e.key<='9'){
    if(bloqueioBuffer.length<4){ bloqueioBuffer+=e.key; atualizarBloqueioDots(); if(bloqueioBuffer.length===4) setTimeout(verificarBloqueio, 180); }
    consumiu=true;
  } else if(e.key==='Backspace'){
    bloqueioBuffer=bloqueioBuffer.slice(0,-1); atualizarBloqueioDots(); consumiu=true;
  } else if(e.key==='Escape'){
    consumiu=true; // não fecha bloqueio — precisa PIN, mas consome Esc
  } else if(e.key==='Enter'){
    if(bloqueioBuffer.length===4) verificarBloqueio(); consumiu=true;
  }
  if(consumiu) e.preventDefault();
  return consumiu;
}
function montarBloqueioPad(){
  var pad=$('#bloqueioPad'); if(!pad) return;
  pad.innerHTML='';
  var keys=['1','2','3','4','5','6','7','8','9','','0','⌫'];
  keys.forEach(function(k){
    if(k===''){ var d=document.createElement('div'); pad.appendChild(d); return; }
    var b=document.createElement('button'); b.className='pin-key'; b.textContent=k;
    b.addEventListener('click', function(){
      if(k==='⌫'){ bloqueioBuffer=bloqueioBuffer.slice(0,-1); atualizarBloqueioDots(); return; }
      if(bloqueioBuffer.length>=4) return;
      bloqueioBuffer+=k; atualizarBloqueioDots();
      if(bloqueioBuffer.length===4) setTimeout(verificarBloqueio, 180);
    });
    pad.appendChild(b);
  });
}
function atualizarBloqueioDots(){
  var dots=$('#bloqueioDots'); if(!dots) return;
  var ds=dots.querySelectorAll('.pin-dot');
  ds.forEach(function(d,i){ d.classList.toggle('on', i < bloqueioBuffer.length); });
}
function verificarBloqueio(){
  if(!pinPodeTentar()) return; // bloqueado por rate limit
  if(bloqueioBuffer===config.pinDesbloqueio){
    pinResetTentativas();
    esconderBloqueio();
    agendarBloqueio();
    toast(T('Desbloqueado'));
  } else {
    pinRegistroErro();
    toast(T('PIN incorreto'));
    bloqueioBuffer=''; atualizarBloqueioDots();
    var card=document.querySelector('#bloqueioOverlay .bloqueio-card');
    if(card){ card.classList.remove('pin-shake'); void card.offsetWidth; card.classList.add('pin-shake'); }
  }
}
function agendarBloqueio(){
  clearTimeout(bloqueioTimer);
  if(!deveBloquear()) return;
  var ms=(config.tempoBloqueio||0)*60*1000;
  if(ms<=0) return;
  bloqueioTimer=setTimeout(function(){ if(document.hasFocus && !document.hasFocus()) mostrarBloqueio(); }, ms);
}
window.addEventListener('blur', function(){
  if(!deveBloquear()) return;
  var t=config.tempoBloqueio||0;
  if(t===0){ setTimeout(function(){ if(!document.hasFocus || !document.hasFocus()) mostrarBloqueio(); }, 400); }
  else { agendarBloqueio(); }
});
window.addEventListener('focus', function(){
  if(!bloqueioAtivo && deveBloquear() && config.tempoBloqueio!==0) agendarBloqueio();
});
document.addEventListener('visibilitychange', function(){
  if(document.hidden && deveBloquear()){
    if((config.tempoBloqueio||0)===0) setTimeout(function(){ mostrarBloqueio(); }, 500);
    else agendarBloqueio();
  }
});

// ---- IA Chat ----
/** Formata a resposta da IA: negrito/itálico/listas e cores [cor=#RRGGBB]…[/cor]. */
function iaInline(txt){
  var s=esc(String(txt||''));
  s=s.replace(/`([^`]+)`/g,'<code>$1</code>');
  s=s.replace(/\[(?:cor|color|c)=(#[0-9a-f]{3}|#[0-9a-f]{6})\]([\s\S]*?)\[\/(?:cor|color|c)\]/gi, function(m,c,t){
    return '<span class="ia-cor" style="color:'+c+'">'+t+'</span>';
  });
  s=s.replace(/\*\*([^*]+)\*\*/g,'<b>$1</b>');
  s=s.replace(/(^|[^*])\*([^*\n]+)\*/g,'$1<i>$2</i>');
  s=s.replace(/~~([^~]+)~~/g,'<s>$1</s>');
  return s;
}
function iaFormatar(texto){
  var linhas=String(texto||'').replace(/\r/g,'').split('\n');
  var out=[], lista=null, codigo=null;
  function fechaLista(){
    if(!lista) return;
    out.push('<'+lista.tipo+'>'+lista.itens.map(function(i){ return '<li>'+i+'</li>'; }).join('')+'</'+lista.tipo+'>');
    lista=null;
  }
  function fechaCodigo(){
    if(codigo===null) return;
    out.push('<pre class="ia-pre"><code>'+esc(codigo.join('\n'))+'</code></pre>');
    codigo=null;
  }
  for(var i=0;i<linhas.length;i++){
    var l=linhas[i];
    if(l.indexOf('```')===0){
      if(codigo===null){ fechaLista(); codigo=[]; }
      else fechaCodigo();
      continue;
    }
    if(codigo!==null){ codigo.push(l); continue; }
    var t=l.trim();
    if(!t){ fechaLista(); continue; }
    if(/^([-*_])\1{2,}$/.test(t)){ fechaLista(); out.push('<hr class="ia-hr">'); continue; }
    var m;
    if((m=t.match(/^(#{1,4})\s+(.*)$/))){
      fechaLista();
      var n=Math.min(m[1].length,3);
      out.push('<div class="ia-md-h'+n+'">'+iaInline(m[2])+'</div>');
      continue;
    }
    // Linha só com negrito vira um subtítulo (o formato que a IA mais usa).
    if(/^\*\*[^*]+\*\*$/.test(t)){
      fechaLista();
      out.push('<div class="ia-md-h3">'+iaInline(t)+'</div>');
      continue;
    }
    if((m=t.match(/^[-*•]\s+(.*)$/))){
      if(!lista || lista.tipo!=='ul'){ fechaLista(); lista={tipo:'ul', itens:[]}; }
      lista.itens.push(iaInline(m[1]));
      continue;
    }
    if((m=t.match(/^\d+[.)]\s+(.*)$/))){
      if(!lista || lista.tipo!=='ol'){ fechaLista(); lista={tipo:'ol', itens:[]}; }
      lista.itens.push(iaInline(m[1]));
      continue;
    }
    fechaLista();
    if((m=t.match(/^>\s*(.*)$/))){ out.push('<blockquote class="ia-quote">'+iaInline(m[1])+'</blockquote>'); continue; }
    out.push('<div class="ia-p">'+iaInline(t)+'</div>');
  }
  fechaLista(); fechaCodigo();
  return out.join('');
}
function iaAppend(papel, texto, isErro){
  var hist=$('#iaHistorico'); if(!hist) return;
  var div=document.createElement('div');
  div.className='ia-msg '+(papel==='usuario'?'user':'ia')+(isErro?' erro':'');
  if(papel==='usuario' || isErro){ div.textContent=texto; }
  else { div.innerHTML=iaFormatar(texto); }
  hist.appendChild(div);
  hist.scrollTo({ top: hist.scrollHeight, behavior: 'smooth' });
}

/**
 * Bolha "Pensando" com órbita pulsante e frases que rodam enquanto a IA
 * trabalha (percepção de progresso; some sozinha ao chegar a resposta).
 */
var _iaPensandoTimer=null;
// Trava de envio: sem isto, duas perguntas disparavam juntas e as respostas
// chegavam fora de ordem (uma delas aparecia como JSON cru no chat).
var _iaEnviando=false;
function iaPensando(){
  var hist=$('#iaHistorico'); if(!hist) return null;
  var antigo=document.getElementById('iaLoading'); if(antigo) antigo.remove();
  var el=document.createElement('div');
  el.className='ia-msg ia ia-pensando';
  el.id='iaLoading';
  el.innerHTML='<span class="ia-orb">✦</span><span class="ia-pensando-txt"></span><span class="ia-dots"><i></i><i></i><i></i></span>';
  hist.appendChild(el);
  var frases=[T('Pensando'), T('Lendo suas notas…'), T('Organizando as ideias…'), T('Quase lá…')];
  var txt=el.querySelector('.ia-pensando-txt');
  if(txt) txt.textContent=frases[0];
  var i=0;
  clearInterval(_iaPensandoTimer);
  _iaPensandoTimer=setInterval(function(){
    if(!document.body.contains(el)){ clearInterval(_iaPensandoTimer); _iaPensandoTimer=null; return; }
    i=(i+1)%frases.length;
    if(txt) txt.textContent=frases[i];
  }, 3200);
  hist.scrollTo({ top: hist.scrollHeight, behavior: 'smooth' });
  return {
    parar: function(){
      clearInterval(_iaPensandoTimer); _iaPensandoTimer=null;
      if(el && el.parentNode) el.remove();
    }
  };
}
/** Com ações propostas, a IA ainda não executou nada: tira falas falsas de sucesso/erro. */
function falaSeguraComAcoes(texto){
  var s=String(texto||'').trim();
  if(!s) return T('Tudo pronto — toque em Permitir para eu fazer.');
  if(/(não consegui|nao consegui|não há recursos|nao ha recursos|sem recursos|indisponível|indisponivel|não foi possível|nao foi possivel|não tenho (acesso|recursos)|sistema.*(indispon|falh|erro)|\b(criei|apaguei|atualizei|movi|fixei)\b|nota criada|pasta criada|lista criada)/i.test(s)){
    return T('Preparei a ação abaixo — confirme para eu aplicar.');
  }
  return s;
}

async function iaEnviar(){
  if(_iaEnviando){ toast(T('Aguarde a resposta da IA terminar')); return; }
  var inp=$('#iaInput'); if(!inp) return;
  var pergunta=inp.value.trim(); if(!pergunta) return;
  _iaEnviando=true;
  var btnEnviar=$('#btnIaEnviar'); if(btnEnviar) btnEnviar.disabled=true;
  inp.value='';
  iaAppend('usuario', pergunta);
  iaHistorico.push({papel:'usuario', texto: pergunta});
  var pensando=iaPensando();
  var chave=(config&&config.chaveIA)||store.chaveIA||'';
  try{
    var iaLib=window.iaDesktop;
    if(!iaLib){ throw new Error(T('IA não carregada')); }
    // Alvos de edição: notas + listas com ids — a IA propõe, o app confirma.
    if(iaLib.definirAlvos) iaLib.definirAlvos([].concat(store.notas||[], store.listas||[]));
    // Inventário do agente: pastas e tarefas com ids p/ alvo/alvos das ações.
    if(iaLib.definirInventario) iaLib.definirInventario(store.pastas||[], store.tarefas||[]);
    var res=await iaLib.perguntar(pergunta, store.notas||[], store.tarefas||[], chave, iaHistorico);
    if(pensando) pensando.parar();
    // 1º o protocolo de AÇÕES do agente (criar nota/lista/tarefa/pasta, mover,
    // fixar, agendar); sem bloco de ações, cai no de edição tradicional.
    var acoesLib=window.snIaAcoes;
    var acoesExtra = acoesLib ? acoesLib.extrairAcoes(res.texto) : { acoes: null, textoLimpo: res.texto };
    if(acoesExtra.acoes && acoesExtra.acoes.length){
      var falaAcoes=falaSeguraComAcoes(acoesExtra.textoLimpo||res.texto);
      iaAppend('ia', falaAcoes, false);
      iaHistorico.push({papel:'ia', texto: falaAcoes});
      mostrarCartaoAcoes(acoesExtra.acoes);
      return;
    }
    // A resposta pode conter proposta de edição (bloco ```json) — separa
    // o texto da conversa e mostra o cartão de confirmação.
    var sobra = (acoesExtra.textoLimpo||'').trim();
    var extra={proposta:null, textoLimpo: sobra};
    if(iaLib.extrairPropostaEdicao) extra=iaLib.extrairPropostaEdicao(sobra);
    // Se o JSON foi descartado (ação inválida), não mostra código nem finge sucesso.
    var fala = extra.textoLimpo || 'Entendi o pedido, mas não consegui aplicar. Pode repetir de outro jeito?';
    iaAppend('ia', fala, false);
    iaHistorico.push({papel:'ia', texto: fala});
    if(extra.proposta) mostrarPropostaEdicao(extra.proposta);
    // Sem bloco JSON, mas foi uma ORDEM de edição: oferece aplicar o texto na
    // nota aberta (nunca aplica sozinho — o usuário decide).
    else if(res.ordemEdicao) mostrarSugestaoEdicao(extra.textoLimpo||res.texto);
  }catch(e){
    if(pensando) pensando.parar();
    iaAppend('ia', T('Erro: ')+String(e.message||e).slice(0,200), true);
  }finally{
    _iaEnviando=false;
    if(btnEnviar) btnEnviar.disabled=false;
  }
}

// ---- Cartão de AÇÕES do agente IA (criar nota/lista/tarefa/pasta, mover,
// fixar, agendar) — só executa quando o usuário toca em "Permitir tudo". ----
function mostrarCartaoAcoes(acoes){
  var hist=$('#iaHistorico'); if(!hist) return;
  var acoesLib=window.snIaAcoes; if(!acoesLib){ iaAppend('ia', T('Módulo de ações da IA não carregado.'), true); return; }
  var card=document.createElement('div');
  card.className='ia-proposta';
  var linhas=acoesLib.resumoAcoes(acoes, store, {T:T}).map(function(l){ return esc(l); }).join('<br>');
  card.innerHTML=
    '<div class="ia-proposta-head">✨ <b>'+esc(T('Quero fazer isto — permitir?'))+'</b></div>'+
    '<pre class="ia-proposta-prev"></pre>'+
    '<div class="ia-proposta-acoes">'+
      '<button class="btn prim" data-act="ok">'+esc(T('Permitir tudo'))+'</button>'+
      '<button class="btn ghost" data-act="no">'+esc(T('Não permitir'))+'</button>'+
    '</div>';
  card.querySelector('.ia-proposta-prev').innerHTML=linhas;
  var btnOk=card.querySelector('[data-act="ok"]'), btnNo=card.querySelector('[data-act="no"]');
  btnOk.addEventListener('click', async function(){
    if(btnOk.disabled) return;
    btnOk.disabled=true; btnOk.textContent=T('Aplicando…');
    try{
      var resultados=await acoesLib.executar(acoes, ctx, {salvarEAgora: salvarEAgora, renderNotas: renderNotas, renderTarefas: renderTarefas, T: T});
      card.remove();
      var fim=document.createElement('div'); fim.className='ia-msg ia'; fim.textContent=resultados.join('\n')||T('✅ Pronto!');
      hist.appendChild(fim); hist.scrollTop=hist.scrollHeight;
      toast(T('Ações da IA aplicadas — sincronizando'));
      // Abre no editor a nota/lista criada ou alterada, para o usuário ver o
      // resultado em vez de achar que a IA "só falou" e não fez nada.
      var abrirId = resultados.notaId || resultados.listaId;
      var abrirTipo = resultados.notaId ? 'nota' : 'lista';
      if(abrirId && window.snNotas){
        setTimeout(function(){
          try{ window.snNotas.abrir(ctx, abrirTipo, abrirId); }catch(e){}
        }, 220);
      }
    }catch(e){
      btnOk.disabled=false; btnOk.textContent=T('Permitir tudo');
      iaAppend('ia', T('Erro: ')+String(e.message||e).slice(0,200), true);
    }
  });
  btnNo.addEventListener('click', function(){ card.remove(); });
  hist.appendChild(card);
  hist.scrollTop=hist.scrollHeight;
}

// ---- Proposta de edição da IA (cartão de confirmação no chat) ----
function mostrarPropostaEdicao(proposta){
  var hist=$('#iaHistorico'); if(!hist) return;
  var alvo=null;
  var todos=[].concat(store.notas||[], store.listas||[]);
  for(var i=0;i<todos.length;i++){ if(todos[i].id===proposta.alvo){ alvo=todos[i]; break; } }
  var ehLista=alvo && Array.isArray(alvo.itens);
  if(!alvo && proposta.conteudo && !proposta.itens){ /* sem alvo válido: não aplica cegamente */ }
  if(!alvo){ iaAppend('ia',T('Não encontrei a nota/lista que a IA indicou para editar.'),true); return; }
  var card=document.createElement('div');
  card.className='ia-proposta';
  var prev=ehLista
    ? (proposta.itens||[]).map(function(it){ return (it.concluido?'☑ ':'☐ ')+it.texto; }).join('\n')
    : String(proposta.conteudo||'').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim().slice(0,220)+'…';
  card.innerHTML=
    '<div class="ia-proposta-head">✏️ <b>'+esc(Tf(ehLista?'Quer editar esta lista: {titulo}':'Quer editar esta nota: {titulo}', { titulo: alvo.titulo||T('Sem título') }))+'</b></div>'+
    (proposta.explicacao?'<div class="ia-proposta-exp"></div>':'')+
    (proposta.titulo&&proposta.titulo!==(alvo.titulo||'')?'<div class="ia-proposta-tit"></div>':'')+
    '<pre class="ia-proposta-prev"></pre>'+
    '<div class="ia-proposta-acoes">'+
      '<button class="btn prim" data-act="ok">'+esc(T('Aplicar edição'))+'</button>'+
      '<button class="btn ghost" data-act="no">'+esc(T('Não permitir'))+'</button>'+
    '</div>';
  var exp=card.querySelector('.ia-proposta-exp'); if(exp) exp.textContent=proposta.explicacao||'';
  var tit=card.querySelector('.ia-proposta-tit'); if(tit) tit.textContent=T('Título novo: ')+(proposta.titulo||'');
  var prevEl=card.querySelector('.ia-proposta-prev'); if(prevEl) prevEl.textContent=prev||'—';
  var btnOk=card.querySelector('[data-act="ok"]'), btnNo=card.querySelector('[data-act="no"]');
  btnOk.addEventListener('click', function(){
    if(!aplicarPropostaEdicao(proposta, alvo, ehLista)) return;   // alvo sumiu: não fecha o cartão
    card.remove();
    var fim=document.createElement('div'); fim.className='ia-msg ia'; fim.textContent=T('✅ Edição aplicada.'); hist.appendChild(fim); hist.scrollTop=hist.scrollHeight;
  });
  btnNo.addEventListener('click', function(){ card.remove(); });
  hist.appendChild(card);
  hist.scrollTop=hist.scrollHeight;
}

/** Foto do item ANTES da edição — permite "Cancelar alteração da IA" depois. */
function fotoParaDesfazer(alvo, ehLista){
  return {
    id: alvo.id,
    ehLista: ehLista,
    titulo: alvo.titulo,
    conteudo: ehLista ? null : String(alvo.conteudo||''),
    itens: ehLista ? (alvo.itens||[]).map(function(it){ return { id:it.id, texto:it.texto, concluido:!!it.concluido }; }) : null,
  };
}
/** Texto puro da IA -> HTML simples (parágrafos), para aplicar na nota aberta. */
function textoParaHtml(texto){
  return String(texto||'').split(/\n+/).map(function(l){ return l.trim(); }).filter(Boolean)
    .map(function(l){ return '<p>'+esc(l.replace(/^[-*•]\s+/,'• '))+'</p>'; }).join('');
}
/** Recarrega o painel do editor se o item alterado estiver aberto nele. */
function recarregarEditorSeAberto(id){
  try{
    var e=window.snNotas && window.snNotas.getEdit && window.snNotas.getEdit();
    if(e && e.id===id) window.snNotas.abrir(ctx, e.kind, id);
  }catch(err){}
}
/** Cria a linha "Cancelar alteração da IA" no fim do chat. */
function mostrarBotaoDesfazer(foto){
  var hist=$('#iaHistorico'); if(!hist) return;
  var antigo=hist.querySelector('.ia-desfazer'); if(antigo) antigo.remove();
  var row=document.createElement('div');
  row.className='ia-desfazer';
  row.innerHTML='<button class="btn ghost" data-act="undo">'+esc(T('↩️ Cancelar alteração da IA'))+'</button>';
  row.querySelector('[data-act="undo"]').addEventListener('click', function(){
    var alvo=alvoAtual(foto.id);
    if(!alvo){ toast(T('Item não encontrado')); return; }
    alvo.titulo=foto.titulo;
    if(foto.ehLista && foto.itens) alvo.itens=foto.itens;
    else if(!foto.ehLista) alvo.conteudo=foto.conteudo||'';
    salvarEAgora();   // o cancelamento também volta para a nuvem na hora
    try{ renderNotas(); }catch(e){}
    recarregarEditorSeAberto(foto.id);
    row.remove();
    var fim=document.createElement('div'); fim.className='ia-msg ia'; fim.textContent=T('↩️ Alteração cancelada — voltou ao que era.');
    hist.appendChild(fim); hist.scrollTop=hist.scrollHeight;
    toast(T('Alteração da IA cancelada'));
  });
  hist.appendChild(row);
  hist.scrollTop=hist.scrollHeight;
}

/** Sem bloco JSON: a IA só escreveu texto — oferece aplicar na NOTA ABERTA. */
function mostrarSugestaoEdicao(texto){
  var hist=$('#iaHistorico'); if(!hist) return;
  var e=null; try{ e=window.snNotas && window.snNotas.getEdit && window.snNotas.getEdit(); }catch(err){}
  if(!e || e.kind!=='nota'){
    iaAppend('ia',T('A IA não devolveu a edição pronta. Abra a nota que deseja alterar e peça de novo.'),true);
    return;
  }
  var alvo=null, notas=store.notas||[];
  for(var i=0;i<notas.length;i++){ if(notas[i].id===e.id){ alvo=notas[i]; break; } }
  if(!alvo) return;
  // Segurança: nunca aplicar uma FRASE DA IA como se fosse a nota inteira.
  // Foi assim que "Vou adicionar a tag **pai**..." apagou o texto original.
  var textoLimpo=String(texto||'').trim();
  var atualTxt=String(alvo.conteudo||'').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim();
  var novoTxt=textoLimpo.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim();
  var pareceFala=/^(vou|irei|posso|claro|pronto|feito|desculpe|não consegui|nao consegui)\b/i.test(textoLimpo) ||
    /adicion(ar|ei|ando)\s+(a\s+)?(tag|hashtag)/i.test(textoLimpo) ||
    /^(a|o)\s+nota\s+["“]/i.test(textoLimpo);
  if(pareceFala || (atualTxt.length>200 && novoTxt.length<80)){
    iaAppend('ia', T('A IA não devolveu a nota completa. Peça de novo — ex.: “adicione a tag #pai mantendo o texto da nota”.'), true);
    return;
  }
  var card=document.createElement('div');
  card.className='ia-proposta';
  card.innerHTML=
    '<div class="ia-proposta-head">✨ <b>'+esc(Tf('Aplicar este texto na nota: {titulo}', { titulo: alvo.titulo||T('Sem título') }))+'</b></div>'+
    '<pre class="ia-proposta-prev"></pre>'+
    '<div class="ia-proposta-acoes">'+
      '<button class="btn prim" data-act="ok">'+esc(T('Permitir'))+'</button>'+
      '<button class="btn ghost" data-act="no">'+esc(T('Não permitir'))+'</button>'+
    '</div>';
  card.querySelector('.ia-proposta-prev').textContent=String(texto||'').replace(/<[^>]+>/g,' ').slice(0,400);
  card.querySelector('[data-act="ok"]').addEventListener('click', function(){
    var item=alvoAtual(alvo.id) || alvo;   // pull no meio do caminho troca o objeto
    var foto=fotoParaDesfazer(item,false);
    item.conteudo=(window.iaDesktop && window.iaDesktop.conteudoAplicado)
      ? window.iaDesktop.conteudoAplicado(texto, item.titulo, item.id, foto.titulo)
      : textoParaHtml(texto);
    item.data=hoje();
    salvarEAgora();   // a edição da IA vai para a nuvem na hora
    try{ renderNotas(); }catch(err){}
    recarregarEditorSeAberto(item.id);
    card.remove();
    var fim=document.createElement('div'); fim.className='ia-msg ia'; fim.textContent=T('✅ Texto aplicado na nota.');
    hist.appendChild(fim); hist.scrollTop=hist.scrollHeight;
    toast(T('IA editou: ')+(item.titulo||T('Nota')));
    mostrarBotaoDesfazer(foto);
  });
  card.querySelector('[data-act="no"]').addEventListener('click', function(){ card.remove(); });
  hist.appendChild(card);
  hist.scrollTop=hist.scrollHeight;
}

function aplicarPropostaEdicao(proposta, alvo, ehLista){
  // O cartão pode ter ficado aberto enquanto um pull chegava: pega o item pelo
  // id na hora de aplicar, senão a edição cairia num objeto órfão e sumiria.
  var item=alvoAtual(alvo && alvo.id) || alvo;
  if(!item){ toast(T('Item não encontrado')); return false; }
  var foto=fotoParaDesfazer(item, ehLista);
  if(proposta.titulo && String(proposta.titulo).trim()) item.titulo=String(proposta.titulo).trim();
  if(ehLista && Array.isArray(proposta.itens)){
    item.itens=proposta.itens.map(function(it){ return { id: uid(), texto: it.texto, concluido: !!it.concluido }; });
  } else if(!ehLista && proposta.conteudo){
    // ia.js devolve o conteúdo já pronto: mídia original preservada, sem frases
    // da IA, sem repetir o título e garantidamente em HTML.
    item.conteudo = (window.iaDesktop && window.iaDesktop.conteudoAplicado)
      ? window.iaDesktop.conteudoAplicado(proposta.conteudo, item.titulo, item.id, foto.titulo)
      : String(proposta.conteudo);
    item.data=hoje();
  }
  salvarEAgora();   // a edição da IA vai para a nuvem na hora
  try{ renderNotas(); }catch(e){}
  recarregarEditorSeAberto(item.id);
  toast(T('IA editou: ')+(item.titulo||T('Nota')));
  mostrarBotaoDesfazer(foto);
  return true;
}
var btnIaEnviar=$('#btnIaEnviar'), iaInput=$('#iaInput');
if(btnIaEnviar) btnIaEnviar.addEventListener('click', iaEnviar);
if(iaInput) iaInput.addEventListener('keydown', function(e){ if(e.key==='Enter'&&!e.shiftKey){ e.preventDefault(); iaEnviar(); } });

// ---- Alarme som + toast ----
function mostrarAlarme(payload){
  var at=$('#alarmToast'), atT=$('#alarmTitulo'), atH=$('#alarmHora');
  if(atT) atT.textContent=payload.titulo||T('Tarefa');
  if(atH) atH.textContent=(payload.recorrencia||'')+(payload.horario?' · '+payload.horario:'');
  if(at){ at.style.display='flex'; at.classList.add('tocando'); }
  if(window.Movimento) window.Movimento.alarmeIn('#alarmToast');
  var som=(config&&config.somAlarme)||'classico';
  if(window.alarmeSom) try{ window.alarmeSom.tocar(som); }catch(e){}
}
function fecharAlarme(){
  var at=$('#alarmToast'); if(at){ at.style.display='none'; at.classList.remove('tocando'); }
  if(window.alarmeSom) try{ window.alarmeSom.parar(); }catch(e){}
}
if(S.onAlarme) S.onAlarme(function(payload){ mostrarAlarme(payload); });
var alarmOkEl=$('#alarmOk'), alarmFecharEl=$('#alarmFechar'), alarmSonecaEl=$('#alarmSoneca');
if(alarmOkEl) alarmOkEl.addEventListener('click', fecharAlarme);
if(alarmFecharEl) alarmFecharEl.addEventListener('click', fecharAlarme);
if(alarmSonecaEl) alarmSonecaEl.addEventListener('click', async function(){
  var atT=$('#alarmTitulo'); var titulo=atT?atT.textContent:''; var tt=(store.tarefas||[]).find(function(x){ return x.titulo===titulo; });
  var mins=(config&&config.tempoSoneca)||10;
  if(tt){ var q=Date.now()+mins*60*1000; try{ await S.alarme.agendar(tt.id, tt.titulo, q, T('Uma vez'), tt.horario);}catch(e){} toast(T('Soneca: ')+mins+' min'); }
  fecharAlarme();
});

async function carregar(){
  function idiomaDoSistema(){
    // Idioma do Windows/navegador: pt* → pt · es* → es · resto → en (universal)
    try{
      var nav=(navigator.languages && navigator.languages[0]) || navigator.language || '';
      var cod=String(nav).toLowerCase().split(/[-_]/)[0];
      if(cod==='pt') return 'pt';
      if(cod==='es') return 'es';
    }catch(e){}
    return 'en';
  }
  try{
    store=await S.storeLer();
    config=store.config || await S.configLer().catch(function(){return null;}) || store.config;
    if(!config) config={ temaEscuro:true, idioma:idiomaDoSistema(), chaveIA:'', pinDesbloqueio:'', exigirBiometriaApp:false, tempoBloqueio:0, tempoSoneca:10, somAlarme:'classico', exibirAjudaFAB:true };
    if(!config.idioma) config.idioma=idiomaDoSistema();
    // MIGRAÇÃO (mesma do celular): config que veio da nuvem podia trazer idioma
    // de outro aparelho. Sem escolha manual declarada (versão 2 da lógica),
    // segue o idioma do Windows uma única vez e destrava quem ficou em inglês.
    if(config.idiomaEscolhido && config.idiomaEscolhaVersao!==2) config.idiomaEscolhido=false;
    config.idiomaEscolhaVersao=2;
    if(!config.idiomaEscolhido) config.idioma=idiomaDoSistema();
    if(store.chaveIA && !config.chaveIA) config.chaveIA=store.chaveIA;
    // ISOLAMENTO DE CONTAS: o store pertence a uma conta ('local' = offline).
    store.conta=store.conta||'local';
    await isolarContaSeTrocou();
  }catch(e){ console.error('storeLer',e); store={notas:[],listas:[],pastas:[],tarefas:[],chaveIA:'',config:null}; config={ temaEscuro:true, idioma:idiomaDoSistema(), chaveIA:'', pinDesbloqueio:'', exigirBiometriaApp:false, tempoBloqueio:0, tempoSoneca:10, somAlarme:'classico' }; }
  store.notas=Array.isArray(store.notas)?store.notas:[]; store.listas=Array.isArray(store.listas)?store.listas:[]; store.pastas=Array.isArray(store.pastas)?store.pastas:[]; store.tarefas=Array.isArray(store.tarefas)?store.tarefas:[]; 
  aplicarTema();
  // idioma: aplica antes do primeiro render (I18N traduz o HTML estático)
  if(window.I18N) window.I18N.definir(config.idioma||idiomaDoSistema());
  // Estado inicial é "o que já está aqui": o merge é quem decide o que a nuvem
  // acrescenta. Antes o boot SUBSTITUÍA o store inteiro pelo backup — nota
  // criada offline/não logado era apagada ao abrir o app logado.
  if(window.Merge) window.Merge.registrar(store);
  // Exclusões antigas (>60 dias) já circularam por todos os aparelhos: limpa para
  // o registro não crescer para sempre.
  try{ if(window.Tombstones) window.Tombstones.podar(); }catch(e){}
  var u=await S.googleUsuario().catch(function(){return null;});
  if(u && u.email){ try{
    var m0=await S.syncMeta().catch(function(){return null;});
    var metaIso0=(m0 && m0.ok && m0.meta && m0.meta.modifiedTime)||null;
    if(metaIso0 && metaIso0!==metaDrive()){
      var r=await S.syncBaixar();
      if(r && r.ok && r.dados){
        var rec=await reconciliarComNuvem(r.dados, metaIso0);
        if(rec.localVenceu) await syncEnviar();
      }
    }
  }catch(e){ console.error('syncBaixar inicial',e); } }
  await reagendarTarefas();
  renderNotas(); renderTarefas(); renderConfig();
  if(deveBloquear()) mostrarBloqueio();
  else agendarBloqueio();
}

// Liga domínios
if(window.snNotas && window.snNotas.bind) window.snNotas.bind(ctx);
if(window.snTarefas && window.snTarefas.bind) window.snTarefas.bind(ctx);
if(window.snConfig && window.snConfig.bind) window.snConfig.bind(ctx);
// ===================== ATALHOS DE TECLADO + PALETA DE COMANDOS =====================
// Combos novos, sem colisão com os atalhos que o app já tinha
// (Ctrl+N nova nota, Ctrl+F buscar, Ctrl+S salvar, Esc fechar).
var ATALHOS = [
  { grupo:'Geral', itens:[
    { teclas:['Ctrl','Shift','P'], key:'p', ctrl:1, shift:1, desc:'Paleta de comandos', cmd:'paleta' },
    { teclas:['Ctrl','/'],         key:'/', ctrl:1,             desc:'Mostrar atalhos (F1 também)', cmd:'ajuda' },
    { teclas:['Ctrl',','],         key:',', ctrl:1,             desc:'Abrir Configurações', cmd:'config' }
  ]},
  { grupo:'Criar', itens:[
    { teclas:['Ctrl','N'],         key:'n', ctrl:1,             desc:'Nova nota', cmd:'nova-nota' },
    { teclas:['Ctrl','Shift','N'], key:'n', ctrl:1, shift:1,    desc:'Nova pasta', cmd:'nova-pasta' },
    { teclas:['Ctrl','Shift','L'], key:'l', ctrl:1, shift:1,    desc:'Nova lista', cmd:'nova-lista' },
    { teclas:['Ctrl','Shift','T'], key:'t', ctrl:1, shift:1,    desc:'Nova tarefa', cmd:'nova-tarefa' }
  ]},
  { grupo:'Navegar', itens:[
    { teclas:['Ctrl','1'], key:'1', ctrl:1, desc:'Todas as notas', cmd:'todas' },
    { teclas:['Ctrl','2'], key:'2', ctrl:1, desc:'Notas fixadas', cmd:'fixadas' },
    { teclas:['Ctrl','3'], key:'3', ctrl:1, desc:'Tarefas', cmd:'tarefas' },
    { teclas:['Ctrl','4'], key:'4', ctrl:1, desc:'Assistente IA', cmd:'ia' },
    { teclas:['Ctrl','B'], key:'b', ctrl:1, desc:'Mostrar/ocultar barra lateral', cmd:'sidebar' }
  ]},
  { grupo:'Organização', itens:[
    { teclas:['F2'],              key:'f2',                    desc:'Renomear nota aberta', cmd:'renomear' },
    { teclas:['Ctrl','Shift','V'], key:'v', ctrl:1, shift:1, desc:'Alternar grade/lista', cmd:'grade-lista' },
    { teclas:['Ctrl','Shift','D'], key:'d', ctrl:1, shift:1, desc:'Alternar tema claro/escuro', cmd:'tema' }
  ]},
  { grupo:'Dados', itens:[
    { teclas:['Ctrl','S'],         key:'s', ctrl:1,             desc:'Salvar nota aberta', cmd:'salvar' },
    { teclas:['Ctrl','Shift','S'], key:'s', ctrl:1, shift:1,    desc:'Sincronizar com o Drive', cmd:'sync' },
    { teclas:['Ctrl','F'],         key:'f', ctrl:1,             desc:'Buscar notas', cmd:'busca' },
    { teclas:['Esc'],              desc:'Fechar editor, modais e paleta' },
    { teclas:['Ctrl','W'],         key:'w', ctrl:1,             desc:'Fechar apenas o editor aberto', cmd:'fechar' },
    { teclas:['Ctrl','Alt','L'],   key:'l', ctrl:1, alt:1,      desc:'Bloquear o app agora', cmd:'bloquear' }
  ]}
];

// Atalhos editáveis: guarda só o que o usuário mudou (por PC, nunca sincroniza).
var ATALHOS_PADRAO = JSON.parse(JSON.stringify(ATALHOS));
var ATALHOS_CUSTOM = {};
try{ ATALHOS_CUSTOM = JSON.parse(localStorage.getItem('snAtalhosCustom')||'{}') || {}; }catch(e){ ATALHOS_CUSTOM={}; }

function acharItemAtalho(cmd){
  for(var g=0; g<ATALHOS.length; g++){
    var itens=ATALHOS[g].itens;
    for(var i=0;i<itens.length;i++){ if(itens[i].cmd===cmd) return itens[i]; }
  }
  return null;
}
function aplicarAtalhosCustom(){
  ATALHOS.forEach(function(g,gi){
    g.itens.forEach(function(it,ii){
      if(!it.cmd) return;
      var def=ATALHOS_PADRAO[gi].itens[ii];
      it.key=def.key; it.ctrl=def.ctrl?1:0; it.shift=def.shift?1:0; it.alt=def.alt?1:0;
      it.teclas=(def.teclas||[]).slice();
      if(Object.prototype.hasOwnProperty.call(ATALHOS_CUSTOM, it.cmd)){
        var c=ATALHOS_CUSTOM[it.cmd];
        if(c && c.key){
          it.key=c.key; it.ctrl=c.ctrl?1:0; it.shift=c.shift?1:0; it.alt=c.alt?1:0;
          it.teclas=Array.isArray(c.teclas)&&c.teclas.length?c.teclas.slice():teclasDeCombo(c);
        } else {
          it.key=''; it.ctrl=0; it.shift=0; it.alt=0; it.teclas=[];
        }
      }
    });
  });
}
function teclasDeCombo(c){
  var t=[];
  if(c.ctrl) t.push('Ctrl');
  if(c.alt) t.push('Alt');
  if(c.shift) t.push('Shift');
  t.push(String(c.key||'').length===1 ? String(c.key).toUpperCase() : String(c.key||''));
  return t;
}
function persistirAtalhos(){ try{ localStorage.setItem('snAtalhosCustom', JSON.stringify(ATALHOS_CUSTOM)); }catch(e){} }
function definirAtalhoCustom(cmd, combo){
  if(combo){
    ATALHOS_CUSTOM[cmd]={ key:combo.key, ctrl:combo.ctrl?1:0, shift:combo.shift?1:0, alt:combo.alt?1:0, teclas:combo.teclas };
  } else {
    ATALHOS_CUSTOM[cmd]=null;
  }
  persistirAtalhos();
  aplicarAtalhosCustom();
  atualizarDicaAtalhos();
}
function restaurarAtalhosCustom(){
  ATALHOS_CUSTOM={};
  try{ localStorage.removeItem('snAtalhosCustom'); }catch(e){}
  aplicarAtalhosCustom();
  atualizarDicaAtalhos();
}
function atalhoEmUso(combo, cmdIgnorar){
  var achado=null;
  ATALHOS.forEach(function(g){
    g.itens.forEach(function(it){
      if(achado || !it.cmd || it.cmd===cmdIgnorar || !it.key) return;
      if(it.key===combo.key && !!it.ctrl===!!combo.ctrl && !!it.shift===!!combo.shift && !!it.alt===!!combo.alt) achado=it;
    });
  });
  return achado;
}
function nomeTecla(e){
  var k=String(e.key||'');
  var low=k.toLowerCase();
  var mapa={ ' ':'Espaço', 'escape':'Esc', 'arrowup':'↑', 'arrowdown':'↓', 'arrowleft':'←', 'arrowright':'→',
             'delete':'Del', 'backspace':'Backspace', 'enter':'Enter', 'tab':'Tab', 'home':'Home', 'end':'End',
             'pageup':'PgUp', 'pagedown':'PgDn', 'insert':'Ins' };
  if(mapa[low]) return { key:low, nome:mapa[low] };
  if(low.length===1) return { key:low, nome:k.toUpperCase() };
  return { key:low, nome:k.toUpperCase() };
}
function comboDoEvento(e){
  var t=nomeTecla(e); if(!t || !t.key) return null;
  var ctrl=!!(e.ctrlKey||e.metaKey);
  var teclas=[];
  if(ctrl) teclas.push('Ctrl');
  if(e.altKey) teclas.push('Alt');
  if(e.shiftKey) teclas.push('Shift');
  teclas.push(t.nome);
  return { key:t.key, ctrl:ctrl, shift:!!e.shiftKey, alt:!!e.altKey, teclas:teclas };
}
function atualizarDicaAtalhos(){
  var el=$('#hintAtalhos'); if(!el) return;
  var itens=['paleta','ajuda','nova-nota','fechar'];
  var rotulos={ 'paleta':'paleta de comandos', 'ajuda':'todos os atalhos', 'nova-nota':'nova nota', 'fechar':'fechar editor' };
  var partes=[];
  itens.forEach(function(cmd){
    var it=acharItemAtalho(cmd);
    if(!it || !it.teclas || !it.teclas.length) return;
    partes.push(it.teclas.map(function(k){ return '<span class="kbd">'+esc(k)+'</span>'; }).join(' + ')+' '+T(rotulos[cmd]));
  });
  if(partes.length) el.innerHTML=partes.join(' · ');
}

aplicarAtalhosCustom();
atualizarDicaAtalhos();

function estaDigitando(el){
  if(!el) return false;
  var tag=(el.tagName||'').toLowerCase();
  return tag==='input' || tag==='textarea' || tag==='select' || el.isContentEditable===true;
}
var PROIBIDOS_DIGITANDO={ 'nova-nota':1, 'nova-lista':1, 'nova-pasta':1, 'nova-tarefa':1, 'sidebar':1, 'tema':1, 'grade-lista':1 };

function irPara(vista){ var el=document.querySelector('.nav-item[data-view="'+vista+'"]'); if(el) el.click(); }

function executarComando(id){
  switch(id){
    case 'paleta': abrirPaleta(); break;
    case 'ajuda': abrirAtalhos(); break;
    case 'config': irPara('config'); break;
    case 'todas': irPara('todas'); break;
    case 'fixadas': irPara('fixadas'); break;
    case 'tarefas': irPara('tarefas'); break;
    case 'ia': irPara('ia'); break;
    case 'nova-nota':
      irPara('todas');
      setTimeout(function(){ if(window.snNotas) window.snNotas.nova(ctx); }, 20);
      break;
    case 'nova-lista':
      irPara('todas');
      setTimeout(function(){ if(window.snNotas) window.snNotas.novaLista(ctx); }, 20);
      break;
    case 'nova-pasta': abrirModalNovaPasta(); break;
    case 'nova-tarefa':
      irPara('tarefas');
      setTimeout(function(){ var i=$('#tarefaTitulo'); if(i) i.focus(); }, 60);
      break;
    case 'busca': if(busca){ busca.focus(); if(busca.select) busca.select(); } break;
    case 'salvar':
      var edS=window.snNotas && window.snNotas.getEdit && window.snNotas.getEdit();
      if(edS && window.snNotas){ window.snNotas.salvarConteudo(ctx); toast(T('Salvo · sincronizando…')); }
      else toast(T('Nenhum editor aberto'));
      break;
    case 'sync': try{ syncBaixar(); }catch(e){} break;
    case 'tema':
      var escuro=!config || config.temaEscuro!==false;
      salvarConfigPatch({ temaEscuro: !escuro });
      toast(!escuro ? T('Tema escuro') : T('Tema claro'));
      if(view==='config') renderConfig();
      break;
    case 'grade-lista':
      var g=$('#grid');
      var emLista=!!(g && g.classList.contains('lista'));
      var alvo=emLista ? $('#btnGrid') : $('#btnLista');
      if(alvo) alvo.click();
      break;
    case 'renomear':
      var edv=$('#editor'), edt=$('#edTitulo');
      if(edv && edv.style.display!=='none' && edt){ edt.focus(); if(edt.select) edt.select(); }
      else toast(T('Abra uma nota para renomear'));
      break;
    case 'sidebar':
      var sh=$('#shell');
      if(sh){
        sh.classList.toggle('sn-sem-sidebar');
        var oculta=sh.classList.contains('sn-sem-sidebar');
        try{ localStorage.setItem('snSidebarOculta', oculta?'1':'0'); }catch(e){}
      }
      break;
    case 'bloquear':
      if(deveBloquear()) mostrarBloqueio();
      else toast(T('Defina um PIN em Configurações → Segurança para bloquear'));
      break;
    case 'fechar':
      var ed=$('#editor');
      if(ed && ed.style.display!=='none' && window.snNotas){ window.snNotas.salvarEFechar(ctx); }
      else toast(T('Nenhum editor aberto'));
      break;
  }
}

function combinaAtalho(e, it){
  if(!it || !it.key) return false;
  var ctrl=!!(e.ctrlKey||e.metaKey);
  if(!!it.ctrl!==ctrl) return false;
  if(!!it.shift!==!!e.shiftKey) return false;
  if(!!it.alt!==!!e.altKey) return false;
  return String(e.key||'').toLowerCase()===it.key;
}
function acharAtalho(e){
  for(var g=0; g<ATALHOS.length; g++){
    var itens=ATALHOS[g].itens;
    for(var i=0;i<itens.length;i++){ if(itens[i].cmd && combinaAtalho(e, itens[i])) return itens[i]; }
  }
  // F1 é alias fixo de "Mostrar atalhos" (não aparece como linha editável).
  if(!e.ctrlKey && !e.altKey && !e.shiftKey && String(e.key||'').toLowerCase()==='f1') return acharItemAtalho('ajuda');
  return null;
}
function overlayAberto(){
  var p=$('#paletaOverlay'), a=$('#atalhosOverlay');
  return !!((p && p.style.display==='flex') || (a && a.style.display==='flex'));
}

// ---------- Edição de atalhos ----------
var capturaCmd=null;
function iniciarCapturaAtalho(cmd){
  var ov=$('#atalhosOverlay');
  if(!ov || ov.style.display!=='flex') abrirAtalhos();
  capturaCmd=cmd;
  var inp=$('#atalhosBusca'); if(inp) inp.blur();
  renderAtalhos(inp ? inp.value : '');
  setTimeout(function(){
    var lista=$('#atalhosLista');
    var b=lista && lista.querySelector('button.sn-atalho-keys.capturando');
    if(!lista || !b) return;
    var lr=lista.getBoundingClientRect(), br=b.getBoundingClientRect();
    if(br.top < lr.top || br.bottom > lr.bottom){
      lista.scrollTop += (br.top - lr.top) - Math.max(16, (lr.height - br.height)/2);
    }
  }, 40);
}
function cancelarCapturaAtalho(){
  if(!capturaCmd) return;
  capturaCmd=null;
  var inp=$('#atalhosBusca');
  renderAtalhos(inp ? inp.value : '');
}

document.addEventListener('keydown', function(e){
  if(bloqueioAtivo){
    if((e.ctrlKey||e.metaKey) && String(e.key||'').toLowerCase()==='w'){ e.preventDefault(); e.stopPropagation(); }
    return;
  }
  var pinOv=$('#pinOverlay');
  if(pinOv && pinOv.style.display==='flex'){
    if((e.ctrlKey||e.metaKey) && String(e.key||'').toLowerCase()==='w'){ e.preventDefault(); e.stopPropagation(); }
    return;
  }
  if(capturaCmd){
    if(/^(Control|Shift|Alt|Meta|OS|CapsLock)$/i.test(e.key||'')) return;
    e.preventDefault(); e.stopPropagation();
    if(e.key==='Escape'){ cancelarCapturaAtalho(); return; }
    var alvo=acharItemAtalho(capturaCmd);
    if(e.key==='Backspace' || e.key==='Delete'){
      definirAtalhoCustom(capturaCmd, null);
      capturaCmd=null;
      var inpB=$('#atalhosBusca'); renderAtalhos(inpB ? inpB.value : '');
      toast(T('Atalho removido')+(alvo?': '+alvo.desc:''));
      return;
    }
    var combo=comboDoEvento(e);
    if(!combo || !combo.key) return;
    if(!combo.ctrl && !combo.alt && !/^f\d{1,2}$/.test(combo.key)){
      toast(T('Use Ctrl ou Alt junto, ou uma tecla F1–F12'));
      return;
    }
    var conflito=atalhoEmUso(combo, capturaCmd);
    if(conflito){ toast(T('Esse atalho já é usado por: ')+conflito.desc); return; }
    definirAtalhoCustom(capturaCmd, combo);
    capturaCmd=null;
    var inpC=$('#atalhosBusca'); renderAtalhos(inpC ? inpC.value : '');
    toast(T('Atalho atualizado')+(alvo?': '+alvo.desc:''));
    return;
  }
  var p=$('#paletaOverlay'), a=$('#atalhosOverlay');
  if(p && p.style.display==='flex'){
    if(e.key==='Escape'){ e.preventDefault(); e.stopPropagation(); fecharPaleta(); return; }
    // Enquanto a paleta está aberta, combos não vazam para o app.
    if((e.ctrlKey||e.metaKey) && !/^[cvaxz]$/i.test(e.key||'')){ e.stopPropagation(); if(/^w$/i.test(e.key||'')) e.preventDefault(); }
    return;
  }
  if(a && a.style.display==='flex'){
    if(e.key==='Escape'){ e.preventDefault(); e.stopPropagation(); fecharAtalhos(); return; }
    if((e.ctrlKey||e.metaKey) && !/^[cvaxz]$/i.test(e.key||'')){ e.stopPropagation(); if(/^w$/i.test(e.key||'')) e.preventDefault(); }
    return;
  }
  var it=acharAtalho(e);
  if(!it) return;
  if(estaDigitando(e.target) && PROIBIDOS_DIGITANDO[it.cmd]){ e.stopPropagation(); return; }
  e.preventDefault();
  e.stopPropagation();
  executarComando(it.cmd);
}, true);

// ---------- Paleta de comandos ----------
var paletaTodos=[], paletaItens=[], paletaIdx=0;

function normalizarTexto(s){
  try{ return String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase(); }
  catch(e){ return String(s||'').toLowerCase(); }
}
function iconePaleta(tipo){
  var d={
    'Nota':'<rect x="5" y="3" width="14" height="18" rx="2.5"/><path d="M8.5 8h7M8.5 12h7M8.5 16h4"/>',
    'Lista':'<path d="M4 6.5l1.6 1.6L8.5 5"/><path d="M4 12.5l1.6 1.6L8.5 11"/><path d="M4 18.5l1.6 1.6L8.5 17"/><path d="M12 7h8M12 13h8M12 19h8"/>',
    'Pasta':'<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z"/>',
    'Comando':'<path d="M9 6a3 3 0 1 0-3 3h12a3 3 0 1 0-3-3v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3V6z"/>'
  };
  return '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(d[tipo]||d['Comando'])+'</svg>';
}
function montarItensPaleta(){
  var out=[], vistos={};
  ATALHOS.forEach(function(g){
    g.itens.forEach(function(it){
      if(!it.cmd || it.cmd==='paleta' || vistos[it.cmd]) return;
      vistos[it.cmd]=1;
      out.push({ tipo:'Comando', titulo:it.desc, teclas:it.teclas, run:function(){ executarComando(it.cmd); } });
    });
  });
  (store.notas||[]).forEach(function(n){
    out.push({ tipo:'Nota', titulo:n.titulo||T('Sem título'), teclas:[], run:function(){
      irPara('todas');
      setTimeout(function(){ if(window.snNotas) window.snNotas.abrir(ctx,'nota',n.id); }, 20);
    }});
  });
  (store.listas||[]).forEach(function(l){
    out.push({ tipo:'Lista', titulo:l.titulo||T('Lista'), teclas:[], run:function(){
      irPara('todas');
      setTimeout(function(){ if(window.snNotas) window.snNotas.abrir(ctx,'lista',l.id); }, 20);
    }});
  });
  (store.pastas||[]).forEach(function(p){
    out.push({ tipo:'Pasta', titulo:p.nome||T('Pasta'), teclas:[], run:function(){
      ctx.pastaAtiva=p.id; ctx.view='pasta';
      document.querySelectorAll('.nav-item').forEach(function(x){ x.classList.remove('ativo'); });
      var tv=$('#tituloView'); if(tv) tv.textContent=p.nome;
      ctx.showView('pasta'); renderNotas();
    }});
  });
  return out;
}
function renderPaleta(q){
  var lista=$('#paletaLista'); if(!lista) return;
  var termos=normalizarTexto(q).split(/\s+/).filter(Boolean);
  paletaItens=paletaTodos.filter(function(it){
    if(!termos.length) return true;
    var alvo=normalizarTexto(it.titulo+' '+it.tipo);
    return termos.every(function(t){ return alvo.indexOf(t)>=0; });
  }).slice(0,80);
  if(paletaIdx>=paletaItens.length) paletaIdx=Math.max(0, paletaItens.length-1);
  if(!paletaItens.length){
    lista.innerHTML='<div class="sn-paleta-vazio">Nenhum resultado para “'+esc(q)+'”</div>';
    return;
  }
  lista.innerHTML=paletaItens.map(function(it,i){
    var teclas=(it.teclas&&it.teclas.length) ? '<span class="sn-paleta-teclas">'+it.teclas.map(function(k){ return '<kbd>'+esc(k)+'</kbd>'; }).join('')+'</span>' : '';
    return '<div class="sn-paleta-item'+(i===paletaIdx?' sel':'')+'" data-i="'+i+'" role="option">'+
      '<span class="sn-paleta-ico">'+iconePaleta(it.tipo)+'</span>'+
      '<span class="sn-paleta-txt"><b>'+esc(it.titulo)+'</b><small>'+it.tipo+'</small></span>'+
      teclas+
    '</div>';
  }).join('');
}
function selecionarItemPaleta(novo){
  if(!paletaItens.length) return;
  paletaIdx=(novo+paletaItens.length)%paletaItens.length;
  var lista=$('#paletaLista'); if(!lista) return;
  var itens=lista.querySelectorAll('.sn-paleta-item');
  for(var i=0;i<itens.length;i++) itens[i].classList.toggle('sel', i===paletaIdx);
  var sel=itens[paletaIdx]; if(sel && sel.scrollIntoView) sel.scrollIntoView({ block:'nearest' });
}
function executarItemPaleta(i){
  var it=paletaItens[i];
  if(!it) return;
  fecharPaleta();
  setTimeout(function(){ it.run(); }, 10);
}
function abrirPaleta(){
  var ov=$('#paletaOverlay'); if(!ov) return;
  paletaTodos=montarItensPaleta();
  paletaIdx=0;
  ov.style.display='flex';
  var inp=$('#paletaInput'); if(inp) inp.value='';
  renderPaleta('');
  setTimeout(function(){ var i=$('#paletaInput'); if(i) i.focus(); }, 30);
}
function fecharPaleta(){ var ov=$('#paletaOverlay'); if(ov) ov.style.display='none'; }

(function ligarPaleta(){
  var ov=$('#paletaOverlay'), inp=$('#paletaInput'), lista=$('#paletaLista');
  if(!ov) return;
  if(inp){
    inp.addEventListener('input', function(){ paletaIdx=0; renderPaleta(inp.value); });
    inp.addEventListener('keydown', function(e){
      if(e.key==='ArrowDown'){ e.preventDefault(); selecionarItemPaleta(paletaIdx+1); }
      else if(e.key==='ArrowUp'){ e.preventDefault(); selecionarItemPaleta(paletaIdx-1); }
      else if(e.key==='Enter'){ e.preventDefault(); executarItemPaleta(paletaIdx); }
      else if(e.key==='Escape'){ e.preventDefault(); fecharPaleta(); }
    });
  }
  if(lista) lista.addEventListener('click', function(e){
    var el=e.target.closest ? e.target.closest('.sn-paleta-item') : null;
    if(!el) return;
    executarItemPaleta(parseInt(el.getAttribute('data-i'),10)||0);
  });
  ov.addEventListener('mousedown', function(e){ if(e.target===ov) fecharPaleta(); });
})();

// ---------- Tela de atalhos ----------
function renderAtalhos(q){
  var lista=$('#atalhosLista'); if(!lista) return;
  var dica=$('#atalhosDica');
  if(dica){
    dica.innerHTML = capturaCmd
      ? '<span class="sn-captura">Pressione a combinação desejada…</span> <span class="sn-atalhos-dica"><kbd>Esc</kbd> cancela</span>'
      : 'Clique em um atalho para alterar. <span class="sn-atalhos-dica"><kbd>Backspace</kbd> remove · <kbd>Esc</kbd> cancela</span>';
  }
  var termos=normalizarTexto(q).split(/\s+/).filter(Boolean);
  var html='';
  ATALHOS.forEach(function(g){
    var itens=g.itens.filter(function(it){
      if(!termos.length) return true;
      var alvo=normalizarTexto(it.desc+' '+it.teclas.join(' ')+' '+g.grupo);
      return termos.every(function(t){ return alvo.indexOf(t)>=0; });
    });
    if(!itens.length) return;
    html+='<div class="sn-atalhos-grupo"><h4>'+esc(g.grupo)+'</h4>';
    itens.forEach(function(it){
      var keys=(it.teclas&&it.teclas.length)
        ? it.teclas.map(function(k){ return '<kbd>'+esc(k)+'</kbd>'; }).join('')
        : '<span class="sn-sem-atalho">sem atalho</span>';
      var emCaptura=!!(capturaCmd && it.cmd===capturaCmd);
      if(it.cmd){
        html+='<div class="sn-atalho-linha'+(emCaptura?' editando':'')+'"><span>'+esc(it.desc)+'</span>'+
          '<button type="button" class="sn-atalho-keys'+(emCaptura?' capturando':'')+'" data-cmd="'+esc(it.cmd)+'" title="Clique para alterar">'+
          (emCaptura ? '<span class="sn-captura">Pressione…</span>' : keys)+
          '</button></div>';
      } else {
        html+='<div class="sn-atalho-linha"><span>'+esc(it.desc)+'</span><span class="sn-atalho-keys">'+keys+'</span></div>';
      }
    });
    html+='</div>';
  });
  lista.innerHTML=html || '<div class="sn-paleta-vazio">Nenhum atalho encontrado.</div>';
}
function abrirAtalhos(){
  var ov=$('#atalhosOverlay'); if(!ov) return;
  ov.style.display='flex';
  capturaCmd=null;
  var inp=$('#atalhosBusca'); if(inp) inp.value='';
  renderAtalhos('');
  setTimeout(function(){ var i=$('#atalhosBusca'); if(i) i.focus(); }, 30);
}
function fecharAtalhos(){ capturaCmd=null; var ov=$('#atalhosOverlay'); if(ov) ov.style.display='none'; }

(function ligarAtalhos(){
  var ov=$('#atalhosOverlay'), inp=$('#atalhosBusca'), btn=$('#atalhosFechar'), lista=$('#atalhosLista'), rst=$('#atalhosReset');
  if(!ov) return;
  if(inp) inp.addEventListener('input', function(){ renderAtalhos(inp.value); });
  if(btn) btn.addEventListener('click', fecharAtalhos);
  if(rst) rst.addEventListener('click', function(){
    capturaCmd=null;
    restaurarAtalhosCustom();
    renderAtalhos(inp ? inp.value : '');
    toast(T('Atalhos restaurados'));
  });
  if(lista) lista.addEventListener('click', function(e){
    var b=e.target && e.target.closest ? e.target.closest('button.sn-atalho-keys[data-cmd]') : null;
    if(!b) return;
    iniciarCapturaAtalho(b.getAttribute('data-cmd'));
  });
  ov.addEventListener('mousedown', function(e){ if(e.target===ov) fecharAtalhos(); });
})();

try{ if(localStorage.getItem('snSidebarOculta')==='1'){ var shellIni=$('#shell'); if(shellIni) shellIni.classList.add('sn-sem-sidebar'); } }catch(e){}
var hintAtalhos=$('#hintAtalhos');
if(hintAtalhos){ hintAtalhos.style.cursor='pointer'; hintAtalhos.addEventListener('click', abrirAtalhos); }

var btnCopiar=document.getElementById('btnCopiarRedirect');
if(btnCopiar) btnCopiar.onclick=function(){ var el=document.getElementById('hintRedirectUri'); var v=el?el.textContent.trim():''; if(!v) return; if(navigator.clipboard&&navigator.clipboard.writeText) navigator.clipboard.writeText(v).then(function(){ toast(T('URI copiado: ')+v); }).catch(function(){ toast(v); }); else toast(v); };

// ── BANNER DE ATUALIZAÇÃO (UI bonita com animação) ──
(function(){
  var S2 = window.snDesktop;
  if (!S2 || !S2.onUpdatePonta) return;
  var banner = document.getElementById('updateBanner');
  var lblVersao = document.getElementById('updateVersao');
  var lblProgresso = document.getElementById('updateProgresso');
  var btnAgora = document.getElementById('updateBtnAgora');
  var btnDepois = document.getElementById('updateBtnDepois');
  if (!banner) return;

  S2.onUpdatePonta(function(info){
    if (!info || !info.versao) return;
    if (lblVersao) lblVersao.textContent = info.versao;
    banner.style.display = 'block';
    setTimeout(function(){ banner.classList.add('ativo'); }, 50);
  });

  if (btnAgora) btnAgora.onclick = function(){
    btnAgora.textContent = 'Reiniciando…';
    btnAgora.disabled = true;
    btnAgora.style.opacity = 0.6;
    if (S2.updateReiniciar) S2.updateReiniciar().catch(function(){});
  };

  if (btnDepois) btnDepois.onclick = function(){
    banner.classList.remove('ativo');
    setTimeout(function(){ banner.style.display = 'none'; }, 500);
  };
})();

(async function(){ try{ await refreshConta(); await carregar(); atualizarDicaAtalhos(); iniciarAutoSync(); document.addEventListener('visibilitychange', function(){ if(!document.hidden) iniciarAutoSync(); }); await hidratarAnexosSilencioso(); setTimeout(hidratarAnexosSilencioso, 20000); setInterval(hidratarAnexosSilencioso, 60000); if(window.Movimento){ window.Movimento.entrada(); window.Movimento.stagger('#grid', '.card', { y: 24, each: 0.035 }); } }catch(e){ console.error('boot',e); } })();
});
