import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { demandaRepository } from './src/repositories/demandaRepository.js';
import { cadastrarDemanda, executarCadastrar } from './src/funcionalidades/cadastrarDemanda.js';
import { consultarDemandas, executarConsultar } from './src/funcionalidades/consultarDemandas.js';
import { atualizarStatus, executarAtualizarStatus } from './src/funcionalidades/atualizarStatus.js';
import {
  definirPrioridade, ordenarPorPrioridade, listarPorPrioridade, executarDefinirPrioridade,
} from './src/funcionalidades/definirPrioridade.js';
import { atribuirResponsavel, executarAtribuirResponsavel } from './src/funcionalidades/atribuirResponsavel.js';
import { definirPrazo, executarDefinirPrazo } from './src/funcionalidades/definirPrazo.js';
import { pesquisarDemandas, executarPesquisar } from './src/funcionalidades/pesquisarDemandas.js';
import { filtrarPorStatus, executarFiltrarStatus } from './src/funcionalidades/filtrarPorStatus.js';
import { calcularIndicadores, executarIndicadores } from './src/funcionalidades/visualizarIndicadores.js';
import { registrarSei, executarRegistrarSei } from './src/funcionalidades/registrarSei.js';
import { alertasDePrazo, executarAlertasDePrazo } from './src/funcionalidades/alertasDePrazo.js';
import { concluirDemanda, executarConcluirDemanda } from './src/funcionalidades/concluirDemanda.js';
import { registrarPendencia, resolverPendencia, executarRegistrarPendencia } from './src/funcionalidades/registrarPendencia.js';
import {
  calcularIndicadoresOrigemCategoria, executarIndicadoresOrigemCategoria,
} from './src/funcionalidades/indicadoresOrigemCategoria.js';
import { calcularCargaPorResponsavel, executarCargaPorResponsavel } from './src/funcionalidades/cargaPorResponsavel.js';
import { formatarDataBR, hojeISO } from './src/utils/formatacao.js';
import { demandaRepository as repositorioWeb } from './src/interface/repositories/demandaRepository.js';
import {
  definirPrazo as definirPrazoWeb, converterPrazo, situacaoDoPrazo,
} from './src/interface/funcionalidades/definirPrazo.js';
import { registrarSei as registrarSeiWeb, validarNumeroSei } from './src/interface/funcionalidades/registrarSei.js';
import { alertasDePrazo as alertasWeb, indicadoresOrigemCategoria as origemWeb, cargaPorResponsavel as cargaWeb } from './src/interface/funcionalidades/relatorios.js';
import { situacaoSei } from './src/interface/funcionalidades/integracaoSei.js';
import { indicadoresGerais, evolucaoMensal, pontosDeAtencao } from './src/interface/funcionalidades/relatorios.js';
import { sincronizarSei } from './src/interface/funcionalidades/sincronizarSei.js';
import { contagemDoPrazo, historicoDaDemanda } from './src/interface/componentes/detalhe.js';
import { concluirDemanda as concluirWeb } from './src/interface/funcionalidades/concluirDemanda.js';
import { registrarPendencia as pendenciaWeb, resolverPendencia as resolverWeb } from './src/interface/funcionalidades/registrarPendencia.js';
import {
  criarConta, entrar, sair, usuarioAtual, cadastrarUsuario, alterarCargo, removerUsuario,
} from './src/interface/funcionalidades/login.js';
import { pode } from './src/interface/models/usuario.js';

const ORIGEM = 'Ministério Público';
const CATEGORIA = 'Inspeção de ambiente de trabalho';

const novaDemanda = (titulo = 'Inspeção em fábrica') =>
  cadastrarDemanda({
    titulo, descricao: 'Denúncia de condições de trabalho', solicitante: 'MPT', origem: ORIGEM, categoria: CATEGORIA,
  });

