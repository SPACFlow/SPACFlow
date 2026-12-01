import { demandaRepository } from '../repositories/demandaRepository.js';
import { STATUS, COR_STATUS, ORIGENS, CATEGORIAS, STATUS_FINAIS } from '../models/demanda.js';
import { registrarTela } from '../componentes/navegacao.js';
import { abrirDetalhe } from '../componentes/detalhe.js';
import { esc, dataBR } from '../utils/dom.js';
import { icones } from '../utils/icones.js';
import { hojeLocal } from './definirPrazo.js';

const DIA = 86400000;
const DIAS_DE_AVISO = 5;
const NAO_INFORMADA = 'Não informada';
const emAberto = (d) => !STATUS_FINAIS.includes(d.status);
const normalizar = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().replace(/\s+/g, ' ').toLowerCase();

export function alertasDePrazo(lista, hoje = hojeLocal()) {
  const comDias = lista
    .filter((d) => emAberto(d) && d.prazo)
    .map((demanda) => ({ demanda, dias: Math.round((Date.parse(demanda.prazo) - Date.parse(hoje)) / DIA) }))
    .sort((a, b) => a.dias - b.dias);
  return {
    atrasadas: comDias.filter(({ dias }) => dias < 0),
    vencendo: comDias.filter(({ dias }) => dias >= 0 && dias <= DIAS_DE_AVISO),
  };
}

function agrupar(lista, campo, valores) {
  const linhas = valores.map((nome) => ({ nome, abertas: 0, encerradas: 0, total: 0 }));
  const semValor = { nome: NAO_INFORMADA, abertas: 0, encerradas: 0, total: 0 };
  for (const d of lista) {
    const linha = linhas.find(({ nome }) => nome === d[campo]) ?? semValor;
    if (emAberto(d)) linha.abertas += 1;
    else linha.encerradas += 1;
    linha.total += 1;
  }
  return semValor.total > 0 ? [...linhas, semValor] : linhas;
}

export const indicadoresOrigemCategoria = (lista) => ({
  total: lista.length,
  porOrigem: agrupar(lista, 'origem', ORIGENS),
  porCategoria: agrupar(lista, 'categoria', CATEGORIAS),
});

export function cargaPorResponsavel(lista, hoje = hojeLocal()) {
  const porNome = new Map();
  const semResponsavel = { nome: 'Sem responsável', abertas: 0, atrasadas: 0, prioridadeAlta: 0 };
  for (const d of lista.filter(emAberto)) {
    const chave = normalizar(d.responsavel);
    if (chave && !porNome.has(chave)) porNome.set(chave, { nome: String(d.responsavel).trim().replace(/\s+/g, ' '), abertas: 0, atrasadas: 0, prioridadeAlta: 0 });
    const linha = chave ? porNome.get(chave) : semResponsavel;
    linha.abertas += 1;
    if (d.prazo && d.prazo < hoje) linha.atrasadas += 1;
    if (['Alta', 'Urgente'].includes(d.prioridade)) linha.prioridadeAlta += 1;
  }
  const responsaveis = [...porNome.values()].sort((a, b) =>
    b.abertas - a.abertas || b.atrasadas - a.atrasadas || a.nome.localeCompare(b.nome, 'pt-BR'));
  return { responsaveis, semResponsavel };
}

const diaLocal = (iso) => hojeLocal(new Date(iso));

export function indicadoresGerais(lista, hoje = hojeLocal()) {
  const concluidas = lista.filter((d) => d.status === 'Concluída');
  const avaliadas = concluidas.filter((d) => d.prazo && d.concluidaEm);
  const noPrazo = avaliadas.filter((d) => diaLocal(d.concluidaEm) <= d.prazo).length;
  return {
    concluidas: concluidas.length,
    noPrazo,
    avaliadas: avaliadas.length,
    percentualNoPrazo: avaliadas.length ? Math.round((noPrazo / avaliadas.length) * 100) : null,
    emAtraso: lista.filter((d) => emAberto(d) && d.prazo && d.prazo < hoje).length,
    emAndamento: lista.filter((d) => d.status === 'Em andamento').length,
  };
}

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const MESES_EXTENSO = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

