// Parte do motor do Portal P3 (Apps Script). Todos os arquivos .gs do projeto dividem o mesmo escopo:
// as funções daqui chamam as do Motor.gs, do Logica.gs e dos outros arquivos. Publicado pelo GitHub (veja LEIAME.md).

// ---------- Aperfeiçoamento → ICC ----------

/** ICC nova: cópia zerada do modelo ("ICC nº"); respostas das Cias: coluna da Cia na planilha. */
function processarIcc_() {
  consultar_('iccs', 'planilha.status', 'pedida').forEach(function (i) {
    try {
      var ss = criarPlanilhaIcc_(i.dados.numero);
      gravarCampos_('iccs/' + i.id, { planilha: { status: 'pronta', id: ss.getId(), url: ss.getUrl() } });
    } catch (err) {
      gravarCampos_('iccs/' + i.id, { planilha: { status: 'erro', erro: err.message } });
    }
  });
  consultar_('respostasIcc', 'gravado', false, 30).forEach(function (r) {
    var x = r.dados;
    if (x.erro && x.erroEm && Date.now() - new Date(x.erroEm).getTime() < 30 * 60 * 1000) return;
    try {
      var icc = obterDoc_('iccs/' + x.iccId);
      if (!icc || !icc.planilha || icc.planilha.status !== 'pronta') return; // espera a planilha ficar pronta
      var aba = abaIcc_(SpreadsheetApp.openById(icc.planilha.id));
      var cel = celulasIcc(x.unidadeId, x);
      Object.keys(cel).forEach(function (c) { aba.getRange(c).setValue(cel[c]); });
      gravarCampos_('respostasIcc/' + r.id, { gravado: true, gravadoEm: new Date().toISOString(), erro: '' });
    } catch (err) {
      gravarCampos_('respostasIcc/' + r.id, { erro: err.message, erroEm: new Date().toISOString() });
    }
  });
}

function abaIcc_(ss) {
  var aba = ss.getSheets()[0];
  var lidos = {};
  Object.keys(ANCORAS_ICC).forEach(function (c) { lidos[c] = aba.getRange(c).getDisplayValue(); });
  var erro = conferirAncoras(ANCORAS_ICC, lidos);
  if (erro) throw new Error(erro);
  return aba;
}

function criarPlanilhaIcc_(numero) {
  var modelo = DriveApp.getFileById(CONFIG_P3.PLANILHA_ICC_MODELO);
  var pastas = modelo.getParents();
  var pasta = pastas.hasNext() ? pastas.next() : DriveApp.getRootFolder();
  var nome = 'ICC ' + numero;
  var existente = pasta.getFilesByName(nome);
  var ss = SpreadsheetApp.open(existente.hasNext() ? existente.next() : modelo.makeCopy(nome, pasta));
  var aba = abaIcc_(ss);
  aba.getRange('D5:K8').clearContent(); // zera as Cias e o EM
  aba.getRange('B5').setValue(Number(numero) || numero);
  aba.setName(nome);
  return ss;
}