const daquiAUmAno = () => {
  const d = new Date();
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear() + 1}`;
};

const terminalFalso = (...respostas) => ({ question: async () => respostas.shift() ?? '' });

function capturarSaida(t) {
  const mensagens = [];
  t.mock.method(console, 'log', (...partes) => mensagens.push(partes.join(' ')));
  t.mock.method(console, 'table', () => {});
  return mensagens;
}

const encerrar = (id, status = 'Concluída') => { demandaRepository.buscarPorId(id).status = status; };

describe('História 1 — Cadastrar demanda', () => {
  it('cadastra com status Pendente, sem prioridade e sem responsável', () => {
    const d = novaDemanda();
    assert.equal(typeof d.id, 'number');
    assert.equal(d.status, 'Pendente');
    assert.equal(d.prioridade, null);
    assert.equal(d.responsavel, null);
  });

  it('remove espaços extras do título e do solicitante', () => {
    const d = cadastrarDemanda({ titulo: '  Parecer técnico  ', solicitante: '  TRT ', origem: ORIGEM, categoria: CATEGORIA });
    assert.equal(d.titulo, 'Parecer técnico');
    assert.equal(d.solicitante, 'TRT');
  });

  it('guarda a origem, a categoria e o prazo, que é opcional', () => {
    const semPrazo = novaDemanda();
    assert.equal(semPrazo.origem, ORIGEM);
    assert.equal(semPrazo.categoria, CATEGORIA);
    assert.equal(semPrazo.prazo, null);

    const prazo = daquiAUmAno();
    const comPrazo = cadastrarDemanda({ titulo: 'Com prazo', solicitante: 'MPT', origem: 'Ouvidoria', categoria: 'Outros', prazo });
    assert.equal(comPrazo.prazo, prazo.split('/').reverse().join('-'));
  });

  it('recusa título com mais de 150 caracteres', () => {
    const base = { solicitante: 'MPT', origem: ORIGEM, categoria: CATEGORIA };
    assert.doesNotThrow(() => cadastrarDemanda({ ...base, titulo: 'a'.repeat(150) }));
    assert.throws(() => cadastrarDemanda({ ...base, titulo: 'a'.repeat(151) }), /no máximo 150 caracteres/);
  });

  it('recusa origem ou categoria fora da lista', () => {
    const base = { titulo: 'Inspeção', solicitante: 'MPT' };
    assert.throws(() => cadastrarDemanda({ ...base, categoria: CATEGORIA }), /Escolha uma origem da lista/);
    assert.throws(() => cadastrarDemanda({ ...base, origem: 'Jornal', categoria: CATEGORIA }), /Escolha uma origem da lista/);
    assert.throws(() => cadastrarDemanda({ ...base, origem: ORIGEM, categoria: 'Alimentos' }), /Escolha uma categoria da lista/);
  });

  it('recusa prazo em formato errado, data que não existe e prazo no passado', () => {
    const base = { titulo: 'Inspeção', solicitante: 'MPT', origem: ORIGEM, categoria: CATEGORIA };
    assert.throws(() => cadastrarDemanda({ ...base, prazo: '2027-02-10' }), /DD\/MM\/AAAA/);
    assert.throws(() => cadastrarDemanda({ ...base, prazo: '30/02/2027' }), /não existe no calendário/);
    assert.throws(() => cadastrarDemanda({ ...base, prazo: '01/01/2020' }), /já passou/);
  });

  it('gera IDs diferentes para cada demanda', () => {
    const a = novaDemanda();
    const b = novaDemanda();
    assert.ok(b.id > a.id);
  });

  it('recusa demanda sem título', () => {
    assert.throws(() => cadastrarDemanda({ titulo: '   ', solicitante: 'MPT' }), /título é obrigatório/);
  });

  it('recusa demanda sem solicitante', () => {
    assert.throws(() => cadastrarDemanda({ titulo: 'Inspeção' }), /solicitante é obrigatório/);
  });

  it('menu: cadastra com o que o servidor digita', async (t) => {
    const saida = capturarSaida(t);
    const antes = consultarDemandas().length;
    await executarCadastrar(terminalFalso('Vistoria em obra', 'Sem EPI', 'Sindicato', '1', '3', ''));
    assert.equal(consultarDemandas().length, antes + 1);
    assert.match(saida.join('\n'), /cadastrada \(Ministério Público · Inspeção de ambiente de trabalho\)\./);
  });

  it('menu: cadastra com prazo e recusa número fora da lista', async (t) => {
    const saida = capturarSaida(t);
    await executarCadastrar(terminalFalso('Vistoria em obra', '', 'Sindicato', '3', '1', daquiAUmAno()));
    assert.match(saida.join('\n'), new RegExp(`Prazo: ${daquiAUmAno()}\\.`));
    await assert.rejects(executarCadastrar(terminalFalso('Vistoria', '', 'Sindicato', '9')), /origem pelo número, de 1 a 5/);
    await assert.rejects(executarCadastrar(terminalFalso('Vistoria', '', 'Sindicato', '1', 'abc')), /categoria pelo número, de 1 a 5/);
  });
});

describe('História 2 — Consultar demandas', () => {
  it('lista as demandas cadastradas', () => {
    const d = novaDemanda('Demanda para consulta');
    assert.ok(consultarDemandas().some((x) => x.id === d.id));
  });

  it('filtra por status', () => {
    const d = novaDemanda();
    encerrar(d.id, 'Cancelada');
    const canceladas = consultarDemandas({ status: 'Cancelada' });
    assert.ok(canceladas.some((x) => x.id === d.id));
    assert.ok(canceladas.every((x) => x.status === 'Cancelada'));
  });

  it('mexer na lista retornada não altera o cadastro', () => {
    const lista = consultarDemandas();
    const total = lista.length;
    lista.pop();
    assert.equal(consultarDemandas().length, total);
  });

  it('menu: mostra a tabela de demandas sem erro', (t) => {
    capturarSaida(t);
    novaDemanda();
    assert.doesNotThrow(() => executarConsultar());
  });
});

describe('História 3 — Atualizar status', () => {
  const comResponsavel = (nome = 'Ana Beatriz') => {
    const d = novaDemanda();
    atribuirResponsavel({ id: d.id, responsavel: nome });
    return d;
  };

  it('o responsável muda o status e a mudança fica salva', () => {
    const d = comResponsavel();
    const { anterior } = atualizarStatus({ id: d.id, novoStatus: 'Em andamento', responsavel: 'Ana Beatriz' });
    assert.equal(anterior, 'Pendente');
    assert.equal(demandaRepository.buscarPorId(d.id).status, 'Em andamento');
  });

  it('aceita o status sem acento e com outras maiúsculas', () => {
    const d = comResponsavel();
    atualizarStatus({ id: d.id, novoStatus: 'CONCLUIDA', responsavel: 'ana beatriz' });
    assert.equal(demandaRepository.buscarPorId(d.id).status, 'Concluída');
  });

  it('recusa demanda sem responsável', () => {
    const d = novaDemanda();
    assert.throws(() => atualizarStatus({ id: d.id, novoStatus: 'Em andamento', responsavel: 'Ana' }), /ainda não tem responsável/);
  });

  it('recusa quem não é o responsável', () => {
    const d = comResponsavel('Ana Beatriz');
    assert.throws(() => atualizarStatus({ id: d.id, novoStatus: 'Em andamento', responsavel: 'Carlos' }), /Só Ana Beatriz/);
  });

  it('recusa status que não existe', () => {
    const d = comResponsavel();
    assert.throws(() => atualizarStatus({ id: d.id, novoStatus: 'Arquivada', responsavel: 'Ana Beatriz' }), /Status inválido/);
  });

  it('recusa o mesmo status atual', () => {
    const d = comResponsavel();
    assert.throws(() => atualizarStatus({ id: d.id, novoStatus: 'Pendente', responsavel: 'Ana Beatriz' }), /já está com status Pendente/);
  });

  it('recusa demanda concluída ou cancelada', () => {
    const d = comResponsavel();
    encerrar(d.id);
    assert.throws(() => atualizarStatus({ id: d.id, novoStatus: 'Em andamento', responsavel: 'Ana Beatriz' }), /não pode mudar de status/);
  });

  it('recusa ID vazio ou inexistente', () => {
    assert.throws(() => atualizarStatus({ id: '', novoStatus: 'Em andamento', responsavel: 'Ana' }), /Informe o ID/);
    assert.throws(() => atualizarStatus({ id: '9999', novoStatus: 'Em andamento', responsavel: 'Ana' }), /não encontrada/);
  });

  it('pode cancelar uma demanda pendente', () => {
    const d = comResponsavel();
    atualizarStatus({ id: d.id, novoStatus: 'Cancelada', responsavel: 'Ana Beatriz' });
    assert.equal(demandaRepository.buscarPorId(d.id).status, 'Cancelada');
  });

  it('menu: o responsável atualiza pelo terminal', async (t) => {
    const saida = capturarSaida(t);
    const d = comResponsavel('Mariana Santos');
    await executarAtualizarStatus(terminalFalso(String(d.id), 'Mariana Santos', 'Em andamento'));
    assert.equal(demandaRepository.buscarPorId(d.id).status, 'Em andamento');
    assert.match(saida.join('\n'), /alterado de Pendente para Em andamento/);
  });

  it('guarda cada mudança no histórico: de qual status, para qual, quem mudou e quando', () => {
    const d = comResponsavel('Ana Beatriz');
    atualizarStatus({ id: d.id, novoStatus: 'em andamento', responsavel: 'ana beatriz' });
    atualizarStatus({ id: d.id, novoStatus: 'Concluída', responsavel: 'Ana Beatriz' });
    const historico = demandaRepository.buscarPorId(d.id).historicoStatus;
    assert.deepEqual(historico.map(({ de, para, por }) => [de, para, por]), [
      ['Pendente', 'Em andamento', 'Ana Beatriz'],
      ['Em andamento', 'Concluída', 'Ana Beatriz'],
    ]);
    assert.ok(historico.every(({ em }) => !Number.isNaN(Date.parse(em))));
  });

  it('tentativa recusada não entra no histórico', () => {
    const d = comResponsavel('Ana Beatriz');
    assert.throws(() => atualizarStatus({ id: d.id, novoStatus: 'Em andamento', responsavel: 'Carlos' }));
    assert.equal(demandaRepository.buscarPorId(d.id).historicoStatus.length, 0);
  });

  it('menu: mostra o histórico depois de atualizar', async (t) => {
    const saida = capturarSaida(t);
    const d = comResponsavel('Mariana Santos');
    await executarAtualizarStatus(terminalFalso(String(d.id), 'Mariana Santos', 'Em andamento'));
    await executarAtualizarStatus(terminalFalso(String(d.id), 'Mariana Santos', 'Cancelada'));
    const texto = saida.join('\n');
    assert.match(texto, new RegExp(`Histórico de status da demanda #${d.id}:`));
    assert.match(texto, /Pendente → Em andamento \(Mariana Santos\)/);
    assert.match(texto, /Em andamento → Cancelada \(Mariana Santos\)/);
  });
});

describe('História 4 — Definir prioridade', () => {
  it('o gestor define a prioridade', () => {
    const d = novaDemanda();
    const { anterior } = definirPrioridade({ id: d.id, prioridade: 'Alta' });
    assert.equal(anterior, null);
    assert.equal(demandaRepository.buscarPorId(d.id).prioridade, 'Alta');
  });

  it('aceita a prioridade sem acento e informa a anterior ao trocar', () => {
    const d = novaDemanda();
    definirPrioridade({ id: d.id, prioridade: 'Baixa' });
    const { anterior, demanda } = definirPrioridade({ id: d.id, prioridade: 'media' });
    assert.equal(anterior, 'Baixa');
    assert.equal(demanda.prioridade, 'Média');
  });

  it('recusa prioridade que não existe', () => {
    const d = novaDemanda();
    assert.throws(() => definirPrioridade({ id: d.id, prioridade: 'Altíssima' }), /Prioridade inválida/);
  });

  it('recusa a mesma prioridade atual', () => {
    const d = novaDemanda();
    definirPrioridade({ id: d.id, prioridade: 'Urgente' });
    assert.throws(() => definirPrioridade({ id: d.id, prioridade: 'Urgente' }), /já está com prioridade Urgente/);
  });

  it('recusa demanda encerrada e ID inexistente', () => {
    const d = novaDemanda();
    encerrar(d.id);
    assert.throws(() => definirPrioridade({ id: d.id, prioridade: 'Alta' }), /não pode ter a prioridade alterada/);
    assert.throws(() => definirPrioridade({ id: '9999', prioridade: 'Alta' }), /não encontrada/);
  });

  it('ordena da maior para a menor prioridade, sem prioridade por último', () => {
    const lista = [
      { id: 1, prioridade: 'Baixa' },
      { id: 2, prioridade: null },
      { id: 3, prioridade: 'Urgente' },
      { id: 4, prioridade: 'Média' },
    ];
    assert.deepEqual(ordenarPorPrioridade(lista).map((d) => d.id), [3, 4, 1, 2]);
    assert.deepEqual(lista.map((d) => d.id), [1, 2, 3, 4], 'a lista original não pode mudar');
  });

  it('a fila de prioridade não mostra demandas encerradas', () => {
    const d = novaDemanda();
    encerrar(d.id, 'Cancelada');
    assert.ok(!listarPorPrioridade().some((x) => x.id === d.id));
  });

  it('a fila inclui as encerradas quando pedido', () => {
      const d = novaDemanda();
      encerrar(d.id);
      assert.ok(listarPorPrioridade({ incluirEncerradas: true }).some((x) => x.id === d.id));
    });

  it('menu: o gestor define a prioridade pelo terminal', async (t) => {
    capturarSaida(t);
    const d = novaDemanda();
    await executarDefinirPrioridade(terminalFalso(String(d.id), 'Urgente'));
    assert.equal(demandaRepository.buscarPorId(d.id).prioridade, 'Urgente');
  });
});