export function evolucaoMensal(lista, hoje = hojeLocal(), quantidade = 6) {
  const [ano, mes] = hoje.split('-').map(Number);
  const meses = Array.from({ length: quantidade }, (_, i) => {
    const data = new Date(ano, mes - quantidade + i, 1);
    const chave = `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}`;
    return { chave, rotulo: MESES[data.getMonth()], nome: `${MESES_EXTENSO[data.getMonth()]} de ${data.getFullYear()}`, recebidas: 0, concluidas: 0 };
  });
  const porChave = new Map(meses.map((m) => [m.chave, m]));
  for (const d of lista) {
    if (d.criadaEm) { const m = porChave.get(diaLocal(d.criadaEm).slice(0, 7)); if (m) m.recebidas += 1; }
    if (d.status === 'Concluída' && d.concluidaEm) { const m = porChave.get(diaLocal(d.concluidaEm).slice(0, 7)); if (m) m.concluidas += 1; }
  }
  return meses;
}

export function pontosDeAtencao(lista, hoje = hojeLocal()) {
  const pontos = [];
  const abertas = lista.filter(emAberto);
  const { emAtraso, percentualNoPrazo, avaliadas } = indicadoresGerais(lista, hoje);
  const { responsaveis, semResponsavel } = cargaPorResponsavel(lista, hoje);
  if (emAtraso) pontos.push(`${plural(emAtraso, 'demanda em aberto está atrasada', 'demandas em aberto estão atrasadas')}: revisar os prazos ou redistribuir.`);
  if (percentualNoPrazo !== null && percentualNoPrazo < 50) pontos.push(`Só ${percentualNoPrazo}% das ${plural(avaliadas, 'demanda concluída saiu', 'demandas concluídas saíram')} no prazo.`);
  if (semResponsavel.abertas) pontos.push(`${plural(semResponsavel.abertas, 'demanda em aberto continua', 'demandas em aberto continuam')} sem responsável.`);
  const maior = responsaveis[0];
  if (maior && abertas.length >= 3 && maior.abertas / abertas.length >= 0.5) pontos.push(`${maior.nome} concentra ${maior.abertas} das ${abertas.length} demandas em aberto.`);
  const semSei = abertas.filter((d) => !d.numeroSei).length;
  if (semSei) pontos.push(`${plural(semSei, 'demanda em aberto não tem', 'demandas em aberto não têm')} processo SEI vinculado.`);
  return pontos;
}

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

function textoDias(dias) {
  if (dias < 0) return dias === -1 ? 'atrasada há 1 dia' : `atrasada há ${-dias} dias`;
  if (dias === 0) return 'vence hoje';
  if (dias === 1) return 'vence amanhã';
  return `vence em ${dias} dias`;
}

const itemAlerta = ({ demanda, dias }) => `
  <li><button type="button" class="item-alerta ${dias < 0 ? 'atrasada' : ''}" data-id="${demanda.id}">
    <span class="item-titulo">#${demanda.id} ${esc(demanda.titulo)}</span>
    <span class="item-meta">${esc(textoDias(dias))} · prazo ${dataBR(demanda.prazo)} · ${esc(demanda.responsavel ?? 'sem responsável')}</span>
  </button></li>`;

function blocoAlertas(lista) {
  const { atrasadas, vencendo } = alertasDePrazo(lista);
  const grupo = (titulo, itens, vazio) => `
    <div class="grupo-alerta">
      <h3>${titulo} <em>${itens.length}</em></h3>
      ${itens.length ? `<ul>${itens.map(itemAlerta).join('')}</ul>` : `<p class="vazio">${vazio}</p>`}
    </div>`;
  return `
    <section class="painel-relatorio destaque-prazos">
      <header><h2>Prazos</h2><p>Demandas em aberto atrasadas ou que vencem nos próximos ${DIAS_DE_AVISO} dias (história 11).</p></header>
      <div class="grupos-alerta">
        ${grupo('Atrasadas', atrasadas, 'Nenhuma demanda atrasada.')}
        ${grupo(`Vencem em até ${DIAS_DE_AVISO} dias`, vencendo, 'Nenhum prazo vencendo nos próximos dias.')}
      </div>
    </section>`;
}

