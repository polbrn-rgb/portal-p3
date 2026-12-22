// Parte do motor do Portal P3 (Apps Script). Todos os arquivos .gs do projeto dividem o mesmo escopo:
// as funções daqui chamam as do Motor.gs, do Logica.gs e dos outros arquivos. Publicado pelo GitHub (veja LEIAME.md).

// ---------- QAP (Quadro de Atividades do Policiamento) ----------
// A Sala do batalhão pede (qapEnvios/{dia}); o motor preenche a aba do dia ("01" a "31") da planilha do mês (cópia
// do modelo) e manda aos e-mails abaixo. Linhas da coluna B ("8M"): 8 a 72 (17, 42 e 63 são separadores).
// Iguais ao src/domain/qap.ts (o teste confere).
var EMAILS_QAP = ['8bpmmp3@policiamilitar.sp.gov.br', 'cpam11secop@policiamilitar.sp.gov.br'];
var QAP_PRIMEIRA_LINHA = 8;
var QAP_ULTIMA_LINHA = 72;
var QAP_SEPARADORES = [17, 42, 63];
var QAP_LINHAS_RELATO = [74, 75, 76, 77, 78];
var QAP_LINHA_OCORRENCIAS = 81;
var QAP_BATALHAO = '8º BPM/M';

function abaDoDiaQap(dia) {
  return String(dia).slice(8, 10);
}

function nomePlanilhaQap(mes) {
  return 'QAP 8º BPM-M ' + mes;
}

/** Coluna B, linhas 8 a 72: número da linha ou null (separador ou linha sem valor: fica como está). */
function colunaBQap(valores) {
  var r = [];
  for (var l = QAP_PRIMEIRA_LINHA; l <= QAP_ULTIMA_LINHA; l++) {
    var v = valores ? Number(valores[String(l)]) : NaN;
    r.push(QAP_SEPARADORES.indexOf(l) >= 0 || !isFinite(v) || v < 0 ? null : Math.round(v * 1000) / 1000);
  }
  return r;
}

/** Linhas da tabela "Ocorrências/Indiciado/Sindicado" (colunas A a I; B fica vazia, como no cabeçalho). */
function linhasOcorrenciasQap(ocorrencias) {
  return (ocorrencias || []).slice(0, 100).map(function (o) {
    var c = (o && o.linha) || [];
    var t = function (i) { return String(c[i] == null ? '' : c[i]).slice(0, 200); };
    return [t(0), '', t(1), t(2), t(3), t(4), t(5), t(6), t(7) || QAP_BATALHAO];
  });
}

/** Total do mês na aba "Total": soma das abas dos dias (a fórmula do modelo, '01:31', não funciona no Google). */
function formulaTotalQap(abas, coluna, linha) {
  return '=SUM(' + abas.map(function (a) { return "'" + a + "'!" + coluna + linha; }).join(',') + ')';
}

/** A planilha é a do modelo do QAP? (confere duas linhas antes de escrever). */
function modeloQapConfere(a8, a80) {
  return /^quantidade de ocorr/i.test(String(a8).trim()) && /^ocorr[eê]ncias\/indiciado/i.test(String(a80).trim());
}

// ---------- Sala de Operações → QAP do dia ----------
// A Sala do batalhão pede em qapEnvios/{dia} (status "pedido"). O motor abre a planilha do mês (cópia do modelo,
// guardada na propriedade QAP_{AAAA-MM}), escreve a aba do dia, deixa a aba Total somando os dias e envia pelo Gmail
// da P/3 aos EMAILS_QAP (fixos aqui e nas regras do banco), com a planilha do mês em .xlsx.

function pastaQap_() {
  var props = PropertiesService.getScriptProperties();
  var id = CONFIG_P3.PASTA_QAP || props.getProperty('PASTA_QAP');
  if (id) return DriveApp.getFolderById(id);
  var pasta = DriveApp.createFolder('Portal P3 - QAP');
  props.setProperty('PASTA_QAP', pasta.getId());
  return pasta;
}

function processarQap_() {
  acertarEnviosParados_('qapEnvios');
  consultar_('qapEnvios', 'status', 'pedido', 3).forEach(function (e) {
    gravarCampos_('qapEnvios/' + e.id, { status: 'enviando' });
    var url = '';
    try {
      var d = e.dados;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(d.dia)) || d.dia !== e.id) throw new Error('Dia inválido.');
      var ss = planilhaQapDoMes_(d.dia.slice(0, 7));
      preencherAbaQap_(ss, d);
      SpreadsheetApp.flush();
      url = ss.getUrl();
      var anexo = anexoEmail_({ tipo: 'planilha', id: ss.getId(), nome: ss.getName() });
      GmailApp.sendEmail(EMAILS_QAP.join(','), String(d.assunto || '').slice(0, 200), String(d.corpo || '').slice(0, 5000), {
        name: 'Sala de Operações - 8º BPM/M',
        attachments: [anexo]
      });
    } catch (err) {
      gravarCampos_('qapEnvios/' + e.id, { status: 'erro', erro: err.message });
      return;
    }
    marcarEnviado_('qapEnvios', e.id, { status: 'enviado', enviadoEm: new Date().toISOString(), planilhaUrl: url, erro: '' });
  });
}

