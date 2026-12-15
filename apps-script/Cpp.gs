// Parte do motor do Portal P3 (Apps Script). Todos os arquivos .gs do projeto dividem o mesmo escopo:
// as funções daqui chamam as do Motor.gs, do Logica.gs e dos outros arquivos. Publicado pelo GitHub (veja LEIAME.md).

// ---------- Operações → Gerador CPP: a pasta da operação e os PDFs dos CPPs ----------
// O portal calcula os CPPs (src/domain/cpp.ts) e grava em config/geradorCpp.pedido { status: 'pedido', pasta,
// operacao, data, inicio, termino, horas, revista, cpps: [{ numero, linhas: [{ atividade, dur, inicio, fim, local }] }] }.
// O motor cria a pasta "NOME - dd-mm-aaaa" dentro de CONFIG_P3.PASTA_CPP (" (2)" se já existir), salva um PDF por CPP
// e um com todos, e responde no pedido (sem os cpps, para o documento não crescer).

var CABECALHO_CPP = ['SECRETARIA DA SEGURANÇA PÚBLICA', 'POLÍCIA MILITAR DO ESTADO DE SÃO PAULO', 'CPC  -  CPA/M-11  -  8º BPM/M'];

function escaparCpp_(t) {
  return String(t == null ? '' : t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** "BRAVO - 05-01-2027" livre na pasta: se já existir, "BRAVO - 05-01-2027 (2)", "(3)"… */
function nomeLivreCpp(existentes, nome) {
  if (existentes.indexOf(nome) < 0) return nome;
  for (var n = 2; ; n++) if (existentes.indexOf(nome + ' (' + n + ')') < 0) return nome + ' (' + n + ')';
}

/** "CPP 01 - BRAVO.pdf" (dois dígitos para ficar em ordem na pasta). */
function nomeArquivoCpp(numero, operacao) {
  return 'CPP ' + (numero < 10 ? '0' : '') + numero + ' - ' + operacao + '.pdf';
}

/** HTML (A4 retrato) de um ou mais CPPs, um por página, no mesmo formato da planilha antiga. */
function htmlDosCpps(pedido, cpps) {
  var e = escaparCpp_;
  var paginas = cpps.map(function (c, i) {
    var linhas = (c.linhas || []).map(function (l) {
      return '<tr><td>' + e(l.atividade) + '</td><td class="n">' + e(l.dur) + '</td><td class="n">' + e(l.inicio) +
        '</td><td class="n">' + e(l.fim) + '</td><td>' + e(l.local) + '</td></tr>';
    }).join('');
    return '<div class="pagina"' + (i < cpps.length - 1 ? ' style="page-break-after:always"' : '') + '>' +
      CABECALHO_CPP.map(function (t) { return '<p class="cab">' + e(t) + '</p>'; }).join('') +
      '<h1>' + e(pedido.operacao) + '</h1>' +
      '<table class="info"><tr><th>Data</th><td>' + e(pedido.data) + '</td><th>Início</th><td>' + e(pedido.inicio) +
      '</td><th>Término</th><td>' + e(pedido.termino) + '</td><th>Qtd Horas</th><td>' + e(pedido.horas) + '</td></tr>' +
      '<tr><th>Revista</th><td colspan="7">' + e(pedido.revista) + '</td></tr></table>' +
      '<h2>CPP ' + e(c.numero) + '</h2>' +
      '<table class="cpp"><tr><th>Atividade</th><th>Duração (min)</th><th>QTR Início</th><th>QTR Término</th>' +
      '<th>Local da Operação</th></tr>' + linhas + '</table></div>';
  }).join('');
  return '<html><head><meta charset="utf-8"><style>' +
    '@page{size:A4 portrait;margin:12mm}body{font-family:Arial,sans-serif;font-size:11px}' +
    '.cab{text-align:center;font-weight:bold;margin:0}h1{text-align:center;font-size:15px;margin:10px 0}' +
    'h2{text-align:center;font-size:14px;margin:10px 0 6px}table{border-collapse:collapse;width:100%}' +
    'th,td{border:1px solid #000;padding:4px}th{background:#d9d9d9}.n{text-align:center;white-space:nowrap}' +
    '</style></head><body>' + paginas + '</body></html>';
}

function pdfDoCpp_(pedido, cpps, nome) {
  return Utilities.newBlob(htmlDosCpps(pedido, cpps), 'text/html', 'cpp.html').getAs('application/pdf').setName(nome);
}

function processarCpp_() {
  var pedido = (obterDoc_('config/geradorCpp') || {}).pedido;
  if (!pedido || pedido.status !== 'pedido') return;
  var resumo = {};
  Object.keys(pedido).forEach(function (k) { if (k !== 'cpps') resumo[k] = pedido[k]; });
  // Marca antes de começar: se o Google cortar no meio, não cria a pasta de novo na próxima rodada.
  gravarCampos_('config/geradorCpp', { pedido: Object.assign({}, pedido, { status: 'gerando' }) });
  try {
    var raiz = DriveApp.getFolderById(CONFIG_P3.PASTA_CPP);
    var existentes = [];
    var it = raiz.getFolders();
    while (it.hasNext()) existentes.push(it.next().getName());
    var pasta = raiz.createFolder(nomeLivreCpp(existentes, pedido.pasta));
    var cpps = pedido.cpps || [];
    cpps.forEach(function (c) { pasta.createFile(pdfDoCpp_(pedido, [c], nomeArquivoCpp(c.numero, pedido.operacao))); });
    pasta.createFile(pdfDoCpp_(pedido, cpps, 'CPPs (todos) - ' + pedido.operacao + '.pdf'));
    gravarCampos_('config/geradorCpp', { pedido: Object.assign(resumo, {
      status: 'gerado', pastaCriada: pasta.getName(), link: pasta.getUrl(), resultado: cpps.length + ' CPP(s) + 1 PDF com todos.'
    }) });
  } catch (e) {
    gravarCampos_('config/geradorCpp', { pedido: Object.assign(resumo, { status: 'erro', resultado: 'O motor não gerou os CPPs: ' + e.message }) });
  }
}
