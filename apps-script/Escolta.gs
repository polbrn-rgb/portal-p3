// Parte do motor do Portal P3 (Apps Script). Todos os arquivos .gs do projeto dividem o mesmo escopo:
// as funções daqui chamam as do Motor.gs, do Logica.gs e dos outros arquivos. Publicado pelo GitHub (veja LEIAME.md).

// ---------- Numerador → Escoltas: linha na planilha "Escolta de Preso" ----------
// O portal grava a demanda com "escolta" (nome, oficio, data, horario, cia) e escoltaPendente = true.
// O motor escreve as colunas A a I na primeira linha livre depois da última preenchida (segue de onde parou).

var ASSUNTO_ESCOLTA = 'ESCOLTA DE PRESO';

/** Nº da mensagem que vai na coluna "responsável": 2213 (até 2026) ou 001 de "8BPMM-001/03/27". */
function numeroDaEscolta(d) {
  var m = /-(\d+)\//.exec(d.numeroDocumento || '');
  return m ? m[1] : String(d.numero);
}

/**
 * Índice (em "valores", linhas a partir da 4, colunas A a I) onde gravar: a linha desta demanda, se já foi gravada
 * (a rodada caiu antes de avisar o portal), ou a seguinte à última preenchida de C a I. O número sozinho não basta: de 2027 em diante cada tipo de saída tem o seu
 * 001, então confere também o nome e a data da escolta (na dúvida, linha nova: nunca grava por cima de outra).
 */
function linhaDaEscolta(valores, d) {
  var dela = new RegExp('(^|-)\\s*' + numeroDaEscolta(d) + '\\s*$');
  var nome = String(d.escolta.nome).trim();
  var data = dataDaEscolta_(d.escolta.data).getTime();
  var ultima = -1;
  for (var i = 0; i < valores.length; i++) {
    if (dela.test(String(valores[i][8] || '')) && String(valores[i][2]).trim() === nome && new Date(valores[i][4]).getTime() === data) return i;
    if (valores[i].slice(2, 9).some(function (x) { return String(x).trim() !== ''; })) ultima = i;
  }
  return ultima + 1;
}

function dataDaEscolta_(iso) {
  var p = String(iso).split('-');
  return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
}

/** CONTROLE, ASSUNTO, NOME, Nº OFÍCIO, DATA, HORÁRIO, DESTINO, DATA ENVIO, responsável ("Haffner - 2213"). */
function valoresDaEscolta(d, controle, indice) {
  var e = d.escolta;
  var quem = String(d.responsavel || '').replace(/^\S+\s+/, ''); // "Cb Haffner" -> "Haffner"
  var numero = numeroDaEscolta(d);
  return [
    String(controle || '').trim() || ('000' + (indice + 1)).slice(-4),
    ASSUNTO_ESCOLTA,
    e.nome,
    e.oficio,
    dataDaEscolta_(e.data),
    e.horario,
    e.cia === 'ft' ? 'FT' : e.cia.charAt(0) + 'ª Cia PM',
    dataDaEscolta_(d.dataEntrada),
    quem ? quem + ' - ' + numero : numero
  ];
}

function processarEscoltas_() {
  var lista = consultar_('demandas', 'escoltaPendente', true, 10);
  if (!lista.length) return;
  var aba = SpreadsheetApp.openById(CONFIG_P3.PLANILHA_ESCOLTA).getSheetByName(CONFIG_P3.ABA_ESCOLTA);
  lista.forEach(function (doc) {
    try {
      var valores = aba.getRange(4, 1, Math.max(aba.getLastRow() - 3, 1), 9).getValues();
      var i = linhaDaEscolta(valores, doc.dados);
      aba.getRange(4 + i, 1, 1, 9).setValues([valoresDaEscolta(doc.dados, (valores[i] || [])[0], i)]);
      gravarCampos_('demandas/' + doc.id, { escoltaPendente: false, escoltaLinha: 4 + i, escoltaErro: '' });
    } catch (err) {
      gravarCampos_('demandas/' + doc.id, { escoltaErro: err.message });
    }
  });
}