describe('História 5 — Atribuir responsável', () => {
  it('o gestor atribui um responsável', () => {
    const d = novaDemanda();
    const { anterior } = atribuirResponsavel({ id: d.id, responsavel: '  Ana Beatriz ' });
    assert.equal(anterior, null);
    assert.equal(demandaRepository.buscarPorId(d.id).responsavel, 'Ana Beatriz');
  });

  it('troca o responsável e informa quem saiu', () => {
    const d = novaDemanda();
    atribuirResponsavel({ id: d.id, responsavel: 'Ana Beatriz' });
    const { anterior, demanda } = atribuirResponsavel({ id: d.id, responsavel: 'Mariana Santos' });
    assert.equal(anterior, 'Ana Beatriz');
    assert.equal(demanda.responsavel, 'Mariana Santos');
  });

  it('recusa nome vazio ou com mais de 100 caracteres', () => {
    const d = novaDemanda();
    assert.throws(() => atribuirResponsavel({ id: d.id, responsavel: '   ' }), /obrigatório/);
    assert.throws(() => atribuirResponsavel({ id: d.id, responsavel: 'a'.repeat(101) }), /no máximo 100/);
  });

  it('recusa o mesmo responsável, mesmo com outras maiúsculas', () => {
    const d = novaDemanda();
    atribuirResponsavel({ id: d.id, responsavel: 'Mariana' });
    assert.throws(() => atribuirResponsavel({ id: d.id, responsavel: 'mariana' }), /já é o responsável/);
  });

  it('recusa demanda encerrada, ID vazio e ID inexistente', () => {
    const d = novaDemanda();
    encerrar(d.id, 'Cancelada');
    assert.throws(() => atribuirResponsavel({ id: d.id, responsavel: 'Ana' }), /não pode receber responsável/);
    assert.throws(() => atribuirResponsavel({ id: '', responsavel: 'Ana' }), /Informe o ID/);
    assert.throws(() => atribuirResponsavel({ id: '9999', responsavel: 'Ana' }), /não encontrada/);
  });

  it('menu: o gestor atribui pelo terminal', async (t) => {
    const saida = capturarSaida(t);
    const d = novaDemanda();
    await executarAtribuirResponsavel(terminalFalso(String(d.id), 'João'));
    assert.equal(demandaRepository.buscarPorId(d.id).responsavel, 'João');
    assert.match(saida.join('\n'), /atribuído\(a\) à demanda/);
  });
});

