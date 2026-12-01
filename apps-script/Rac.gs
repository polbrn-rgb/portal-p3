// Parte do motor do Portal P3 (Apps Script). Todos os arquivos .gs do projeto dividem o mesmo escopo:
// as funções daqui chamam as do Motor.gs, do Logica.gs e dos outros arquivos. Publicado pelo GitHub (veja LEIAME.md).

// ---------- Operações → RAC: arquivar o RAC GERAL no Drive ----------

var TIPO_PPTX = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';

/**
 * Meses com o RAC GERAL pedido para arquivar: monta o .pptx das partes (racArquivo/{mes}), cria na pasta de
 * arquivo (trocando o de mesmo nome), grava o link no mês e apaga do banco o arquivo e os prints do mês.
 */
function processarRac_() {
  consultar_('racMeses', 'arquivo.status', 'pedido', 5).forEach(function (m) {
    var mes = m.id;
    var nome = (m.dados.arquivo && m.dados.arquivo.nome) || '';
    try {
      var cab = obterDoc_('racArquivo/' + mes);
      if (!cab) throw new Error('O arquivo do RAC GERAL não chegou ao portal. Arquive de novo.');
      var b64 = '';
      for (var i = 0; i < cab.partes; i++) {
        var parte = obterDoc_('racArquivo/' + mes + '/partes/' + i);
        if (!parte) throw new Error('O arquivo do RAC GERAL está incompleto. Arquive de novo.');
        b64 += parte.dados;
      }
      var pasta = DriveApp.getFolderById(CONFIG_P3.PASTA_RAC_ARQUIVO);
      var antigos = pasta.getFilesByName(cab.nome);
      while (antigos.hasNext()) antigos.next().setTrashed(true);
      var arq = pasta.createFile(Utilities.newBlob(Utilities.base64Decode(b64), TIPO_PPTX, cab.nome));
      gravarCampos_('racMeses/' + mes, { arquivo: { status: 'pronto', nome: cab.nome, url: arq.getUrl(), prontoEm: new Date().toISOString() } });
      apagarDoRac_(mes, cab.partes);
    } catch (err) {
      gravarCampos_('racMeses/' + mes, { arquivo: { status: 'erro', nome: nome, erro: err.message } });
    }
  });
}

/** Depois de arquivado: apaga o .pptx em partes e os prints do mês (os números ficam como histórico). */
function apagarDoRac_(mes, partes) {
  for (var i = 0; i < partes; i++) firestore_('delete', caminhoDocs_() + '/racArquivo/' + mes + '/partes/' + i);
  firestore_('delete', caminhoDocs_() + '/racArquivo/' + mes);
  idsPrintsDoRac(mes).forEach(function (id) {
    firestore_('delete', caminhoDocs_() + '/racPrints/' + id);
    firestore_('delete', caminhoDocs_() + '/racPrintsDados/' + id);
  });
}