function barras(linhas) {
  const maior = Math.max(1, ...linhas.map((l) => l.total));
  return `<ul class="barras">${linhas.map(({ nome, abertas, encerradas, total }) => `
    <li>
      <span class="barra-nome">${esc(nome)}</span>
      <span class="barra-trilho" aria-hidden="true">
        <span class="barra-aberta" style="width:${(abertas / maior) * 100}%"></span><span class="barra-encerrada" style="width:${(encerradas / maior) * 100}%"></span>
      </span>
      <span class="barra-valor">${total}<small>${total ? `${abertas} em aberto` : 'nenhuma'}</small></span>
    </li>`).join('')}</ul>`;
}

function blocoOrigemCategoria(lista) {
  const { porOrigem, porCategoria } = indicadoresOrigemCategoria(lista);
  return `
    <section class="painel-relatorio">
      <header><h2>De onde vêm as demandas</h2><p>Quantidade por origem e por categoria (história 14).</p>
        <p class="legenda"><i class="cor-aberta"></i>Em aberto <i class="cor-encerrada"></i>Concluídas ou canceladas</p></header>
      <div class="duas-colunas">
        <div><h3>Por origem</h3>${barras(porOrigem)}</div>
        <div><h3>Por categoria</h3>${barras(porCategoria)}</div>
      </div>
    </section>`;
}

function blocoCarga(lista) {
  const { responsaveis, semResponsavel } = cargaPorResponsavel(lista);
  const linhas = semResponsavel.abertas ? [...responsaveis, semResponsavel] : responsaveis;
  const maior = Math.max(1, ...linhas.map((l) => l.abertas));
  const conteudo = linhas.length ? `<ul class="carga">${linhas.map(({ nome, abertas, atrasadas, prioridadeAlta }) => `
    <li class="${nome === 'Sem responsável' ? 'sem-responsavel' : ''}">
      <div class="carga-topo"><strong>${esc(nome)}</strong><span>${plural(abertas, 'demanda em aberto', 'demandas em aberto')}</span></div>
      <span class="barra-trilho" aria-hidden="true"><span class="barra-aberta" style="width:${(abertas / maior) * 100}%"></span></span>
      <div class="carga-chips">
        <span class="tag ${atrasadas ? 'atraso' : 'neutra'}">${plural(atrasadas, 'atrasada', 'atrasadas')}</span>
        <span class="tag ${prioridadeAlta ? 'p-Alta' : 'neutra'}">${prioridadeAlta} Alta ou Urgente</span>
      </div>
    </li>`).join('')}</ul>` : '<p class="vazio">Nenhuma demanda em aberto.</p>';
  return `
    <section class="painel-relatorio">
      <header><h2>Carga de trabalho por responsável</h2><p>Só demandas em aberto, da maior carga para a menor (história 15).</p></header>
      ${conteudo}
    </section>`;
}

function blocoNumeros(lista) {
  const { concluidas, noPrazo, avaliadas, percentualNoPrazo, emAtraso, emAndamento } = indicadoresGerais(lista);
  const cartao = (rotulo, valor, apoio, classe = '') => `
    <div class="numero-relatorio ${classe}"><span>${rotulo}</span><b>${valor}</b><small>${apoio}</small></div>`;
  return `<section class="numeros-relatorio" aria-label="Resumo">
    ${cartao('Concluídas', concluidas, plural(lista.length, 'demanda no total', 'demandas no total'))}
    ${cartao('Concluídas no prazo', percentualNoPrazo === null ? '—' : `${percentualNoPrazo}%`, avaliadas ? `${noPrazo} de ${avaliadas}` : 'nenhuma concluída com prazo')}
    ${cartao('Em atraso', emAtraso, 'em aberto com prazo vencido', emAtraso ? 'alerta' : '')}
    ${cartao('Em andamento', emAndamento, 'sendo tratadas agora')}
  </section>`;
}