describe('História 6 — Definir prazo', () => {
  const ano = new Date().getFullYear() + 1;

  it('define e troca o prazo, aceitando a data de hoje', () => {
    const d = novaDemanda();
    assert.equal(definirPrazo(d.id, `20/12/${ano}`).prazo, `${ano}-12-20`);
    assert.equal(definirPrazo(String(d.id), formatarDataBR(hojeISO())).prazo, hojeISO());
  });

  it('confere o ID e a demanda antes de olhar a data', () => {
    assert.throws(() => definirPrazo('', 'xx'), /Informe o ID/);
    assert.throws(() => definirPrazo(9999, 'xx'), /#9999 não encontrada/);
    const d = novaDemanda();
    encerrar(d.id);
    assert.throws(() => definirPrazo(d.id, 'xx'), /concluída e não pode receber prazo/);
  });

  it('recusa data em formato errado, que não existe, que já passou ou igual à atual', () => {
    const d = novaDemanda();
    assert.throws(() => definirPrazo(d.id, `${ano}-12-20`), /DD\/MM\/AAAA/);
    assert.throws(() => definirPrazo(d.id, `31/02/${ano}`), /não existe no calendário/);
    assert.throws(() => definirPrazo(d.id, '01/01/2020'), /já passou/);
    definirPrazo(d.id, `10/01/${ano}`);
    assert.throws(() => definirPrazo(d.id, `10/01/${ano}`), /já está com prazo em 10\/01/);
  });

  it('menu: define o prazo e depois mostra a troca', async (t) => {
    const saida = capturarSaida(t);
    const d = novaDemanda();
    await executarDefinirPrazo(terminalFalso(String(d.id), `05/03/${ano}`));
    await executarDefinirPrazo(terminalFalso(String(d.id), `06/03/${ano}`));
    assert.ok(saida.includes(`✔ Demanda #${d.id} com prazo em 05/03/${ano}.`));
    assert.ok(saida.includes(`✔ Prazo da demanda #${d.id} alterado de 05/03/${ano} para 06/03/${ano}.`));
  });

  it('menu: ID errado dá erro sem pedir a data', async (t) => {
    capturarSaida(t);
    novaDemanda();
    const perguntas = [];
    const terminal = { question: async (pergunta) => { perguntas.push(pergunta); return '9999'; } };
    await assert.rejects(executarDefinirPrazo(terminal), /não encontrada/);
    assert.equal(perguntas.length, 1);
  });
});

describe('História 7 — Pesquisar demandas', () => {
  const lista = [
    { id: 1, titulo: 'Análise de ruído', descricao: 'Fábrica no Recife', solicitante: 'MPT', responsavel: 'Mariana Lúcia', numeroSei: '8918.461/2026-70' },
    { id: 2, titulo: 'Vistoria', descricao: 'Galpão', solicitante: 'TRT', responsavel: null, numeroSei: null },
  ];
  const comLista = (t) => t.mock.method(demandaRepository, 'listar', () => lista);
  const ids = (demandas) => demandas.map((d) => d.id);

  it('acha pelo título sem diferenciar acento e maiúscula', (t) => {
    comLista(t);
    assert.deepEqual(ids(pesquisarDemandas('ANALISE')), [1]);
  });

  it('acha pela descrição, pelo solicitante, pelo responsável e pelo SEI', (t) => {
    comLista(t);
    assert.deepEqual(ids(pesquisarDemandas('recife')), [1]);
    assert.deepEqual(ids(pesquisarDemandas('trt')), [2]);
    assert.deepEqual(ids(pesquisarDemandas('lucia')), [1]);
    assert.deepEqual(ids(pesquisarDemandas('8918.461')), [1]);
  });

  it('ignora espaços em volta e recusa pesquisa vazia', (t) => {
    comLista(t);
    assert.deepEqual(ids(pesquisarDemandas('  vistoria  ')), [2]);
    assert.throws(() => pesquisarDemandas('   '), /Digite um termo para pesquisar/);
    assert.throws(() => pesquisarDemandas(undefined), /Digite um termo para pesquisar/);
  });

  it('menu: mostra o resultado e avisa quando não acha nada', async (t) => {
    const saida = capturarSaida(t);
    comLista(t);
    await executarPesquisar(terminalFalso('galpão'));
    assert.deepEqual(saida, []);
    await executarPesquisar(terminalFalso('xyz'));
    assert.deepEqual(saida, ['Nenhuma demanda encontrada.']);
  });
});

describe('História 8 — Filtrar por status', () => {
  it('mostra só as demandas do status escolhido', () => {
    const d = novaDemanda('Demanda para filtrar');
    encerrar(d.id, 'Cancelada');
    const { status, demandas } = filtrarPorStatus('Cancelada');
    assert.equal(status, 'Cancelada');
    assert.ok(demandas.some((x) => x.id === d.id));
    assert.ok(demandas.every((x) => x.status === 'Cancelada'));
  });

  it('aceita o status sem acento, com espaços e com qualquer maiúscula', () => {
    assert.equal(filtrarPorStatus('  concluida ').status, 'Concluída');
    assert.equal(filtrarPorStatus('EM ANDAMENTO').status, 'Em andamento');
  });

  it('recusa status vazio ou que não existe, mostrando os status válidos', () => {
    assert.throws(() => filtrarPorStatus('   '), /Informe um status: Pendente, Em andamento, Concluída, Cancelada/);
    assert.throws(() => filtrarPorStatus('Arquivada'), /"Arquivada" não existe\. Use um destes: Pendente, Em andamento/);
  });

  it('menu: mostra quantas demandas achou', async (t) => {
    const saida = capturarSaida(t);
    novaDemanda('Demanda pendente para o menu');
    await executarFiltrarStatus(terminalFalso('pendente'));
    assert.match(saida.join('\n'), /\d+ demanda\(s\) com o status Pendente:/);
  });

  it('menu: avisa quando nenhuma demanda tem o status', async (t) => {
    const saida = capturarSaida(t);
    t.mock.method(demandaRepository, 'listar', () => []);
    await executarFiltrarStatus(terminalFalso('Cancelada'));
    assert.deepEqual(saida, ['Nenhuma demanda com o status Cancelada.']);
  });
});

describe('História 9 — Visualizar indicadores', () => {
  const lista = [
    { id: 1, status: 'Pendente', prioridade: 'Alta', responsavel: 'Ana', numeroSei: '1111.222/2024-33', prazo: '2020-01-01' },
    { id: 2, status: 'Em andamento', prioridade: null, responsavel: null, numeroSei: null, prazo: '2999-12-31' },
    { id: 3, status: 'Concluída', prioridade: 'Alta', responsavel: 'Carlos', numeroSei: null, prazo: '2020-01-01' },
    { id: 4, status: 'Cancelada', prioridade: 'Urgente', responsavel: null, numeroSei: '1111.223/2024-33', prazo: null },
  ];
  const comLista = (t, demandas = lista) => t.mock.method(demandaRepository, 'listar', () => demandas);

  it('conta o total, as demandas sem responsável e as com processo SEI', (t) => {
    comLista(t);
    const i = calcularIndicadores();
    assert.equal(i.total, 4);
    assert.equal(i.semResponsavel, 2);
    assert.equal(i.comSei, 2);
  });

  it('conta por status e por prioridade, incluindo as sem prioridade', (t) => {
    comLista(t);
    const i = calcularIndicadores();
    assert.deepEqual(i.porStatus, { Pendente: 1, 'Em andamento': 1, 'Concluída': 1, Cancelada: 1 });
    assert.deepEqual(i.porPrioridade, { Baixa: 0, 'Média': 0, Alta: 2, Urgente: 1, 'Sem prioridade': 1 });
  });

  it('prazo vencido não conta prazo futuro nem demanda concluída ou cancelada', (t) => {
    comLista(t);
    assert.equal(calcularIndicadores().prazosVencidos, 1);
  });

  it('mostra zero em tudo quando não há demandas', (t) => {
    comLista(t, []);
    const i = calcularIndicadores();
    assert.equal(i.total, 0);
    assert.equal(i.prazosVencidos, 0);
    assert.ok(Object.values(i.porStatus).every((n) => n === 0));
  });

  it('menu: mostra os indicadores', (t) => {
    const saida = capturarSaida(t);
    comLista(t);
    executarIndicadores();
    const texto = saida.join('\n');
    assert.match(texto, /Total de demandas: 4/);
    assert.match(texto, /Prazos vencidos: 1/);
    assert.match(texto, /Sem responsável: 2/);
    assert.match(texto, /Com processo SEI: 2/);
  });
});

describe('História 10 — Registrar processo SEI', () => {
  const anoQueVem = new Date().getFullYear() + 1;

  it('registra o SEI, aceita "SEI" e "SEI nº" na frente e vale para demanda concluída', () => {
    assert.equal(registrarSei(novaDemanda().id, '8918.461/2026-70').numeroSei, '8918.461/2026-70');
    assert.equal(registrarSei(novaDemanda().id, ' SEI 12345.123456/2025-01 ').numeroSei, '12345.123456/2025-01');
    assert.equal(registrarSei(novaDemanda().id, 'sei nº 1111.222/2024-33').numeroSei, '1111.222/2024-33');
    const concluida = novaDemanda();
    encerrar(concluida.id);
    assert.equal(registrarSei(concluida.id, '1111.223/2024-33').numeroSei, '1111.223/2024-33');
  });

  it('confere o ID antes de olhar o número', () => {
    assert.throws(() => registrarSei('', 'abc'), /Informe o ID/);
    assert.throws(() => registrarSei(9999, 'abc'), /#9999 não encontrada/);
  });

  it('recusa número vazio, fora do formato e com ano futuro', () => {
    const d = novaDemanda();
    assert.throws(() => registrarSei(d.id, '   '), /Informe o número/);
    assert.throws(() => registrarSei(d.id, null), /Informe o número/);
    assert.throws(() => registrarSei(d.id, '123.45/2026-7'), /Número do SEI inválido/);
    assert.throws(() => registrarSei(d.id, `8918.461/${anoQueVem}-70`), /ano do processo SEI/);
  });

  it('recusa o mesmo SEI na mesma demanda e em outra demanda', () => {
    const a = novaDemanda();
    const b = novaDemanda();
    registrarSei(a.id, '2222.333/2026-44');
    assert.throws(() => registrarSei(a.id, '2222.333/2026-44'), new RegExp(`#${a.id} já está vinculada`));
    assert.throws(() => registrarSei(b.id, 'SEI 2222.333/2026-44'), new RegExp(`registrado na demanda #${a.id}`));
  });

  it('menu: registra o SEI e depois mostra a troca', async (t) => {
    const saida = capturarSaida(t);
    const d = novaDemanda();
    await executarRegistrarSei(terminalFalso(String(d.id), '3333.444/2026-55'));
    await executarRegistrarSei(terminalFalso(String(d.id), '3333.445/2026-55'));
    assert.ok(saida.includes(`✔ Demanda #${d.id} vinculada ao SEI 3333.444/2026-55.`));
    assert.ok(saida.includes(`✔ SEI da demanda #${d.id} alterado de 3333.444/2026-55 para 3333.445/2026-55.`));
  });
});

describe('História 11 — Alertas de prazo', () => {
  const lista = [
    { id: 1, titulo: 'Atrasada há 3 dias', status: 'Pendente', responsavel: 'Ana', prazo: '2026-11-07' },
    { id: 2, titulo: 'Vence hoje', status: 'Em andamento', responsavel: null, prazo: '2026-11-10' },
    { id: 3, titulo: 'Vence em 5 dias', status: 'Pendente', responsavel: 'Carlos', prazo: '2026-11-15' },
    { id: 4, titulo: 'Vence em 6 dias', status: 'Pendente', responsavel: 'Carlos', prazo: '2026-11-16' },
    { id: 5, titulo: 'Atrasada há 1 dia', status: 'Pendente', responsavel: 'Ana', prazo: '2026-11-09' },
    { id: 6, titulo: 'Concluída atrasada', status: 'Concluída', responsavel: 'Ana', prazo: '2026-11-01' },
    { id: 7, titulo: 'Cancelada vencendo', status: 'Cancelada', responsavel: 'Ana', prazo: '2026-11-11' },
    { id: 8, titulo: 'Sem prazo', status: 'Pendente', responsavel: 'Ana', prazo: null },
  ];
  const HOJE = '2026-11-10';
  const comLista = (t, demandas = lista) => t.mock.method(demandaRepository, 'listar', () => demandas);
  const ids = (alertas) => alertas.map(({ demanda }) => demanda.id);

  it('separa as atrasadas das que vencem nos próximos 5 dias, contando hoje', (t) => {
    comLista(t);
    const { atrasadas, vencendo } = alertasDePrazo(HOJE);
    assert.deepEqual(ids(atrasadas), [1, 5]);
    assert.deepEqual(ids(vencendo), [2, 3]);
  });

  it('calcula os dias de atraso e os dias que faltam', (t) => {
    comLista(t);
    const { atrasadas, vencendo } = alertasDePrazo(HOJE);
    assert.deepEqual(atrasadas.map(({ dias }) => dias), [-3, -1]);
    assert.deepEqual(vencendo.map(({ dias }) => dias), [0, 5]);
  });

  it('não mostra demanda concluída, cancelada ou sem prazo', (t) => {
    comLista(t);
    const { atrasadas, vencendo } = alertasDePrazo(HOJE);
    const todos = [...ids(atrasadas), ...ids(vencendo)];
    for (const id of [4, 6, 7, 8]) assert.ok(!todos.includes(id), `a demanda #${id} não deveria aparecer`);
  });

  it('menu: mostra as atrasadas e as que vencem, com os dias', async (t) => {
    const hoje = hojeISO();
    const somar = (dias) => new Date(Date.parse(hoje) + dias * 86400000).toISOString().slice(0, 10);
    comLista(t, [
      { id: 1, titulo: 'Inspeção atrasada', status: 'Pendente', responsavel: 'Ana', prazo: somar(-2) },
      { id: 2, titulo: 'Parecer para amanhã', status: 'Pendente', responsavel: null, prazo: somar(1) },
    ]);
    const saida = capturarSaida(t);
    await executarAlertasDePrazo();
    const texto = saida.join('\n');
    assert.match(texto, /Atrasadas \(1\):/);
    assert.match(texto, /#1 Inspeção atrasada · prazo .* · atrasada há 2 dias · Ana/);
    assert.match(texto, /Vencem nos próximos 5 dias \(1\):/);
    assert.match(texto, /#2 Parecer para amanhã · prazo .* · vence amanhã · sem responsável/);
  });

  it('menu: avisa quando não há alertas', async (t) => {
    comLista(t, []);
    const saida = capturarSaida(t);
    await executarAlertasDePrazo();
    assert.match(saida.join('\n'), /Nenhuma demanda atrasada ou vencendo nos próximos 5 dias/);
  });
});

describe('História 12 — Concluir demanda com o resultado', () => {
  const comResponsavel = (nome = 'Mariana Santos') => {
    const d = novaDemanda('Inspeção para concluir');
    atribuirResponsavel({ id: d.id, responsavel: nome });
    return d;
  };

  it('o responsável conclui e o resultado fica salvo com a data', () => {
    const d = comResponsavel();
    const { anterior } = concluirDemanda({ id: d.id, responsavel: 'mariana santos', resultado: '  Parecer enviado ao MPT  ' });
    const salva = demandaRepository.buscarPorId(d.id);
    assert.equal(anterior, 'Pendente');
    assert.equal(salva.status, 'Concluída');
    assert.equal(salva.resultado, 'Parecer enviado ao MPT');
    assert.ok(salva.concluidaEm);
    assert.deepEqual(salva.historicoStatus.at(-1).para, 'Concluída');
  });

  it('só o responsável conclui, e a demanda precisa ter responsável', () => {
    const d = comResponsavel();
    assert.throws(() => concluirDemanda({ id: d.id, responsavel: 'Carlos', resultado: 'Ok' }), /Só Mariana Santos/);
    const sem = novaDemanda('Sem responsável');
    assert.throws(() => concluirDemanda({ id: sem.id, responsavel: 'Carlos', resultado: 'Ok' }), /ainda não tem responsável/);
    assert.equal(demandaRepository.buscarPorId(d.id).status, 'Pendente');
  });

  it('o resultado é obrigatório e tem no máximo 500 caracteres', () => {
    const d = comResponsavel();
    const base = { id: d.id, responsavel: 'Mariana Santos' };
    assert.throws(() => concluirDemanda({ ...base, resultado: '   ' }), /Descreva o resultado/);
    assert.throws(() => concluirDemanda({ ...base, resultado: 'a'.repeat(501) }), /no máximo 500 caracteres/);
    assert.doesNotThrow(() => concluirDemanda({ ...base, resultado: 'a'.repeat(500) }));
  });

  it('não conclui de novo nem conclui demanda cancelada ou que não existe', () => {
    const d = comResponsavel();
    concluirDemanda({ id: d.id, responsavel: 'Mariana Santos', resultado: 'Parecer enviado' });
    assert.throws(() => concluirDemanda({ id: d.id, responsavel: 'Mariana Santos', resultado: 'De novo' }), /já está concluída/);

    const cancelada = comResponsavel();
    encerrar(cancelada.id, 'Cancelada');
    assert.throws(() => concluirDemanda({ id: cancelada.id, responsavel: 'Mariana Santos', resultado: 'Ok' }), /já está cancelada/);
    assert.throws(() => concluirDemanda({ id: 99999, responsavel: 'Mariana Santos', resultado: 'Ok' }), /não encontrada/);
  });

  it('menu: conclui e mostra o resultado e o histórico', async (t) => {
    const saida = capturarSaida(t);
    const d = comResponsavel();
    await executarConcluirDemanda(terminalFalso(String(d.id), 'Mariana Santos', 'Resposta enviada à Ouvidoria'));
    const texto = saida.join('\n');
    assert.match(texto, new RegExp(`✔ Demanda #${d.id} concluída em`));
    assert.match(texto, /Resultado: Resposta enviada à Ouvidoria/);
    assert.match(texto, /Pendente → Concluída \(Mariana Santos\)/);
  });

  it('menu da opção 3: Concluída indica a opção 12', async () => {
    const d = comResponsavel();
    await assert.rejects(
      executarAtualizarStatus(terminalFalso(String(d.id), 'Mariana Santos', 'concluida')),
      /use a opção 12/
    );
    assert.equal(demandaRepository.buscarPorId(d.id).status, 'Pendente');
  });
});

describe('História 13 — Registrar pendência', () => {
  it('registra a pendência com número, data e quem registrou', () => {
    const d = novaDemanda('Inspeção com pendência');
    const { pendencia } = registrarPendencia({ id: d.id, descricao: '  Aguardando documento do MPT  ', autor: ' Mariana ' });
    assert.equal(pendencia.numero, 1);
    assert.equal(pendencia.descricao, 'Aguardando documento do MPT');
    assert.equal(pendencia.por, 'Mariana');
    assert.ok(pendencia.em);
    assert.equal(pendencia.resolvidaEm, null);
    assert.equal(registrarPendencia({ id: d.id, descricao: 'Aguardando visita', autor: 'Carlos' }).pendencia.numero, 2);
    assert.equal(demandaRepository.buscarPorId(d.id).pendencias.length, 2);
  });

  it('a descrição é obrigatória, com até 200 caracteres, e precisa de quem registra', () => {
    const d = novaDemanda();
    assert.throws(() => registrarPendencia({ id: d.id, descricao: '  ', autor: 'Ana' }), /Descreva a pendência/);
    assert.throws(() => registrarPendencia({ id: d.id, descricao: 'a'.repeat(201), autor: 'Ana' }), /no máximo 200 caracteres/);
    assert.throws(() => registrarPendencia({ id: d.id, descricao: 'Aguardando', autor: '' }), /quem está registrando/);
    assert.doesNotThrow(() => registrarPendencia({ id: d.id, descricao: 'a'.repeat(200), autor: 'Ana' }));
  });

  it('demanda concluída ou cancelada não recebe pendência nova', () => {
    const d = novaDemanda();
    encerrar(d.id);
    assert.throws(() => registrarPendencia({ id: d.id, descricao: 'Aguardando', autor: 'Ana' }), /não recebe pendência nova/);
    assert.throws(() => registrarPendencia({ id: 99999, descricao: 'Aguardando', autor: 'Ana' }), /não encontrada/);
  });

  it('marca a pendência como resolvida só uma vez', () => {
    const d = novaDemanda();
    registrarPendencia({ id: d.id, descricao: 'Aguardando documento', autor: 'Ana' });
    const { pendencia } = resolverPendencia({ id: d.id, numero: '1' });
    assert.ok(pendencia.resolvidaEm);
    assert.throws(() => resolverPendencia({ id: d.id, numero: 1 }), /já está resolvida/);
    assert.throws(() => resolverPendencia({ id: d.id, numero: 7 }), /não tem a pendência 7/);
  });

  it('menu: registra e depois resolve, mostrando a lista', async (t) => {
    const saida = capturarSaida(t);
    const d = novaDemanda('Inspeção no menu');
    await executarRegistrarPendencia(terminalFalso(String(d.id), '1', 'Aguardando laudo', 'Carlos'));
    await executarRegistrarPendencia(terminalFalso(String(d.id), '2', '1'));
    const texto = saida.join('\n');
    assert.match(texto, new RegExp(`✔ Pendência 1 registrada na demanda #${d.id}`));
    assert.match(texto, /1\. Aguardando laudo · Carlos, .* · aberta/);
    assert.match(texto, new RegExp(`✔ Pendência 1 da demanda #${d.id} marcada como resolvida`));
    assert.match(texto, /1\. Aguardando laudo · Carlos, .* · resolvida em/);
  });
});

describe('História 14 — Indicadores por origem e categoria', () => {
  const lista = [
    { id: 1, status: 'Pendente', origem: 'Ministério Público', categoria: 'Acidente de trabalho' },
    { id: 2, status: 'Em andamento', origem: 'Ministério Público', categoria: 'Parecer técnico' },
    { id: 3, status: 'Concluída', origem: 'Ministério Público', categoria: 'Acidente de trabalho' },
    { id: 4, status: 'Cancelada', origem: 'Ouvidoria', categoria: 'Outros' },
    { id: 5, status: 'Pendente', origem: null, categoria: null },
  ];
  const comLista = (t, demandas = lista) => t.mock.method(demandaRepository, 'listar', () => demandas);
  const linha = (linhas, nome) => linhas.find((l) => l.nome === nome);

  it('conta por origem e por categoria, separando as em aberto das encerradas', (t) => {
    comLista(t);
    const { total, porOrigem, porCategoria } = calcularIndicadoresOrigemCategoria();
    assert.equal(total, 5);
    assert.deepEqual(linha(porOrigem, 'Ministério Público'), { nome: 'Ministério Público', abertas: 2, encerradas: 1, total: 3 });
    assert.deepEqual(linha(porOrigem, 'Ouvidoria'), { nome: 'Ouvidoria', abertas: 0, encerradas: 1, total: 1 });
    assert.deepEqual(linha(porCategoria, 'Acidente de trabalho'), { nome: 'Acidente de trabalho', abertas: 1, encerradas: 1, total: 2 });
  });

  it('mostra todas as origens e categorias do cadastro, mesmo com zero', (t) => {
    comLista(t);
    const { porOrigem, porCategoria } = calcularIndicadoresOrigemCategoria();
    assert.deepEqual(porOrigem.slice(0, 5).map((l) => l.nome), ['Ministério Público', 'Prefeitura', 'Ouvidoria', 'Secretaria de Saúde', 'Outro órgão']);
    assert.equal(linha(porOrigem, 'Prefeitura').total, 0);
    assert.equal(linha(porCategoria, 'Inspeção de ambiente de trabalho').total, 0);
  });

  it('demanda sem origem ou sem categoria aparece como "Não informada"', (t) => {
    const listar = comLista(t);
    const { porOrigem, porCategoria } = calcularIndicadoresOrigemCategoria();
    assert.deepEqual(porOrigem.at(-1), { nome: 'Não informada', abertas: 1, encerradas: 0, total: 1 });
    assert.equal(porCategoria.at(-1).nome, 'Não informada');
    listar.mock.mockImplementation(() => lista.slice(0, 4));
    assert.ok(!calcularIndicadoresOrigemCategoria().porOrigem.some((l) => l.nome === 'Não informada'));
  });

  it('sem demandas cadastradas, mostra tudo zerado', (t) => {
    comLista(t, []);
    const { total, porOrigem, porCategoria } = calcularIndicadoresOrigemCategoria();
    assert.equal(total, 0);
    assert.equal(porOrigem.length, 5);
    assert.equal(porCategoria.length, 5);
    assert.ok([...porOrigem, ...porCategoria].every((l) => l.total === 0));
  });

  it('menu: mostra o total e cada origem e categoria com os números', async (t) => {
    comLista(t);
    const saida = capturarSaida(t);
    await executarIndicadoresOrigemCategoria();
    const texto = saida.join('\n');
    assert.match(texto, /Total de demandas: 5/);
    assert.match(texto, /Ministério Público: 3 demandas \(2 em aberto, 1 encerrada\)/);
    assert.match(texto, /Prefeitura: nenhuma demanda/);
    assert.match(texto, /Por categoria:[\s\S]*Acidente de trabalho: 2 demandas \(1 em aberto, 1 encerrada\)/);
    assert.match(texto, /Não informada: 1 demanda \(1 em aberto, 0 encerradas\)/);
  });

  it('menu: avisa quando não há demandas', async (t) => {
    comLista(t, []);
    const saida = capturarSaida(t);
    await executarIndicadoresOrigemCategoria();
    assert.match(saida.join('\n'), /Nenhuma demanda cadastrada ainda/);
  });
});

describe('História 15 — Carga de trabalho por responsável', () => {
  const HOJE = '2026-11-25';
  const lista = [
    { id: 1, status: 'Pendente', responsavel: 'Mariana Santos', prazo: '2026-11-20', prioridade: 'Alta' },
    { id: 2, status: 'Em andamento', responsavel: 'mariana santos', prazo: '2026-12-10', prioridade: 'Urgente' },
    { id: 3, status: 'Pendente', responsavel: ' Mariána  Santos ', prazo: null, prioridade: 'Baixa' },
    { id: 4, status: 'Pendente', responsavel: 'Carlos', prazo: '2026-11-24', prioridade: null },
    { id: 5, status: 'Concluída', responsavel: 'Carlos', prazo: '2026-11-01', prioridade: 'Alta' },
    { id: 6, status: 'Cancelada', responsavel: 'Ana', prazo: '2026-11-01', prioridade: 'Alta' },
    { id: 7, status: 'Pendente', responsavel: null, prazo: '2026-11-01', prioridade: 'Alta' },
    { id: 8, status: 'Em andamento', responsavel: '  ', prazo: null, prioridade: null },
  ];
  const comLista = (t, demandas = lista) => t.mock.method(demandaRepository, 'listar', () => demandas);

  it('mostra, para cada responsável, as em aberto, as atrasadas e as de prioridade Alta ou Urgente', (t) => {
    comLista(t);
    const { responsaveis } = calcularCargaPorResponsavel(HOJE);
    assert.deepEqual(responsaveis, [
      { nome: 'Mariana Santos', abertas: 3, atrasadas: 1, prioridadeAlta: 2 },
      { nome: 'Carlos', abertas: 1, atrasadas: 1, prioridadeAlta: 0 },
    ]);
  });

  it('junta o mesmo nome com acento, maiúscula ou espaço diferente', (t) => {
    comLista(t);
    const nomes = calcularCargaPorResponsavel(HOJE).responsaveis.map((r) => r.nome);
    assert.equal(nomes.filter((n) => /mari/i.test(n)).length, 1);
  });

  it('demandas em aberto sem responsável ficam numa linha separada', (t) => {
    comLista(t);
    const { semResponsavel } = calcularCargaPorResponsavel(HOJE);
    assert.deepEqual(semResponsavel, { nome: 'Sem responsável', abertas: 2, atrasadas: 1, prioridadeAlta: 1 });
  });

  it('ordena da maior carga para a menor e não conta concluídas nem canceladas', (t) => {
    comLista(t, [
      { id: 1, status: 'Pendente', responsavel: 'Bruno', prazo: null },
      { id: 2, status: 'Pendente', responsavel: 'Ana', prazo: null },
      { id: 3, status: 'Pendente', responsavel: 'Ana', prazo: null },
      { id: 4, status: 'Concluída', responsavel: 'Bruno', prazo: null },
      { id: 5, status: 'Concluída', responsavel: 'Bruno', prazo: null },
      { id: 6, status: 'Cancelada', responsavel: 'Célia', prazo: null },
    ]);
    const { responsaveis } = calcularCargaPorResponsavel(HOJE);
    assert.deepEqual(responsaveis.map((r) => [r.nome, r.abertas]), [['Ana', 2], ['Bruno', 1]]);
  });

  it('menu: mostra uma linha por responsável e a dos sem responsável', async (t) => {
    const hoje = hojeISO();
    const ontem = new Date(Date.parse(hoje) - 86400000).toISOString().slice(0, 10);
    comLista(t, [
      { id: 1, status: 'Pendente', responsavel: 'Ana', prazo: ontem, prioridade: 'Alta' },
      { id: 2, status: 'Pendente', responsavel: 'Ana', prazo: null, prioridade: null },
      { id: 3, status: 'Pendente', responsavel: null, prazo: null, prioridade: null },
    ]);
    const saida = capturarSaida(t);
    await executarCargaPorResponsavel();
    const texto = saida.join('\n');
    assert.match(texto, /Ana: 2 demandas em aberto · 1 atrasada · 1 com prioridade Alta ou Urgente/);
    assert.match(texto, /Sem responsável: 1 demanda em aberto · 0 atrasadas · 0 com prioridade Alta ou Urgente/);
  });

  it('menu: avisa quando não há demandas em aberto', async (t) => {
    comLista(t, [{ id: 1, status: 'Concluída', responsavel: 'Ana', prazo: null }]);
    const saida = capturarSaida(t);
    await executarCargaPorResponsavel();
    assert.match(saida.join('\n'), /Nenhuma demanda em aberto/);
  });
});

describe('Integração — main.js', () => {
  it('toda função que o main.js importa existe no arquivo de cada dupla', async () => {
    const urlMain = new URL('./src/main.js', import.meta.url);
    const codigo = await readFile(urlMain, 'utf8');
    const imports = [...codigo.matchAll(/import\s*\{([^}]+)\}\s*from\s*'(\.\/funcionalidades\/[^']+)'/g)];
    assert.equal(imports.length, 15, 'o main.js deve importar as 15 funcionalidades');

    const arquivos = await readdir(new URL('./src/funcionalidades/', import.meta.url));
    for (const [, nomes, caminho] of imports) {
      const arquivo = caminho.split('/').pop();
      assert.ok(arquivos.includes(arquivo), `${arquivo} não existe em src/funcionalidades (confira maiúsculas e minúsculas)`);

      const modulo = await import(new URL(caminho, urlMain));
      for (const nome of nomes.split(',').map((n) => n.trim())) {
        assert.equal(typeof modulo[nome], 'function', `${caminho} precisa exportar a função ${nome}`);
      }
    }
  });

  it('o main.js abre o menu com as 15 opções e sai com 0', async () => {
    const main = fileURLToPath(new URL('./src/main.js', import.meta.url));
    const saida = await new Promise((resolve, reject) => {
      const filho = execFile(process.execPath, [main], { timeout: 5000 }, (erro, stdout) => (erro ? reject(erro) : resolve(stdout)));
      filho.stdin.end('0\n');
    });
    for (let n = 1; n <= 15; n++) assert.match(saida, new RegExp(`^${n}\\. `, 'm'), `falta a opção ${n} no menu`);
    assert.match(saida, /15\. Carga de trabalho por responsável/);
    assert.match(saida, /Até logo!/);
  });

  it('a demanda nasce sem pendências, sem resultado e sem data de conclusão', () => {
    const d = novaDemanda();
    assert.deepEqual(d.pendencias, []);
    assert.equal(d.resultado, null);
    assert.equal(d.concluidaEm, null);
  });

  it('fluxo completo: cadastrar, priorizar, atribuir, atualizar e consultar', () => {
    const d = novaDemanda('Fluxo completo VISAT');
    definirPrioridade({ id: d.id, prioridade: 'Alta' });
    atribuirResponsavel({ id: d.id, responsavel: 'Mariana Santos' });
    atualizarStatus({ id: d.id, novoStatus: 'Em andamento', responsavel: 'Mariana Santos' });
    atualizarStatus({ id: d.id, novoStatus: 'Concluída', responsavel: 'Mariana Santos' });

    const final = consultarDemandas({ status: 'Concluída' }).find((x) => x.id === d.id);
    assert.equal(final.prioridade, 'Alta');
    assert.equal(final.responsavel, 'Mariana Santos');
  });
});

describe('Interface web — prazo e processo SEI (Issue #49)', () => {
  const HOJE = '2026-11-19';
  const demandaWeb = (extra = {}) => repositorioWeb.adicionar({
    id: repositorioWeb.gerarId(), titulo: 'Demanda da interface', status: 'Pendente', prazo: null, numeroSei: null, ...extra,
  });

  it('converte o prazo do campo de data ou no formato DD/MM/AAAA', () => {
    assert.equal(converterPrazo('2026-12-01'), '2026-12-01');
    assert.equal(converterPrazo(' 01/12/2026 '), '2026-12-01');
    assert.throws(() => converterPrazo(''), /Informe a data do prazo/);
    assert.throws(() => converterPrazo('1/12/26'), /Use o formato DD\/MM\/AAAA/);
    assert.throws(() => converterPrazo('31/02/2027'), /31\/02\/2027 não existe/);
  });

  it('mostra quanto falta para o prazo ou há quantos dias está atrasada', () => {
    assert.equal(situacaoDoPrazo('2026-11-17', HOJE), 'Atrasada há 2 dias');
    assert.equal(situacaoDoPrazo('2026-11-18', HOJE), 'Atrasada há 1 dia');
    assert.equal(situacaoDoPrazo(HOJE, HOJE), 'Vence hoje');
    assert.equal(situacaoDoPrazo('2026-11-20', HOJE), 'Vence amanhã');
    assert.equal(situacaoDoPrazo('2026-11-29', HOJE), 'Vence em 10 dias');
    assert.equal(situacaoDoPrazo(null, HOJE), 'Sem prazo definido');
  });

  it('define e depois altera o prazo, guardando o anterior', async () => {
    const d = demandaWeb();
    const primeiro = await definirPrazoWeb(d.id, '2026-12-01', HOJE);
    assert.equal(primeiro.anterior, null);
    assert.equal(repositorioWeb.buscarPorId(d.id).prazo, '2026-12-01');
    const segundo = await definirPrazoWeb(d.id, '10/12/2026', HOJE);
    assert.equal(segundo.anterior, '2026-12-01');
    assert.equal(segundo.demanda.prazo, '2026-12-10');
  });

  it('não aceita prazo que já passou, repetido ou em demanda encerrada', async () => {
    const d = demandaWeb({ prazo: '2026-12-01' });
    await assert.rejects(definirPrazoWeb(d.id, '2026-11-18', HOJE), /já passou/);
    await assert.rejects(definirPrazoWeb(d.id, '2026-12-01', HOJE), /já está com prazo em 01\/12\/2026/);
    await assert.doesNotReject(definirPrazoWeb(d.id, HOJE, HOJE));
    for (const status of ['Concluída', 'Cancelada']) {
      const encerrada = demandaWeb({ status });
      await assert.rejects(definirPrazoWeb(encerrada.id, '2026-12-01', HOJE), /não pode receber prazo/);
    }
    await assert.rejects(definirPrazoWeb(99999, '2026-12-01', HOJE), /não encontrada/);
  });

  it('valida o número SEI com as mesmas regras do terminal', () => {
    assert.equal(validarNumeroSei('SEI nº 8918.461/2026-70', 2026), '8918.461/2026-70');
    assert.equal(validarNumeroSei(' 12345.123456/2025-01 ', 2026), '12345.123456/2025-01');
    assert.throws(() => validarNumeroSei('  ', 2026), /Informe o número do processo SEI/);
    assert.throws(() => validarNumeroSei('8918461202670', 2026), /Use o formato 8918\.461\/2026-70/);
    assert.throws(() => validarNumeroSei('8918.461/2027-70', 2026), /não pode ser maior que o ano atual/);
  });

  it('vincula o SEI e não deixa o mesmo número em duas demandas', async () => {
    const ano = new Date().getFullYear();
    const a = demandaWeb();
    const b = demandaWeb();
    const numero = `7777.${String(a.id).padStart(3, '0')}/${ano}-01`;
    const { anterior } = await registrarSeiWeb(a.id, numero);
    assert.equal(anterior, null);
    assert.equal(repositorioWeb.buscarPorId(a.id).numeroSei, numero);
    await assert.rejects(registrarSeiWeb(a.id, numero), /já está vinculada ao SEI/);
    await assert.rejects(registrarSeiWeb(b.id, numero), new RegExp(`já está registrado na demanda #${a.id}`));
    const troca = await registrarSeiWeb(a.id, `7777.${String(a.id).padStart(3, '0')}/${ano}-02`);
    assert.equal(troca.anterior, numero);
  });
});

describe('Interface web — relatórios e integração SEI', () => {
  const HOJE = '2026-11-25';
  const lista = [
    { id: 1, titulo: 'A', status: 'Pendente', prazo: '2026-11-20', responsavel: 'Ana', prioridade: 'Alta', origem: 'Ouvidoria', categoria: 'Outros', numeroSei: '1111.111/2026-11' },
    { id: 2, titulo: 'B', status: 'Em andamento', prazo: '2026-11-27', responsavel: 'ana', prioridade: 'Baixa', origem: 'Ouvidoria', categoria: 'Parecer técnico', numeroSei: null },
    { id: 3, titulo: 'C', status: 'Concluída', prazo: '2026-11-01', responsavel: 'Bruno', prioridade: 'Urgente', origem: 'Prefeitura', categoria: 'Outros', numeroSei: null },
    { id: 4, titulo: 'D', status: 'Pendente', prazo: '2026-12-30', responsavel: null, prioridade: null, origem: null, categoria: null, numeroSei: null },
  ];

  it('alertas de prazo seguem a história 11', () => {
    const { atrasadas, vencendo } = alertasWeb(lista, HOJE);
    assert.deepEqual(atrasadas.map(({ demanda, dias }) => [demanda.id, dias]), [[1, -5]]);
    assert.deepEqual(vencendo.map(({ demanda, dias }) => [demanda.id, dias]), [[2, 2]]);
  });

  it('origem e categoria seguem a história 14', () => {
    const { porOrigem, porCategoria } = origemWeb(lista);
    assert.deepEqual(porOrigem.find((l) => l.nome === 'Ouvidoria'), { nome: 'Ouvidoria', abertas: 2, encerradas: 0, total: 2 });
    assert.deepEqual(porOrigem.at(-1), { nome: 'Não informada', abertas: 1, encerradas: 0, total: 1 });
    assert.equal(porCategoria.find((l) => l.nome === 'Outros').encerradas, 1);
  });

  it('carga por responsável segue a história 15', () => {
    const { responsaveis, semResponsavel } = cargaWeb(lista, HOJE);
    assert.deepEqual(responsaveis, [{ nome: 'Ana', abertas: 2, atrasadas: 1, prioridadeAlta: 1 }]);
    assert.equal(semResponsavel.abertas, 1);
  });

  it('a tela do SEI separa as vinculadas das em aberto sem processo e procura pelo número', () => {
    const situacao = situacaoSei(lista);
    assert.deepEqual(situacao.vinculadas.map((d) => d.id), [1]);
    assert.deepEqual(situacao.pendentes.map((d) => d.id), [2, 4]);
    assert.deepEqual(situacaoSei(lista, '1111.111').vinculadas.map((d) => d.id), [1]);
    assert.deepEqual(situacaoSei(lista, 'zzz').pendentes, []);
  });
});

describe('Interface web — concluir demanda e pendências', () => {
  const demandaWeb = (extra = {}) => repositorioWeb.adicionar({
    id: repositorioWeb.gerarId(), titulo: 'Demanda web', status: 'Em andamento', responsavel: 'Mariana Santos', pendencias: [], historicoStatus: [], ...extra,
  });

  it('só o responsável conclui, com resultado de até 500 caracteres', async () => {
    const d = demandaWeb();
    await assert.rejects(concluirWeb({ id: d.id, responsavel: 'Carlos', resultado: 'Ok' }), /Só Mariana Santos/);
    await assert.rejects(concluirWeb({ id: d.id, responsavel: 'mariana santos', resultado: '  ' }), /Descreva o resultado/);
    await assert.rejects(concluirWeb({ id: d.id, responsavel: 'mariana santos', resultado: 'a'.repeat(501) }), /no máximo 500/);
    const concluida = await concluirWeb({ id: d.id, responsavel: 'Mariána Santos', resultado: 'Parecer enviado.' });
    assert.equal(concluida.status, 'Concluída');
    assert.ok(concluida.concluidaEm);
    assert.equal(concluida.historicoStatus.at(-1).para, 'Concluída');
    await assert.rejects(concluirWeb({ id: d.id, responsavel: 'Mariana Santos', resultado: 'De novo' }), /já está concluída/);
  });

  it('registra pendências numeradas e resolve cada uma só uma vez', async () => {
    const d = demandaWeb();
    const primeira = await pendenciaWeb({ id: d.id, descricao: ' Aguardando laudo ', autor: 'Ana' });
    assert.equal(primeira.numero, 1);
    assert.equal(primeira.descricao, 'Aguardando laudo');
    assert.equal((await pendenciaWeb({ id: d.id, descricao: 'Aguardando visita', autor: 'Ana' })).numero, 2);
    await assert.rejects(pendenciaWeb({ id: d.id, descricao: 'a'.repeat(201), autor: 'Ana' }), /no máximo 200/);
    await resolverWeb({ id: d.id, numero: '1' });
    await assert.rejects(resolverWeb({ id: d.id, numero: 1 }), /já está resolvida/);
    const encerrada = demandaWeb({ status: 'Cancelada' });
    await assert.rejects(pendenciaWeb({ id: encerrada.id, descricao: 'X', autor: 'Ana' }), /não recebe pendência nova/);
  });
});

describe('Interface web — login e cargos', () => {
  it('a primeira conta vira coordenação, e as seguintes começam como visualizador', async () => {
    const coordenacao = await criarConta({ nome: 'Coordenação Teste', email: 'Coord@Teste.test', senha: 'senha-teste-1', confirmacao: 'senha-teste-1' });
    assert.equal(coordenacao.cargo, 'coordenador');
    assert.equal(coordenacao.email, 'coord@teste.test');
    assert.equal(usuarioAtual().id, coordenacao.id);
    sair();
    assert.equal(usuarioAtual(), null);
    const outra = await criarConta({ nome: 'Pessoa Nova', email: 'nova@teste.test', senha: 'senha-teste-2', confirmacao: 'senha-teste-2' });
    assert.equal(outra.cargo, 'visualizador');
    sair();
  });

  it('confere senha, e-mail repetido e tamanho mínimo da senha', async () => {
    await assert.rejects(entrar({ email: 'coord@teste.test', senha: 'errada-123' }), /E-mail ou senha incorretos/);
    assert.equal((await entrar({ email: ' COORD@teste.test ', senha: 'senha-teste-1' })).cargo, 'coordenador');
    await assert.rejects(criarConta({ nome: 'X', email: 'nova@teste.test', senha: 'senha-teste-3', confirmacao: 'senha-teste-3' }), /Já existe um usuário/);
    await assert.rejects(criarConta({ nome: 'Y', email: 'y@teste.test', senha: 'curta', confirmacao: 'curta' }), /pelo menos 8/);
    await assert.rejects(criarConta({ nome: 'Z', email: 'z@teste.test', senha: 'senha-teste-4', confirmacao: 'outra-senha' }), /confirmação/);
  });

  it('só a coordenação cadastra usuários e o sistema mantém uma coordenação', async () => {
    const coordenacao = await entrar({ email: 'coord@teste.test', senha: 'senha-teste-1' });
    const tecnico = await cadastrarUsuario({ nome: 'Técnico Teste', email: 'tec@teste.test', cargo: 'tecnico', senha: 'senha-teste-5' });
    assert.equal(tecnico.cargo, 'tecnico');
    await assert.rejects(cadastrarUsuario({ nome: 'W', email: 'w@teste.test', cargo: 'tecnico', senha: 'senha-teste-6' }, tecnico), /Só a coordenação/);
    assert.throws(() => alterarCargo(coordenacao.id, 'tecnico'), /pelo menos uma pessoa na coordenação/);
    assert.throws(() => removerUsuario(coordenacao.id), /sua própria conta/);
    sair();
  });

  it('cada cargo tem as permissões do protótipo', () => {
    assert.ok(pode({ cargo: 'coordenador' }, 'usuarios'));
    assert.ok(pode({ cargo: 'tecnico' }, 'concluir'));
    assert.ok(!pode({ cargo: 'tecnico' }, 'prazo'));
    assert.ok(pode({ cargo: 'administrativo' }, 'sei'));
    assert.ok(!pode({ cargo: 'juridico' }, 'criar'));
    assert.ok(!pode({ cargo: 'visualizador' }, 'pendencia'));
    assert.ok(pode({ cargo: 'visualizador' }, 'relatorios'));
  });
});

describe('Interface web — integração do main.js', () => {
  it('toda função que o main.js da interface importa existe no seu arquivo', async () => {
    const pasta = new URL('./src/interface/', import.meta.url);
    const codigo = await readFile(new URL('main.js', pasta), 'utf8');
    const importacoes = [...codigo.matchAll(/import\s*\{([^}]+)\}\s*from\s*'([^']+)'/g)];
    assert.ok(importacoes.length > 10, 'o main.js da interface deveria importar as funcionalidades');
    for (const [, nomes, caminho] of importacoes) {
      const modulo = await import(new URL(caminho, pasta));
      for (const nome of nomes.split(',').map((n) => n.trim()).filter(Boolean)) {
        assert.equal(typeof modulo[nome], 'function', `${caminho} não exporta ${nome}`);
      }
    }
  });
});

describe('Interface web — gráficos dos relatórios', () => {
  const HOJE = '2026-11-25';
  const lista = [
    { id: 1, status: 'Concluída', prazo: '2026-11-20', criadaEm: '2026-09-03T12:00:00Z', concluidaEm: '2026-11-18T12:00:00Z', responsavel: 'Ana', numeroSei: '1111.111/2026-11' },
    { id: 2, status: 'Concluída', prazo: '2026-11-10', criadaEm: '2026-10-01T12:00:00Z', concluidaEm: '2026-11-15T12:00:00Z', responsavel: 'Ana', numeroSei: null },
    { id: 3, status: 'Em andamento', prazo: '2026-11-01', criadaEm: '2026-11-02T12:00:00Z', responsavel: 'Ana', numeroSei: null },
    { id: 4, status: 'Pendente', prazo: '2026-12-30', criadaEm: '2026-11-20T12:00:00Z', responsavel: null, numeroSei: null },
    { id: 5, status: 'Cancelada', prazo: '2026-11-01', criadaEm: '2026-04-01T12:00:00Z', responsavel: null, numeroSei: null },
  ];

  it('resume concluídas, concluídas no prazo, atrasadas e em andamento', () => {
    assert.deepEqual(indicadoresGerais(lista, HOJE), {
      concluidas: 2, noPrazo: 1, avaliadas: 2, percentualNoPrazo: 50, emAtraso: 1, emAndamento: 1,
    });
  });

  it('sem demanda concluída, o percentual no prazo fica vazio', () => {
    assert.equal(indicadoresGerais([lista[3]], HOJE).percentualNoPrazo, null);
  });

  it('conta recebidas e concluídas nos últimos 6 meses, do mais antigo ao atual', () => {
    const meses = evolucaoMensal(lista, HOJE);
    assert.deepEqual(meses.map((m) => m.rotulo), ['jun', 'jul', 'ago', 'set', 'out', 'nov']);
    assert.deepEqual(meses.map((m) => [m.recebidas, m.concluidas]), [[0, 0], [0, 0], [0, 0], [1, 0], [1, 0], [2, 2]]);
    assert.equal(meses.at(-1).nome, 'novembro de 2026');
  });

  it('a evolução atravessa a virada do ano', () => {
    assert.deepEqual(evolucaoMensal([], '2026-02-10', 3).map((m) => m.chave), ['2025-12', '2026-01', '2026-02']);
  });

  it('aponta atrasos, demandas sem responsável e sem processo SEI', () => {
    const pontos = pontosDeAtencao(lista, HOJE);
    assert.ok(pontos.some((p) => p.startsWith('1 demanda em aberto está atrasada')));
    assert.ok(pontos.some((p) => p.includes('sem responsável')));
    assert.ok(pontos.some((p) => p.includes('processo SEI')));
    assert.ok(!pontos.some((p) => p.includes('no prazo')));
  });

  it('sem problemas, não há pontos de atenção', () => {
    assert.deepEqual(pontosDeAtencao([lista[0]], HOJE), []);
  });
});

describe('Interface web — sincronização com o SEI', () => {
  const agora = new Date('2026-11-30T15:00:00Z');

  it('confere os processos vinculados e conta as demandas em aberto sem processo', () => {
    const resultado = sincronizarSei([
      { id: 1, status: 'Pendente', numeroSei: '8918.461/2026-70' },
      { id: 2, status: 'Em andamento', numeroSei: '123' },
      { id: 3, status: 'Pendente', numeroSei: null },
      { id: 4, status: 'Concluída', numeroSei: null },
    ], agora);
    assert.deepEqual(resultado, { em: agora.toISOString(), conferidos: 1, invalidos: [2], semProcesso: 1 });
  });

  it('número com ano maior que o atual não passa na conferência', () => {
    assert.deepEqual(sincronizarSei([{ id: 7, status: 'Pendente', numeroSei: '8918.461/2027-70' }], agora).invalidos, [7]);
  });
});

describe('Interface web — tela de detalhe da demanda', () => {
  const HOJE = '2026-11-25';

  it('a contagem mostra atraso, vencimento próximo, prazo folgado e demanda encerrada', () => {
    assert.deepEqual(contagemDoPrazo({ status: 'Pendente', prazo: '2026-11-20' }, HOJE), { texto: 'Atrasada há 5 dias', tipo: 'atrasada' });
    assert.deepEqual(contagemDoPrazo({ status: 'Pendente', prazo: '2026-11-24' }, HOJE), { texto: 'Atrasada há 1 dia', tipo: 'atrasada' });
    assert.deepEqual(contagemDoPrazo({ status: 'Pendente', prazo: HOJE }, HOJE), { texto: 'Vence hoje', tipo: 'vencendo' });
    assert.deepEqual(contagemDoPrazo({ status: 'Em andamento', prazo: '2026-11-28' }, HOJE), { texto: 'Faltam 3 dias', tipo: 'vencendo' });
    assert.deepEqual(contagemDoPrazo({ status: 'Pendente', prazo: '2026-12-25' }, HOJE), { texto: 'Faltam 30 dias', tipo: 'no-prazo' });
    assert.deepEqual(contagemDoPrazo({ status: 'Concluída', prazo: '2026-11-01' }, HOJE), { texto: 'Concluída', tipo: 'encerrada' });
    assert.deepEqual(contagemDoPrazo({ status: 'Pendente', prazo: null }, HOJE), { texto: 'Sem prazo', tipo: 'neutra' });
  });

  it('o histórico junta cadastro, status, pendências e resultado, do mais recente ao mais antigo', () => {
    const eventos = historicoDaDemanda({
      solicitante: 'MPT',
      criadaEm: '2026-11-01T12:00:00Z',
      historicoStatus: [{ de: 'Em andamento', para: 'Concluída', por: 'Ana', em: '2026-11-20T12:00:00Z' }],
      pendencias: [{ numero: 1, descricao: 'Aguardando laudo', por: 'Ana', em: '2026-11-05T12:00:00Z', resolvidaEm: '2026-11-10T12:00:00Z' }],
      resultado: 'Relatório enviado', concluidaEm: '2026-11-20T12:00:00Z',
    });
    assert.deepEqual(eventos.map((e) => e.titulo), [
      'Status: Em andamento → Concluída', 'Resultado registrado', 'Pendência 1 resolvida', 'Pendência 1 registrada', 'Demanda cadastrada',
    ]);
    assert.equal(eventos.at(-1).detalhe, 'Recebida de MPT');
  });

  it('demanda sem datas não gera histórico', () => {
    assert.deepEqual(historicoDaDemanda({}), []);
  });
});
