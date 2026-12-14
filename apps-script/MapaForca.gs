// Parte do motor do Portal P3 (Apps Script). Todos os arquivos .gs do projeto dividem o mesmo escopo:
// as funções daqui chamam as do Motor.gs, do Logica.gs e dos outros arquivos. Publicado pelo GitHub (veja LEIAME.md).

// ---------- Operações → Mapa Força: nº de cada mapa na planilha de resultado ----------
// O portal grava em config/mapaForca envios.OPERACAO = { status: 'pedido', planilha (link), numeros: { 'aaaa-mm-dd': nº } }.
// O motor procura cada data na linha 1 de todas as abas e põe o nº na linha 2 embaixo dela. Célula já preenchida
// com outro nº não muda (só avisa); data que não está na planilha também só avisa.

/** abas = [{ datas: ['aaaa-mm-dd' da linha 1], nums: [linha 2] }] -> onde gravar e o que avisar. */
function celulasDoMapa(abas, numeros) {
  var r = { gravar: [], iguais: [], outros: [], semData: [] };
  Object.keys(numeros).sort().forEach(function (dia) {
    for (var a = 0; a < abas.length; a++) {
      var c = abas[a].datas.indexOf(dia);
      if (c < 0) continue;
      var atual = String(abas[a].nums[c] == null ? '' : abas[a].nums[c]).trim();
      if (!atual) r.gravar.push({ aba: a, coluna: c + 1, numero: numeros[dia] });
      else (atual === String(numeros[dia]) ? r.iguais : r.outros).push(dia);
      return;
    }
    r.semData.push(dia);
  });
  return r;
}

/** Resumo para a P/3: "3 nº(s) gravado(s). Já estavam: 01/12. Com outro nº (não mudei): 02/12. Sem a data na linha 1: 05/12." */
function textoDoMapa(r) {
  var dm = function (dias) { return dias.map(function (d) { return d.slice(8, 10) + '/' + d.slice(5, 7); }).join(', '); };
  return [r.gravar.length + ' nº(s) gravado(s).']
    .concat(r.iguais.length ? ['Já estavam: ' + dm(r.iguais) + '.'] : [])
    .concat(r.outros.length ? ['Com outro nº (não mudei): ' + dm(r.outros) + '.'] : [])
    .concat(r.semData.length ? ['Sem a data na linha 1: ' + dm(r.semData) + '.'] : [])
    .join(' ');
}

/** Data da linha 1 (data de verdade ou texto dd/mm/aaaa) -> 'aaaa-mm-dd'. */
function diaDaCelula_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, 'America/Sao_Paulo', 'yyyy-MM-dd');
  var m = /(\d{2})\/(\d{2})\/(\d{4})/.exec(String(v));
  return m ? m[3] + '-' + m[2] + '-' + m[1] : '';
}

function processarMapaForca_() {
  var envios = (obterDoc_('config/mapaForca') || {}).envios || {};
  Object.keys(envios).forEach(function (chave) {
    var envio = envios[chave];
    if (envio.status !== 'pedido') return;
    var fim = {};
    fim[chave] = Object.assign({}, envio, gravarMapaForca_(envio));
    gravarSubcampos_('config/mapaForca', 'envios', fim);
  });
}

function gravarMapaForca_(envio) {
  var ss;
  try {
    ss = SpreadsheetApp.openById((/\/d\/([\w-]+)/.exec(envio.planilha) || [])[1]);
  } catch (e) {
    return { status: 'erro', resultado: 'O motor não abriu a planilha: ela tem que ser Planilhas Google (não .xlsx) e o motor precisa poder editar.' };
  }
  try {
    var abas = ss.getSheets();
    var r = celulasDoMapa(abas.map(function (aba) {
      var v = aba.getLastColumn() ? aba.getRange(1, 1, 2, aba.getLastColumn()).getValues() : [[], []];
      return { datas: v[0].map(diaDaCelula_), nums: v[1] };
    }), envio.numeros || {});
    r.gravar.forEach(function (g) { abas[g.aba].getRange(2, g.coluna).setValue(Number(g.numero)); });
    return { status: 'gravado', resultado: textoDoMapa(r) };
  } catch (e) {
    return { status: 'erro', resultado: e.message };
  }
}