const ALTURA = 180;
const COR_RECEBIDAS = '#1d4ed8';
const COR_CONCLUIDAS = '#0d9488';

function blocoEvolucao(lista) {
  const meses = evolucaoMensal(lista);
  const maximo = Math.max(1, ...meses.flatMap((m) => [m.recebidas, m.concluidas]));
  const topo = maximo <= 4 ? 4 : Math.ceil(maximo / 2) * 2;
  const largura = 560;
  const esquerda = 28;
  const faixa = (largura - esquerda) / meses.length;
  const barra = Math.min(22, faixa / 3);
  const y = (v) => 10 + ALTURA - (v / topo) * ALTURA;
  const coluna = (x, valor, cor) => {
    if (!valor) return '';
    const h = (valor / topo) * ALTURA;
    const r = Math.min(4, h / 2);
    const base = 10 + ALTURA;
    return `<path d="M${x},${base} V${base - h + r} q0,-${r} ${r},-${r} h${barra - 2 * r} q${r},0 ${r},${r} V${base} Z" fill="${cor}"/>`;
  };
  const marcas = [0, topo / 2, topo].map((v) => `
    <line x1="${esquerda}" x2="${largura}" y1="${y(v)}" y2="${y(v)}" class="grade"/>
    <text x="${esquerda - 8}" y="${y(v) + 4}" class="eixo" text-anchor="end">${v}</text>`).join('');
  const grupos = meses.map((m, i) => {
    const x0 = esquerda + i * faixa;
    const meio = x0 + faixa / 2;
    return `<g class="grupo-mes" tabindex="0" data-dica="${esc(`${m.nome[0].toUpperCase()}${m.nome.slice(1)}: ${plural(m.recebidas, 'recebida', 'recebidas')}, ${plural(m.concluidas, 'concluída', 'concluídas')}`)}">
      <rect x="${x0}" y="0" width="${faixa}" height="${ALTURA + 30}" class="alvo"/>
      ${coluna(meio - barra - 1, m.recebidas, COR_RECEBIDAS)}${coluna(meio + 1, m.concluidas, COR_CONCLUIDAS)}
      <text x="${meio}" y="${ALTURA + 28}" class="eixo" text-anchor="middle">${m.rotulo}</text>
    </g>`;
  }).join('');
  return `
    <section class="painel-relatorio">
      <header><h2>Evolução mensal</h2><p>Demandas recebidas e concluídas nos últimos ${meses.length} meses.</p>
        <p class="legenda"><i style="background:${COR_RECEBIDAS}"></i>Recebidas <i style="background:${COR_CONCLUIDAS}"></i>Concluídas</p></header>
      <svg class="grafico" viewBox="0 0 ${largura} ${ALTURA + 36}" role="img" aria-label="Gráfico de colunas com as demandas recebidas e concluídas por mês">${marcas}${grupos}</svg>
      <table class="sr-only"><caption>Demandas por mês</caption><thead><tr><th>Mês</th><th>Recebidas</th><th>Concluídas</th></tr></thead>
        <tbody>${meses.map((m) => `<tr><td>${m.nome}</td><td>${m.recebidas}</td><td>${m.concluidas}</td></tr>`).join('')}</tbody></table>
    </section>`;
}

