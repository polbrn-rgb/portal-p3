// Parte do motor do Portal P3 (Apps Script). Todos os arquivos .gs do projeto dividem o mesmo escopo:
// as funções daqui chamam as do Motor.gs, do Logica.gs e dos outros arquivos. Publicado pelo GitHub (veja LEIAME.md).

// ---------- Operações → Documentos Mensais ----------

/**
 * Envios das Cias -> células da planilha (e a legenda). Antes de gravar o primeiro envio de um mês novo,
 * guarda a cópia do mês anterior na pasta de arquivo e zera a planilha. Também atende os pedidos da P/3
 * ("Arquivar e zerar" / "Arquivar cópia").
 */
function processarDocsMensais_() {
  var cfg = obterDoc_('config/documentosMensais');
  if (!cfg || !cfg.documentos) return;
  var docs = {};
  cfg.documentos.forEach(function (d) { docs[d.id] = d; });
  var estados = {};
  listarTodos_('estadoDocsMensais', ['mesRef', 'pedidoArquivar', 'arquivados']).forEach(function (e) { estados[e.id] = e.dados; });

  Object.keys(estados).forEach(function (id) {
    var e = estados[id];
    if (!e.pedidoArquivar || !docs[id]) return;
    try {
      arquivarDocMensal_(docs[id], e.pedidoArquivar, e);
      gravarCampos_('estadoDocsMensais/' + id, { pedidoArquivar: '', mesRef: proximoMes(e.pedidoArquivar), arquivados: e.arquivados || {}, erro: '' });
      e.mesRef = proximoMes(e.pedidoArquivar);
      e.pedidoArquivar = '';
    } catch (err) {
      gravarCampos_('estadoDocsMensais/' + id, { pedidoArquivar: '', erro: 'Arquivar: ' + err.message });
    }
  });

  consultar_('docsMensais', 'gravado', false, 30).forEach(function (envio) {
    var en = envio.dados;
    if (en.erro && en.erroEm && Date.now() - new Date(en.erroEm).getTime() < 30 * 60 * 1000) return; // espera para tentar de novo
    try {
      var doc = docs[en.docId];
      if (doc && doc.direto) {
        // Preenchido direto na aba da Cia: o envio é só a confirmação; nada a gravar.
        gravarCampos_('docsMensais/' + envio.id, { gravado: true, gravadoEm: new Date().toISOString(), erro: '' });
        return;
      }
      if (!doc || !doc.celulas) throw new Error('documento sem configuração no portal');
      var e = estados[en.docId] || {};
      var acao = acaoEnvioMensal(e.mesRef, en.mesRef);
      if (acao === 'antigo') throw new Error('o mês ' + en.mesRef + ' já foi arquivado e a planilha está em outro mês');
      if (acao === 'arquivarAntes') arquivarDocMensal_(doc, e.mesRef, e);
      gravarEnvioMensal_(doc, en);
      e.mesRef = en.mesRef;
      estados[en.docId] = e;
      gravarCampos_('estadoDocsMensais/' + en.docId, { mesRef: en.mesRef, arquivados: e.arquivados || {} });
      gravarCampos_('docsMensais/' + envio.id, { gravado: true, gravadoEm: new Date().toISOString(), erro: '' });
    } catch (err) {
      gravarCampos_('docsMensais/' + envio.id, { erro: err.message, erroEm: new Date().toISOString() });
    }
  });
}

/** Aba da Cia (ou a única), conferida pelas âncoras do mês. */
function abaDoDocMensal_(doc, u, mesRef, cache) {
  var nome = abaDaCia(doc, u);
  if (cache && cache[nome]) return cache[nome];
  var ss = SpreadsheetApp.openById(doc.planilhaId);
  var aba = nome ? ss.getSheetByName(nome) : ss.getSheets()[0];
  if (!aba) throw new Error('aba "' + nome + '" não encontrada');
  var ancoras = ancorasDoMes(doc, mesRef);
  var lidos = {};
  Object.keys(ancoras).forEach(function (c) { lidos[c] = aba.getRange(c).getDisplayValue(); });
  var erro = conferirAncoras(ancoras, lidos);
  if (erro) throw new Error((nome ? 'aba "' + nome + '": ' : '') + erro);
  if (cache) cache[nome] = aba;
  return aba;
}

