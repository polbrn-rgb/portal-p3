// Parte do motor do Portal P3 (Apps Script). Todos os arquivos .gs do projeto dividem o mesmo escopo:
// as funções daqui chamam as do Motor.gs, do Logica.gs e dos outros arquivos. Publicado pelo GitHub (veja LEIAME.md).

// ---------- Banco de dados: cópia de segurança no Drive ----------

var TIPO_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

function pastaBanco_() {
  var props = PropertiesService.getScriptProperties();
  var id = CONFIG_P3.PASTA_BANCO || props.getProperty('PASTA_BANCO');
  if (id) return DriveApp.getFolderById(id);
  var pasta = DriveApp.createFolder('Portal P3 - Banco de dados');
  props.setProperty('PASTA_BANCO', pasta.getId());
  return pasta;
}

/**
 * Cópias pedidas pelo portal (backupBanco/{id}, o .xlsx em partes): cria a planilha na pasta do banco (trocando a de
 * mesmo nome), grava o link e apaga as partes. O cabeçalho fica, com o link (lista de cópias no portal).
 */
function processarBackupBanco_() {
  consultar_('backupBanco', 'status', 'pedido', 3).forEach(function (b) {
    var cab = b.dados;
    try {
      var b64 = '';
      for (var i = 0; i < cab.partes; i++) {
        var parte = obterDoc_('backupBanco/' + b.id + '/partes/' + i);
        if (!parte) throw new Error('A cópia chegou incompleta. Peça de novo.');
        b64 += parte.dados;
      }
      var pasta = pastaBanco_();
      var antigos = pasta.getFilesByName(cab.nome);
      while (antigos.hasNext()) antigos.next().setTrashed(true);
      var arq = pasta.createFile(Utilities.newBlob(Utilities.base64Decode(b64), TIPO_XLSX, cab.nome));
      for (var k = 0; k < cab.partes; k++) firestore_('delete', caminhoDocs_() + '/backupBanco/' + b.id + '/partes/' + k);
      gravarCampos_('backupBanco/' + b.id, { status: 'pronto', url: arq.getUrl(), prontoEm: new Date().toISOString(), erro: '' });
    } catch (err) {
      gravarCampos_('backupBanco/' + b.id, { status: 'erro', erro: err.message });
    }
  });
}
