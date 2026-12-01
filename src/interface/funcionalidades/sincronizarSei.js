import { demandaRepository } from '../repositories/demandaRepository.js';
import { STATUS_FINAIS } from '../models/demanda.js';
import { pode } from '../models/usuario.js';
import { armazenamento } from '../utils/armazenamento.js';
import { $, avisar } from '../utils/dom.js';
import { icones } from '../utils/icones.js';
import { usuarioAtual } from './login.js';
import { validarNumeroSei } from './registrarSei.js';

const CHAVE = 'spacflow:sei-sincronizacao';
const ESPERA = 900;

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

export function sincronizarSei(lista, agora = new Date()) {
  const comProcesso = lista.filter((d) => d.numeroSei);
  const invalidos = comProcesso.filter((d) => {
    try { validarNumeroSei(d.numeroSei, agora.getFullYear()); return false; } catch { return true; }
  });
  return {
    em: agora.toISOString(),
    conferidos: comProcesso.length - invalidos.length,
    invalidos: invalidos.map((d) => d.id),
    semProcesso: lista.filter((d) => !d.numeroSei && !STATUS_FINAIS.includes(d.status)).length,
  };
}

export const ultimaSincronizacao = () => armazenamento.ler(CHAVE, null);

const quando = (iso) => {
  const d = new Date(iso);
  return `${d.toLocaleDateString('pt-BR')} às ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
};

function resumo(lista) {
  const vinculadas = lista.filter((d) => d.numeroSei).length;
  const semProcesso = lista.filter((d) => !d.numeroSei && !STATUS_FINAIS.includes(d.status)).length;
  return `${plural(vinculadas, 'processo vinculado', 'processos vinculados')} · ${plural(semProcesso, 'demanda em aberto sem processo', 'demandas em aberto sem processo')}`;
}

export function desenharFaixaSei() {
  const el = $('#faixaSei');
  const usuario = usuarioAtual();
  if (!el || !usuario) return;
  const ultima = ultimaSincronizacao();
  const podeSincronizar = pode(usuario, 'sei');
  el.innerHTML = `
    <span class="faixa-sei-icone ${ultima ? 'ativa' : ''}">${icones.vinculo}</span>
    <div class="faixa-sei-texto">
      <h2>Integração com o SEI ${ultima ? '<span class="tag ok">Ativa</span>' : '<span class="tag neutra">Aguardando a primeira sincronização</span>'}</h2>
      <p>${ultima ? `Última sincronização: <b>${quando(ultima.em)}</b>` : 'Ainda não sincronizado'} · ${resumo(demandaRepository.listar())}</p>
      <p class="faixa-sei-dica">Versão de demonstração: a sincronização confere os processos já vinculados. A importação automática das demandas registradas no SEI depende do acesso ao Web Service do SEI da Prefeitura.</p>
    </div>
    <div class="faixa-sei-acoes">
      ${podeSincronizar
        ? `<button type="button" class="btn primario" data-sincronizar>${icones.sincronizar}<span>Sincronizar com o SEI</span></button>`
        : '<p class="faixa-sei-dica">A sincronização é feita pela coordenação ou pelo administrativo.</p>'}
      <a class="link-discreto" href="#sei">Ver processos</a>
    </div>`;
  el.querySelector('[data-sincronizar]')?.addEventListener('click', (e) => {
    const botao = e.currentTarget;
    botao.disabled = true;
    botao.classList.add('girando');
    botao.querySelector('span').textContent = 'Sincronizando…';
    setTimeout(() => {
      const resultado = sincronizarSei(demandaRepository.listar());
      armazenamento.gravar(CHAVE, resultado);
      desenharFaixaSei();
      const partes = [`${plural(resultado.conferidos, 'processo conferido', 'processos conferidos')}`];
      if (resultado.invalidos.length) partes.push(`${plural(resultado.invalidos.length, 'número fora do formato', 'números fora do formato')}`);
      if (resultado.semProcesso) partes.push(`${plural(resultado.semProcesso, 'demanda sem processo', 'demandas sem processo')}`);
      avisar(`Sincronização concluída: ${partes.join(', ')}.`);
    }, ESPERA);
  });
}

export function iniciarSincronizacaoSei() {
  demandaRepository.inscrever(desenharFaixaSei);
}
