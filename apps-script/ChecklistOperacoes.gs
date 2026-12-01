// Parte do motor do Portal P3 (Apps Script). Todos os arquivos .gs do projeto dividem o mesmo escopo:
// as funções daqui chamam as do Motor.gs, do Logica.gs e dos outros arquivos. Publicado pelo GitHub (veja LEIAME.md).

// ---------- Planilha de resultados (Checklist Operações) ----------

function idDaPasta_(url) {
  var m = /folders\/([\w-]+)/.exec(url || '') || /[?&]id=([\w-]+)/.exec(url || '');
  return m ? m[1] : '';
}

function pastaDaDemanda_(d) {
  var a = d.automacao || {};
  return a.cfpPasta || (a.cfp && a.cfp.pastaUrl) || '';
}

/** Gera as planilhas pedidas no checklist e atualiza datas/protocolos das que mudaram. */
function processarPlanilhas_() {
  consultar_('operacoes', 'planilha.status', 'pedida').forEach(function (op) {
    try {
      gerarPlanilha_(op);
    } catch (e) {
      gravarCampos_('operacoes/' + op.id, { planilha: { status: 'erro', erro: e.message } });
    }
  });
  consultar_('operacoes', 'planilhaDesatualizada', true).forEach(function (op) {
    try {
      if (op.dados.planilha && op.dados.planilha.status === 'pronta') atualizarCabecalho_(op);
      gravarCampos_('operacoes/' + op.id, { planilhaDesatualizada: false });
    } catch (e) {
      console.error('Planilha nº ' + op.id + ': ' + e.message);
    }
  });
}

function gerarPlanilha_(op) {
  var d = obterDoc_('demandas/' + op.id);
  if (!d) throw new Error('Demanda nº ' + op.id + ' não encontrada');
  var pastaId = idDaPasta_(pastaDaDemanda_(d));
  if (!pastaId) throw new Error('A pasta do CFP ainda não foi gerada (marque "Adicionar e gerar pasta CFP" na demanda)');
  var copia = DriveApp.getFileById(CONFIG_P3.PLANILHA_RESULTADO_MODELO)
    .makeCopy('Resultados - Nº ' + d.numero + ' - ' + d.saida, DriveApp.getFolderById(pastaId));
  var aba = SpreadsheetApp.openById(copia.getId()).getSheets()[0];
  var dias = diasDaOperacao(d.inicioBtl, d.terminoBtl);
  escreverCabecalho_(aba, dias, op.dados.protocolos || {});
  var campos = camposDaPlanilha(aba.getRange(1, 1, aba.getLastRow(), 2).getValues());
  gravarCampos_('operacoes/' + op.id, {
    planilha: {
      status: 'pronta',
      id: copia.getId(),
      url: copia.getUrl(),
      campos: campos,
      observacao: aba.getRange('B1').getDisplayValue(),
      dias: dias,
      saida: d.saida
    },
    planilhaDesatualizada: false
  });
}

/** Linha 1 = datas (a partir da coluna C), linha 2 = protocolo do Mapa Força de cada dia. */
function escreverCabecalho_(aba, dias, protocolos) {
  var precisa = 2 + Math.max(dias.length, 1);
  if (aba.getMaxColumns() < precisa) {
    var antes = aba.getMaxColumns();
    aba.insertColumnsAfter(antes, precisa - antes);
    aba.getRange(1, 3, aba.getMaxRows(), 1).copyTo(aba.getRange(1, antes + 1, aba.getMaxRows(), precisa - antes), SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
  }
  // Limpa datas antigas (se a operação ficou mais curta).
  var ultima = aba.getLastColumn();
  if (ultima > 2 + dias.length) aba.getRange(1, 3 + dias.length, 2, ultima - 2 - dias.length).clearContent();
  if (!dias.length) return;
  aba.getRange(1, 3, 1, dias.length).setValues([dias.map(dataLocal)]).setNumberFormat('dd/MM/yyyy');
  aba.getRange(2, 3, 1, dias.length).setValues([dias.map(function (dia) { return protocolos[dia] || ''; })]);
}

function atualizarCabecalho_(op) {
  var d = obterDoc_('demandas/' + op.id);
  if (!d) return;
  var dias = diasDaOperacao(d.inicioBtl, d.terminoBtl);
  escreverCabecalho_(SpreadsheetApp.openById(op.dados.planilha.id).getSheets()[0], dias, op.dados.protocolos || {});
  var p = op.dados.planilha;
  p.dias = dias;
  gravarCampos_('operacoes/' + op.id, { planilha: p });
}

/** Lançamentos da Sala de Operações -> coluna do dia na planilha (como o portal antigo fazia). */
function gravarResultados_() {
  consultar_('resultados', 'gravado', false).forEach(function (r) {
    var res = r.dados;
    try {
      var op = obterDoc_('operacoes/' + res.numero);
      if (!op || !op.planilha || !op.planilha.id) throw new Error('planilha da operação não encontrada');
      var aba = SpreadsheetApp.openById(op.planilha.id).getSheets()[0];
      var datas = aba.getRange(1, 1, 1, aba.getLastColumn()).getValues()[0];
      var col = -1;
      for (var i = 2; i < datas.length && col < 0; i++) {
        if (datas[i] instanceof Date && Utilities.formatDate(datas[i], 'America/Sao_Paulo', 'yyyy-MM-dd') === res.dia) col = i + 1;
      }
      if (col < 0) throw new Error('o dia ' + res.dia + ' não está na linha 1 da planilha');
      aba.getRange(3, col).setValue(res.protocoloResultado || '');
      Object.keys(res.valores || {}).forEach(function (linha) {
        aba.getRange(Number(linha), col).setValue(Number(res.valores[linha]));
      });
      gravarCampos_('resultados/' + r.id, { gravado: true, gravadoEm: new Date().toISOString(), erro: '' });
    } catch (e) {
      // Fica "não gravado" para tentar de novo; o erro aparece para a Sala.
      gravarCampos_('resultados/' + r.id, { erro: e.message });
    }
  });
}