function blocoStatus(lista) {
  const total = lista.length;
  const raio = 54;
  const volta = 2 * Math.PI * raio;
  const fatias = STATUS.map((s) => ({ s, n: lista.filter((d) => d.status === s).length })).filter((f) => f.n);
  const vao = fatias.length > 1 ? 3 : 0;
  let inicio = 0;
  const arcos = fatias.map(({ s, n }) => {
    const tamanho = (n / total) * volta;
    const arco = `<circle r="${raio}" cx="70" cy="70" fill="none" stroke="${COR_STATUS[s]}" stroke-width="18"
      stroke-dasharray="${Math.max(0, tamanho - vao)} ${volta}" stroke-dashoffset="${-inicio}" transform="rotate(-90 70 70)"
      class="fatia" tabindex="0" data-dica="${esc(`${s}: ${plural(n, 'demanda', 'demandas')} (${Math.round((n / total) * 100)}%)`)}"/>`;
    inicio += tamanho;
    return arco;
  }).join('');
  return `
    <section class="painel-relatorio">
      <header><h2>Distribuição por status</h2><p>${plural(total, 'demanda cadastrada', 'demandas cadastradas')}.</p></header>
      <div class="rosca">
        <svg viewBox="0 0 140 140" role="img" aria-label="Gráfico de rosca com a distribuição das demandas por status">
          <circle r="${raio}" cx="70" cy="70" fill="none" stroke="#eef1f6" stroke-width="18"/>${arcos}
          <text x="70" y="68" text-anchor="middle" class="rosca-total">${total}</text>
          <text x="70" y="86" text-anchor="middle" class="rosca-rotulo">demandas</text>
        </svg>
        <ul class="legenda-status">${STATUS.map((s) => {
          const n = lista.filter((d) => d.status === s).length;
          return `<li><i style="background:${COR_STATUS[s]}"></i>${s}<b>${n}</b><small>${total ? Math.round((n / total) * 100) : 0}%</small></li>`;
        }).join('')}</ul>
      </div>
    </section>`;
}

function blocoAtencao(lista) {
  const pontos = pontosDeAtencao(lista);
  return `
    <section class="painel-relatorio atencao">
      <header><h2>${icones.alerta}Pontos de atenção</h2><p>O que a coordenação pode ajustar agora.</p></header>
      ${pontos.length ? `<ul class="pontos">${pontos.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>` : '<p class="vazio">Nada fora do esperado. Prazos e distribuição em dia.</p>'}
    </section>`;
}

function ligarDicas(el) {
  const dica = el.querySelector('.dica-grafico');
  const mostrar = (alvo, x, y) => {
    dica.textContent = alvo.dataset.dica;
    dica.hidden = false;
    const caixa = el.getBoundingClientRect();
    dica.style.left = `${Math.min(x - caixa.left + 12, caixa.width - dica.offsetWidth - 8)}px`;
    dica.style.top = `${y - caixa.top - dica.offsetHeight - 10}px`;
  };
  el.querySelectorAll('[data-dica]').forEach((alvo) => {
    alvo.addEventListener('mousemove', (e) => mostrar(alvo, e.clientX, e.clientY));
    alvo.addEventListener('focus', () => { const r = alvo.getBoundingClientRect(); mostrar(alvo, r.left + r.width / 2, r.top); });
    alvo.addEventListener('mouseleave', () => { dica.hidden = true; });
    alvo.addEventListener('blur', () => { dica.hidden = true; });
  });
}

function desenhar(el) {
  const lista = demandaRepository.listar();
  el.innerHTML = `
    <div class="relatorios">
      ${blocoNumeros(lista)}
      ${blocoAlertas(lista)}
      <div class="graficos-linha">${blocoEvolucao(lista)}${blocoStatus(lista)}</div>
      <div class="duas-colunas">${blocoCarga(lista)}${blocoAtencao(lista)}</div>
      ${blocoOrigemCategoria(lista)}
      <p class="acoes-relatorio"><button type="button" class="btn" data-imprimir>Imprimir relatório</button></p>
      <div class="dica-grafico" role="tooltip" hidden></div>
    </div>`;
  ligarDicas(el.querySelector('.relatorios'));
  el.querySelectorAll('.item-alerta').forEach((b) => b.addEventListener('click', () => abrirDetalhe(b.dataset.id)));
  el.querySelector('[data-imprimir]').addEventListener('click', () => window.print());
}

export function iniciarRelatorios() {
  registrarTela('relatorios', {
    titulo: 'Relatórios',
    subtitulo: 'Prazos, origem das demandas e carga de trabalho da equipe.',
    desenhar,
  });
}
