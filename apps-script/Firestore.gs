// Parte do motor do Portal P3 (Apps Script). Todos os arquivos .gs do projeto dividem o mesmo escopo:
// as funções daqui chamam as do Motor.gs, do Logica.gs e dos outros arquivos. Publicado pelo GitHub (veja LEIAME.md).

// ---------- Firestore (REST) com a conta de serviço ----------

function token_() {
  var cache = CacheService.getScriptCache();
  var guardado = cache.get('token_servico_v2');
  if (guardado) return guardado;

  var bruto = PropertiesService.getScriptProperties().getProperty('CHAVE_SERVICO');
  if (!bruto) throw new Error('Falta a propriedade CHAVE_SERVICO (veja LEIAME.md).');
  var chave = JSON.parse(bruto);
  var agora = Math.floor(Date.now() / 1000);
  var b64 = function (x) { return Utilities.base64EncodeWebSafe(x).replace(/=+$/, ''); };
  var cabecalho = b64(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  var corpo = b64(JSON.stringify({
    iss: chave.client_email,
    scope: 'https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/identitytoolkit https://www.googleapis.com/auth/cloud-platform',
    aud: 'https://oauth2.googleapis.com/token',
    iat: agora,
    exp: agora + 3600
  }));
  var assinatura = b64(Utilities.computeRsaSha256Signature(cabecalho + '.' + corpo, chave.private_key));
  var resp = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', {
    method: 'post',
    payload: { grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: cabecalho + '.' + corpo + '.' + assinatura }
  });
  var token = JSON.parse(resp.getContentText()).access_token;
  cache.put('token_servico_v2', token, 3000);
  return token;
}

function firestore_(metodo, caminho, corpo) {
  var resp = UrlFetchApp.fetch('https://firestore.googleapis.com/v1/' + caminho, {
    method: metodo,
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + token_() },
    payload: corpo ? JSON.stringify(corpo) : undefined,
    muteHttpExceptions: true
  });
  return { status: resp.getResponseCode(), json: JSON.parse(resp.getContentText() || '{}') };
}

function consultarPendentes_() {
  var r = firestore_('post', 'projects/' + CONFIG_P3.PROJETO + '/databases/(default)/documents:runQuery', {
    structuredQuery: {
      from: [{ collectionId: 'demandas' }],
      where: { fieldFilter: { field: { fieldPath: 'automacaoPendente' }, op: 'EQUAL', value: { booleanValue: true } } },
      limit: CONFIG_P3.POR_RODADA * 5
    }
  });
  if (r.status !== 200) throw new Error('Firestore ' + r.status + ': ' + JSON.stringify(r.json));
  return r.json
    .filter(function (x) { return x.document; })
    .map(function (x) { return { nome: x.document.name, atualizadoEm: x.document.updateTime, dados: camposParaJs(x.document.fields) }; });
}

/**
 * Grava o que foi feito. Se a demanda foi editada enquanto o motor trabalhava, guarda os IDs dos eventos
 * mas deixa "pendente" ligado, para a próxima rodada conferir de novo (nunca duplica evento).
 */
function gravarResultado_(doc, feito, continuarPendente) {
  var mascara = 'updateMask.fieldPaths=automacao&updateMask.fieldPaths=automacaoPendente';
  var r = firestore_('patch', doc.nome + '?' + mascara + '&currentDocument.updateTime=' + encodeURIComponent(doc.atualizadoEm), {
    fields: { automacao: jsParaValor(feito), automacaoPendente: { booleanValue: !!continuarPendente } }
  });
  if (r.status === 200) return;
  firestore_('patch', doc.nome + '?updateMask.fieldPaths=automacao', { fields: { automacao: jsParaValor(feito) } });
}


// ---------- Firestore: consultas e gravações simples ----------

function consultar_(colecao, campo, valor, limite) {
  var r = firestore_('post', caminhoDocs_() + ':runQuery', {
    structuredQuery: {
      from: [{ collectionId: colecao }],
      where: { fieldFilter: { field: { fieldPath: campo }, op: 'EQUAL', value: jsParaValor(valor) } },
      limit: limite || 20
    }
  });
  if (r.status !== 200) throw new Error('Firestore ' + r.status + ': ' + JSON.stringify(r.json));
  return r.json
    .filter(function (x) { return x.document; })
    .map(function (x) {
      return { nome: x.document.name, id: x.document.name.split('/').pop(), atualizadoEm: x.document.updateTime, dados: camposParaJs(x.document.fields) };
    });
}

function obterDoc_(caminho) {
  var r = firestore_('get', caminhoDocs_() + '/' + caminho);
  if (r.status === 404) return null;
  if (r.status !== 200) throw new Error('Firestore ' + r.status + ': ' + JSON.stringify(r.json));
  return camposParaJs(r.json.fields);
}

/** Grava só os campos de "obj" (os outros campos do documento ficam como estão). Cria se não existir. */
function gravarCampos_(caminho, obj) {
  var mascara = Object.keys(obj).map(function (k) { return 'updateMask.fieldPaths=' + encodeURIComponent(k); }).join('&');
  var r = firestore_('patch', caminhoDocs_() + '/' + caminho + '?' + mascara, { fields: jsParaValor(obj).mapValue.fields });
  if (r.status !== 200) throw new Error('Firestore ' + r.status + ': ' + JSON.stringify(r.json));
}

/**
 * Marca como gravado na planilha só se o documento não mudou desde que o motor leu (lido = item do consultar_).
 * Corrigido no meio da gravação: fica como está (gravado = false) e a próxima rodada leva o valor novo.
 */
function marcarGravado_(colecao, lido) {
  var campos = { gravado: true, gravadoEm: new Date().toISOString(), erro: '' };
  var mascara = Object.keys(campos).map(function (k) { return 'updateMask.fieldPaths=' + k; }).join('&');
  var r = firestore_('patch', caminhoDocs_() + '/' + colecao + '/' + lido.id + '?' + mascara + '&currentDocument.updateTime=' + encodeURIComponent(lido.atualizadoEm),
    { fields: jsParaValor(campos).mapValue.fields });
  var mudou = r.status === 404 || (r.json.error && r.json.error.status === 'FAILED_PRECONDITION');
  if (r.status !== 200 && !mudou) throw new Error('Firestore ' + r.status + ': ' + JSON.stringify(r.json));
}

/** Grava só alguns campos de um mapa (ex.: planilha.id), sem apagar os outros (planilha.status). */
function gravarSubcampos_(caminho, mapa, obj) {
  var mascara = Object.keys(obj).map(function (k) { return 'updateMask.fieldPaths=' + encodeURIComponent(mapa + '.' + k); }).join('&');
  var corpo = {};
  corpo[mapa] = obj;
  var r = firestore_('patch', caminhoDocs_() + '/' + caminho + '?' + mascara, { fields: jsParaValor(corpo).mapValue.fields });
  if (r.status !== 200) throw new Error('Firestore ' + r.status + ': ' + JSON.stringify(r.json));
}