/** A planilha do mês; na primeira vez, copia o modelo, zera as abas dos dias e liga a aba Total às abas dos dias. */
function planilhaQapDoMes_(mes) {
  var props = PropertiesService.getScriptProperties();
  var chave = 'QAP_' + mes;
  var id = props.getProperty(chave);
  if (id) {
    try {
      var arq = DriveApp.getFileById(id);
      if (!arq.isTrashed()) return SpreadsheetApp.openById(id);
    } catch (e) {
      // apagada: cria de novo
    }
  }
  var copia = DriveApp.getFileById(CONFIG_P3.PLANILHA_QAP_MODELO).makeCopy(nomePlanilhaQap(mes), pastaQap_());
  var ss = SpreadsheetApp.openById(copia.getId());
  var dias = ss.getSheets().map(function (a) { return a.getName(); }).filter(function (n) { return /^\d{2}$/.test(n); });
  dias.forEach(function (n) { zerarAbaQap_(ss.getSheetByName(n)); });
  var total = ss.getSheetByName('Total');
  if (total) {
    var faixa = total.getRange('B' + QAP_PRIMEIRA_LINHA + ':C' + QAP_ULTIMA_LINHA);
    var formulas = faixa.getFormulas().map(function (linha, i) {
      return linha.map(function (f, j) {
        return f ? formulaTotalQap(dias, j === 0 ? 'B' : 'C', QAP_PRIMEIRA_LINHA + i) : '';
      });
    });
    faixa.setFormulas(formulas);
  }
  props.setProperty(chave, ss.getId());
  return ss;
}

/** Tira os números do exemplo (B e C, menos as fórmulas), a data e as ocorrências. */
function zerarAbaQap_(aba) {
  var faixa = aba.getRange('B' + QAP_PRIMEIRA_LINHA + ':C' + QAP_ULTIMA_LINHA);
  faixa.setValues(faixa.getFormulas().map(function (l) { return l.map(function (f) { return f || ''; }); }));
  aba.getRange('C5').clearContent();
  var elab = linhaElaboradoQap_(aba);
  if (elab > QAP_LINHA_OCORRENCIAS) aba.getRange('A' + QAP_LINHA_OCORRENCIAS + ':I' + (elab - 1)).clearContent();
}

function linhaElaboradoQap_(aba) {
  var col = aba.getRange('A' + QAP_LINHA_OCORRENCIAS + ':A' + (QAP_LINHA_OCORRENCIAS + 200)).getValues();
  for (var i = 0; i < col.length; i++) if (/^ELABORADO/i.test(String(col[i][0]).trim())) return QAP_LINHA_OCORRENCIAS + i;
  throw new Error('Não achei a linha "ELABORADO" na aba do dia.');
}

function preencherAbaQap_(ss, d) {
  var aba = ss.getSheetByName(abaDoDiaQap(d.dia));
  if (!aba) throw new Error('A planilha não tem a aba ' + abaDoDiaQap(d.dia) + '.');
  if (!modeloQapConfere(aba.getRange('A8').getValue(), aba.getRange('A80').getValue())) {
    throw new Error('A aba ' + aba.getName() + ' não está no desenho do modelo do QAP (linhas 8 e 80).');
  }
  var p = d.dia.split('-');
  aba.getRange('C5').setValue(new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2])));

  // Coluna B: só as linhas com número (fórmulas e separadores ficam).
  var faixa = aba.getRange('B' + QAP_PRIMEIRA_LINHA + ':B' + QAP_ULTIMA_LINHA);
  var atuais = faixa.getFormulas();
  var valores = faixa.getValues();
  var novos = colunaBQap(d.valores);
  faixa.setValues(novos.map(function (v, i) { return [atuais[i][0] || (v === null ? valores[i][0] : v)]; }));

  // Relatos: o texto do dia ou, sem ocorrência, o modelo do CPA (como vem na planilha modelo).
  var modelo = SpreadsheetApp.openById(CONFIG_P3.PLANILHA_QAP_MODELO).getSheetByName('01')
    .getRange('A' + QAP_LINHAS_RELATO[0] + ':A' + QAP_LINHAS_RELATO[QAP_LINHAS_RELATO.length - 1]).getValues();
  var textos = d.textos || {};
  aba.getRange('A' + QAP_LINHAS_RELATO[0] + ':A' + QAP_LINHAS_RELATO[QAP_LINHAS_RELATO.length - 1])
    .setValues(QAP_LINHAS_RELATO.map(function (l, i) { return [textos[String(l)] ? String(textos[String(l)]).slice(0, 8000) : modelo[i][0]]; }));

  // Ocorrências: abre linhas antes do "ELABORADO" quando não cabem.
  var linhas = linhasOcorrenciasQap(d.ocorrencias);
  var elab = linhaElaboradoQap_(aba);
  var cabem = elab - QAP_LINHA_OCORRENCIAS;
  if (linhas.length > cabem) {
    aba.insertRowsBefore(elab, linhas.length - cabem);
    elab += linhas.length - cabem;
  }
  if (elab > QAP_LINHA_OCORRENCIAS) aba.getRange('A' + QAP_LINHA_OCORRENCIAS + ':I' + (elab - 1)).clearContent();
  if (linhas.length) aba.getRange(QAP_LINHA_OCORRENCIAS, 1, linhas.length, 9).setValues(linhas);
  aba.getRange('A' + elab).setValue('ELABORADO: ' + String(d.elaborado || '').slice(0, 120));
}
