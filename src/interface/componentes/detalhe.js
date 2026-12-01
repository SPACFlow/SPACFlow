import { demandaRepository } from '../repositories/demandaRepository.js';
import { STATUS, COR_STATUS, PRIORIDADES, STATUS_FINAIS } from '../models/demanda.js';
import { $, esc, dataBR } from '../utils/dom.js';
import { icones } from '../utils/icones.js';

const DIA = 86400000;
const secoes = [];
let abaAtual = 'informacoes';
let ultimoFechamento = { id: null, rolagem: 0, quando: 0 };

export function registrarSecao(fn) { secoes.push(fn); }

const hojeISO = (agora = new Date()) =>
  `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}-${String(agora.getDate()).padStart(2, '0')}`;

export function contagemDoPrazo(demanda, hoje = hojeISO()) {
  if (STATUS_FINAIS.includes(demanda.status)) return { texto: demanda.status === 'Concluída' ? 'Concluída' : 'Cancelada', tipo: 'encerrada' };
  if (!demanda.prazo) return { texto: 'Sem prazo', tipo: 'neutra' };
  const dias = Math.round((Date.parse(demanda.prazo) - Date.parse(hoje)) / DIA);
  if (dias < 0) return { texto: dias === -1 ? 'Atrasada há 1 dia' : `Atrasada há ${-dias} dias`, tipo: 'atrasada' };
  if (dias === 0) return { texto: 'Vence hoje', tipo: 'vencendo' };
  if (dias <= 5) return { texto: dias === 1 ? 'Falta 1 dia' : `Faltam ${dias} dias`, tipo: 'vencendo' };
  return { texto: `Faltam ${dias} dias`, tipo: 'no-prazo' };
}

const dataHora = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.toLocaleDateString('pt-BR')} às ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
};

export function historicoDaDemanda(demanda) {
  const eventos = [];
  if (demanda.criadaEm) eventos.push({ em: demanda.criadaEm, titulo: 'Demanda cadastrada', detalhe: demanda.solicitante ? `Recebida de ${demanda.solicitante}` : '' });
  for (const h of demanda.historicoStatus ?? []) {
    eventos.push({ em: h.em, titulo: `Status: ${h.de} → ${h.para}`, detalhe: h.por ? `Por ${h.por}` : '' });
  }
  for (const p of demanda.pendencias ?? []) {
    eventos.push({ em: p.em, titulo: `Pendência ${p.numero} registrada`, detalhe: `${p.descricao}${p.por ? ` · por ${p.por}` : ''}` });
    if (p.resolvidaEm) eventos.push({ em: p.resolvidaEm, titulo: `Pendência ${p.numero} resolvida`, detalhe: p.descricao });
  }
  if (demanda.concluidaEm && demanda.resultado) {
    eventos.push({ em: demanda.concluidaEm, titulo: 'Resultado registrado', detalhe: demanda.resultado });
  }
  return eventos.filter((e) => e.em).sort((a, b) => Date.parse(b.em) - Date.parse(a.em));
}

const campo = (rotulo, valor, extra = '') => `<div class="dado${extra}"><dt>${rotulo}</dt><dd>${valor}</dd></div>`;

function cabecalho(d) {
  const contagem = contagemDoPrazo(d);
  const prio = d.prioridade
    ? `<span class="tag p-${esc(d.prioridade)}">Prioridade ${esc(d.prioridade)}</span>`
    : '<span class="tag p-sem">Sem prioridade</span>';
  $('#detTags').innerHTML = `
    <span class="tag status-tag"><i style="background:${COR_STATUS[d.status] ?? '#94a3b8'}"></i>${esc(d.status)}</span>
    ${prio}
    <span class="tag contagem ${contagem.tipo}">${icones.relogio}${esc(contagem.texto)}</span>`;
  $('#detTitulo').textContent = d.titulo;
  $('#detMeta').textContent = [`Demanda #${d.id}`, d.solicitante, d.numeroSei ? `Processo SEI ${d.numeroSei}` : 'Sem processo SEI']
    .filter(Boolean).join(' · ');
}

function informacoes(d) {
  const contagem = contagemDoPrazo(d);
  const inicio = d.criadaEm ? new Date(d.criadaEm).toLocaleDateString('pt-BR') : 'Não informada';
  $('#detDados').innerHTML = `
    <h3 class="rotulo-secao">Descrição</h3>
    <p class="detalhe-descricao">${esc(d.descricao) || 'Sem descrição.'}</p>
    <dl class="dados">
      ${campo('Órgão solicitante', esc(d.solicitante ?? 'Não informado'))}
      ${campo('Responsável', esc(d.responsavel ?? 'Não atribuído'), d.responsavel ? '' : ' vazio')}
      ${campo('Origem', esc(d.origem ?? 'Não informada'))}
      ${campo('Categoria', esc(d.categoria ?? 'Não informada'))}
      ${campo('Data de início', inicio)}
      ${campo('Prazo de conclusão', dataBR(d.prazo))}
      ${campo('Contagem', `<span class="tag contagem ${contagem.tipo}">${icones.relogio}${esc(contagem.texto)}</span>`)}
    </dl>
    ${d.numeroSei ? `<p class="chip-sei com-icone-sei">${icones.vinculo}Processo SEI ${esc(d.numeroSei)}</p>` : ''}`;

  $('#detLado').innerHTML = `
    <h3 class="rotulo-secao">Status</h3>
    <ol class="trilha-status">${STATUS.map((s) => `
      <li class="${s === d.status ? 'atual' : ''}"${s === d.status ? ' aria-current="step"' : ''}>
        <i style="background:${COR_STATUS[s]}"></i>${s}
      </li>`).join('')}</ol>
    <h3 class="rotulo-secao">Prioridade</h3>
    <ul class="trilha-prioridade">${PRIORIDADES.map((p) => `
      <li class="${p === d.prioridade ? 'atual' : ''}">${p}</li>`).join('')}</ul>
    ${d.resultado ? `<h3 class="rotulo-secao">Resultado</h3><p class="resultado">${esc(d.resultado)}</p>` : ''}`;
}