function gravarEnvioMensal_(doc, en) {
  var aba = abaDoDocMensal_(doc, en.unidadeId, en.mesRef);
  var celulas = doc.celulas[en.unidadeId];
  if (!celulas) throw new Error('a ' + en.unidadeId + ' não preenche este documento');
  Object.keys(celulas).forEach(function (campo) {
    var v = (en.valores || {})[campo];
    aba.getRange(resolverCelula(celulas[campo], en.mesRef, doc.colunaJaneiro, doc.colunaTrimestre1)).setValue(v === undefined || v === null ? '' : v);
  });
  if (doc.legenda && doc.legenda.celulas && doc.legenda.celulas[en.unidadeId]) {
    aba.getRange(doc.legenda.celulas[en.unidadeId]).setValue(textoDoMes(doc.legenda.modelo, en.mesRef, en.respondidoPor));
  }
  if (doc.mes && doc.mes.celula) aba.getRange(doc.mes.celula).setValue(textoDoMes(doc.mes.modelo, en.mesRef));
}

/** Mês de referência de hoje (no mês M as Cias mandam os dados do mês M-1). */
function mesReferenciaHoje_() {
  var hoje = Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyy-MM');
  var p = hoje.split('-').map(Number);
  return p[1] === 1 ? (p[0] - 1) + '-12' : p[0] + '-' + ('0' + (p[1] - 1)).slice(-2);
}

/** Diagnóstico: confere as abas de cada documento preenchido pelo portal. */
function conferirDocMensal_(doc) {
  var mes = mesReferenciaHoje_();
  var cache = {};
  Object.keys(doc.celulas || {}).forEach(function (u) { abaDoDocMensal_(doc, u, mes, cache); });
  return Object.keys(cache).length;
}

/** Pasta do mês dentro da pasta de arquivo (ex.: "2026-10 OUT"). */
function pastaArquivoDoMes_(mesRef) {
  var raiz = DriveApp.getFolderById(CONFIG_P3.PASTA_DOCS_MENSAIS_ARQUIVO);
  var nome = mesRef + ' ' + MESES_SIGLA[Number(mesRef.slice(5)) - 1];
  var it = raiz.getFoldersByName(nome);
  return it.hasNext() ? it.next() : raiz.createFolder(nome);
}

/** Guarda a cópia do mês e, se o documento é preenchido pelo portal, zera as células das Cias e a legenda. */
function arquivarDocMensal_(doc, mesRef, estado) {
  var copia = DriveApp.getFileById(doc.planilhaId).makeCopy(nomeArquivoMensal(doc.nome, mesRef), pastaArquivoDoMes_(mesRef));
  estado.arquivados = estado.arquivados || {};
  estado.arquivados[mesRef] = copia.getUrl();
  if (doc.direto) return zerarDocDireto_(doc, mesRef);
  var zerar = valoresParaZerar(doc, mesRef);
  if (!zerar.length) return; // planilha do ano todo: só a cópia
  var cache = {};
  zerar.forEach(function (x) { abaDoDocMensal_(doc, x.u, mesRef, cache).getRange(x.celula).setValue(x.valor); });
  if (doc.legenda && doc.legenda.celulas) {
    Object.keys(doc.legenda.celulas).forEach(function (u) { abaDoDocMensal_(doc, u, mesRef, cache).getRange(doc.legenda.celulas[u]).clearContent(); });
  }
  if (doc.mes && doc.mes.celula) {
    Object.keys(cache).forEach(function (n) { cache[n].getRange(doc.mes.celula).setValue(textoDoMes(doc.mes.modelo, proximoMes(mesRef))); });
  }
}

/** Abas do documento preenchido direto, conferidas pelas âncoras (todas antes de apagar qualquer uma). */
function abasDiretas_(doc) {
  var ss = SpreadsheetApp.openById(doc.planilhaId);
  return doc.direto.abas.map(function (nome) {
    var aba = ss.getSheetByName(nome);
    if (!aba) throw new Error('aba "' + nome + '" não encontrada');
    var lidos = {};
    Object.keys(doc.direto.ancoras || {}).forEach(function (c) { lidos[c] = aba.getRange(c).getDisplayValue(); });
    var erro = conferirAncoras(doc.direto.ancoras, lidos);
    if (erro) throw new Error('aba "' + nome + '": ' + erro);
    return aba;
  });
}

/** R.R. e afins: apaga os registros de cada aba (a formatação fica) e põe o próximo mês no cabeçalho. */
function zerarDocDireto_(doc, mesRef) {
  var plano = zerarDireto(doc.direto, mesRef);
  var abas = abasDiretas_(doc);
  abas.forEach(function (aba) { aba.getRange(plano.limpar).clearContent(); });
  if (plano.mes) {
    var abaMes = SpreadsheetApp.openById(doc.planilhaId).getSheetByName(plano.mes.aba);
    if (abaMes) abaMes.getRange(plano.mes.celula).setValue(plano.mes.valor);
  }
}
