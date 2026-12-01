// Parte do motor do Portal P3 (Apps Script). Todos os arquivos .gs do projeto dividem o mesmo escopo:
// as funções daqui chamam as do Motor.gs, do Logica.gs e dos outros arquivos. Publicado pelo GitHub (veja LEIAME.md).

// ---------- Banco de efetivo (busca por RE no portal) ----------

/** Gatilho diário (e pelo editor): copia o banco de efetivo da planilha para o portal. */
function sincronizarEfetivo() {
  var ss = SpreadsheetApp.openById(CONFIG_P3.PLANILHA_EFETIVO);
  var abas = ss.getSheets().sort(function (a, b) {
    return (b.getName() === CONFIG_P3.ABA_EFETIVO) - (a.getName() === CONFIG_P3.ABA_EFETIVO);
  });
  var porRE = {};
  var resumo = [];
  abas.forEach(function (aba) {
    var linhas = aba.getLastRow();
    var colunas = aba.getLastColumn();
    if (linhas < 2 || colunas < 2) return;
    var lidos = linhasDoEfetivo(aba.getRange(1, 1, Math.min(linhas, 5000), Math.min(colunas, 30)).getValues());
    var novos = 0;
    lidos.forEach(function (p) {
      if (!porRE[p.chave]) { porRE[p.chave] = p; novos++; }
    });
    if (lidos.length) resumo.push(aba.getName() + ': ' + novos + ' novo(s) de ' + lidos.length);
  });
  var chaves = Object.keys(porRE);
  for (var i = 0; i < chaves.length; i += 400) {
    var writes = chaves.slice(i, i + 400).map(function (k) {
      var p = porRE[k];
      return {
        update: {
          name: caminhoDocs_() + '/efetivo/' + k,
          fields: jsParaValor({ re: p.re, posto: p.posto, nomeGuerra: p.nomeGuerra, telefone: p.telefone, nomeCompleto: p.nomeCompleto, email: p.email, opm: p.opm }).mapValue.fields
        }
      };
    });
    var r = firestore_('post', caminhoDocs_() + ':commit', { writes: writes });
    if (r.status !== 200) throw new Error('Firestore ' + r.status + ': ' + JSON.stringify(r.json));
  }
  Logger.log('Banco de efetivo: ' + chaves.length + ' policiais. ' + resumo.join(' | '));
}

/**
 * Policiais cadastrados à mão no portal (RE fora do banco, ex.: CFP na aba TDS): entram na aba BD Efetivo
 * da planilha (se o RE ainda não estiver lá) e deixam de ser "manual" no portal.
 */
function levarEfetivoManual_() {
  var novos = consultar_('efetivo', 'manual', true, 50);
  if (!novos.length) return;
  var aba = SpreadsheetApp.openById(CONFIG_P3.PLANILHA_EFETIVO).getSheetByName(CONFIG_P3.ABA_EFETIVO);
  if (!aba) throw new Error('Aba ' + CONFIG_P3.ABA_EFETIVO + ' não encontrada.');
  var valores = aba.getRange(1, 1, Math.max(aba.getLastRow(), 1), Math.max(aba.getLastColumn(), 1)).getValues();
  var naPlanilha = {};
  linhasDoEfetivo(valores).forEach(function (p) { naPlanilha[p.chave] = true; });
  novos.forEach(function (n) {
    if (!naPlanilha[n.id]) {
      var linha = novaLinhaEfetivo(valores, n.dados);
      if (!linha) throw new Error('A aba ' + CONFIG_P3.ABA_EFETIVO + ' não tem o cabeçalho com RE e NOME DE GUERRA.');
      aba.appendRow(linha);
      naPlanilha[n.id] = true;
    }
    gravarCampos_('efetivo/' + n.id, { manual: false, naPlanilhaEm: new Date().toISOString() });
  });
}