function historico(d) {
  const eventos = historicoDaDemanda(d);
  $('#detHistorico').innerHTML = eventos.length
    ? `<ol class="linha-tempo">${eventos.map((e) => `
        <li><time datetime="${esc(e.em)}">${dataHora(e.em)}</time>
          <strong>${esc(e.titulo)}</strong>${e.detalhe ? `<span>${esc(e.detalhe)}</span>` : ''}</li>`).join('')}</ol>`
    : '<p class="vazio">Nada registrado ainda.</p>';
}

function mostrarAba(aba) {
  abaAtual = aba;
  document.querySelectorAll('#dlgDetalhe [role="tab"]').forEach((botao) => {
    const ativa = botao.dataset.aba === aba;
    botao.setAttribute('aria-selected', String(ativa));
    botao.tabIndex = ativa ? 0 : -1;
  });
  document.querySelectorAll('#dlgDetalhe [role="tabpanel"]').forEach((painel) => { painel.hidden = painel.dataset.aba !== aba; });
}

export function iniciarDetalhe() {
  document.body.insertAdjacentHTML('beforeend', `
    <dialog id="dlgDetalhe" class="tela-detalhe" aria-labelledby="detTitulo">
      <div class="detalhe-barra">
        <button type="button" class="link-voltar" id="detFechar">${icones.voltar}<span id="detVoltar">Voltar ao painel</span></button>
      </div>
      <header class="detalhe-cabeca">
        <div class="tags" id="detTags"></div>
        <h2 id="detTitulo"></h2>
        <p class="meta" id="detMeta"></p>
      </header>
      <div class="abas" role="tablist" aria-label="Partes da demanda">
        <button type="button" role="tab" id="abaInformacoes" data-aba="informacoes" aria-controls="painelInformacoes">Informações</button>
        <button type="button" role="tab" id="abaHistorico" data-aba="historico" aria-controls="painelHistorico">Histórico</button>
      </div>
      <div role="tabpanel" id="painelInformacoes" data-aba="informacoes" aria-labelledby="abaInformacoes">
        <div class="detalhe-grade">
          <section class="detalhe-caixa" id="detDados"></section>
          <aside class="detalhe-caixa" id="detLado"></aside>
        </div>
        <section class="detalhe-acoes" aria-label="Ações da demanda">
          <h3 class="rotulo-secao">Ações</h3>
          <div id="detSecoes"></div>
        </section>
      </div>
      <div role="tabpanel" id="painelHistorico" data-aba="historico" aria-labelledby="abaHistorico" hidden>
        <section class="detalhe-caixa" id="detHistorico"></section>
      </div>
    </dialog>`);
  const dlg = $('#dlgDetalhe');
  $('#detFechar').onclick = () => dlg.close();
  dlg.addEventListener('close', () => {
    ultimoFechamento = { id: dlg.dataset.id, rolagem: dlg.scrollTop, quando: Date.now() };
    abaAtual = 'informacoes';
  });
  dlg.querySelectorAll('[role="tab"]').forEach((botao) => {
    botao.addEventListener('click', () => mostrarAba(botao.dataset.aba));
    botao.addEventListener('keydown', (e) => {
      if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      const outra = botao.dataset.aba === 'informacoes' ? 'historico' : 'informacoes';
      mostrarAba(outra);
      dlg.querySelector(`[data-aba="${outra}"][role="tab"]`).focus();
    });
  });
}

export function abrirDetalhe(id) {
  const d = demandaRepository.buscarPorId(id);
  if (!d) return;
  const tela = $('#tituloTela')?.textContent || 'Painel de Demandas';
  $('#detVoltar').textContent = tela === 'Painel de Demandas' ? 'Voltar ao painel' : `Voltar para ${tela}`;
  cabecalho(d);
  informacoes(d);
  historico(d);
  const area = $('#detSecoes');
  area.innerHTML = '';
  secoes.forEach((desenhar) => {
    const el = document.createElement('div');
    el.className = 'acao';
    area.appendChild(el);
    desenhar(el, d);
  });
  mostrarAba(abaAtual);
  const dlg = $('#dlgDetalhe');
  const reabrindo = ultimoFechamento.id === String(d.id) && Date.now() - ultimoFechamento.quando < 1000;
  dlg.dataset.id = String(d.id);
  if (!dlg.open) dlg.showModal();
  dlg.scrollTop = reabrindo ? ultimoFechamento.rolagem : 0;
}
