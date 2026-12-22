// Parte do motor do Portal P3 (Apps Script). Todos os arquivos .gs do projeto dividem o mesmo escopo:
// as funções daqui chamam as do Motor.gs, do Logica.gs e dos outros arquivos. Publicado pelo GitHub (veja LEIAME.md).

// ---------- Atalho de e-mail do portal (fila emails/{id}) -> envio pelo Gmail da P/3 ----------
// O portal já grava o HTML pronto (com o nº do Numerador) e as assinaturas desenhadas. Aqui elas entram como imagens no corpo
// (cid:assinaturaChefe e cid:assinaturaTransmissor) e os anexos. Marca "enviando" antes de mandar:
// se o Apps Script cair no meio, o e-mail não sai duas vezes.

/**
 * Depois que o e-mail saiu: anota nas propriedades do script e grava no banco. Banco fora do ar não vira "erro" (quem
 * reenviasse duplicaria): fica "enviando" e a próxima rodada acerta pela anotação. true = gravou.
 */
function marcarEnviado_(colecao, id, campos) {
  try {
    var props = PropertiesService.getScriptProperties();
    var chave = 'ENVIADO_' + colecao + '_' + id;
    props.setProperty(chave, JSON.stringify(campos));
    gravarCampos_(colecao + '/' + id, campos);
    props.deleteProperty(chave);
    return true;
  } catch (e) {
    console.error('Enviado, mas sem gravar no banco (' + colecao + '/' + id + '): ' + e.message);
    return false;
  }
}

/**
 * Pedidos parados em "enviando": só uma rodada roda por vez, então quem está assim no começo dela é de uma que caiu.
 * Com a anotação do marcarEnviado_ o e-mail saiu: vira "enviado". Sem ela não dá para saber: vira "erro", e a pessoa
 * confere antes de enviar de novo. aoConcluir(pedido): o que faltou fazer depois do envio.
 */
function acertarEnviosParados_(colecao, aoConcluir) {
  consultar_(colecao, 'status', 'enviando', 10).forEach(function (e) {
    var props = PropertiesService.getScriptProperties();
    var chave = 'ENVIADO_' + colecao + '_' + e.id;
    var enviado = props.getProperty(chave);
    gravarCampos_(colecao + '/' + e.id, enviado ? JSON.parse(enviado) : {
      status: 'erro', erro: 'o envio parou no meio e o e-mail pode ter saído. Confira nos Enviados do Gmail da P/3 antes de enviar de novo'
    });
    props.deleteProperty(chave);
    if (enviado && aoConcluir) aoConcluir(e);
  });
}

function processarEmails_() {
  acertarEnviosParados_('emails', concluirEmail_);
  consultar_('emails', 'status', 'pedido', 10).forEach(function (e) {
    gravarCampos_('emails/' + e.id, { status: 'enviando' });
    var threadId = '';
    try {
      threadId = enviarEmailPortal_(e.dados);
    } catch (err) {
      gravarCampos_('emails/' + e.id, { status: 'erro', erro: err.message });
      return;
    }
    // gmailThreadId: quando alguém responder, a importação (Pendentes.gs) liga a resposta a esta demanda.
    var ok = { status: 'enviado', enviadoEm: new Date().toISOString(), erro: '' };
    if (threadId) ok.gmailThreadId = threadId;
    if (marcarEnviado_('emails', e.id, ok)) concluirEmail_(e);
  });
}

/**
 * Mensagem enviada: a MSG ELETRÔNICA do atalho (EAP) fica finalizada no Numerador e o PDF enviado sai do banco.
 * E-mail feito pelo Numerador não conclui a demanda: ela segue o fluxo normal.
 */
function concluirEmail_(e) {
  if (e.dados.atalho !== 'numerador') {
    try {
      gravarCampos_('demandas/' + e.dados.demandaNumero, { status: 'concluido' });
    } catch (err2) {
      console.error('E-mail ' + e.id + ' (finalizar demanda): ' + err2.message);
    }
  }
  (e.dados.anexos || []).filter(anexoDoBanco_).forEach(function (a) {
    try {
      apagarArquivo_(a.id);
    } catch (err3) {
      console.error('E-mail ' + e.id + ' (apagar PDF): ' + err3.message);
    }
  });
}

/** Envia e devolve a conversa no Gmail ('' se não achou). */
function enviarEmailPortal_(d) {
  var imagens = d.imagens || {};
  if (!imagens.chefe || !imagens.transmissor) throw new Error('O e-mail veio sem as assinaturas. Monte de novo pelo portal.');
  var anexos = (d.anexos || []).map(anexoEmail_).concat(anexosDoOriginal_(d));
  var msg = GmailApp.createDraft((d.para || []).join(','), assuntoCurto_(d.assunto), htmlParaTexto_(d.html), {
    htmlBody: d.html,
    cc: (d.cc || []).join(','),
    name: CONFIG_P3.NOME_PORTAL,
    inlineImages: {
      assinaturaChefe: imagemDeDataUrl_(imagens.chefe, 'assinatura-chefe'),
      assinaturaTransmissor: imagemDeDataUrl_(imagens.transmissor, 'assinatura-transmissor')
    },
    attachments: anexos
  }).send();
  // O e-mail já saiu: falhar ao ler a conversa não pode virar "erro" (o reenvio duplicaria).
  try {
    return msg.getThread().getId();
  } catch (e) {
    return '';
  }
}

/** Anexo guardado no banco só até o e-mail sair ('pdf' = pedidos antigos; 'arquivo' = PDF, Word, Excel, imagem…). */
/** O Gmail recusa assunto muito longo: pedidos já gravados (e reenviados) também saem cortados. */
function assuntoCurto_(assunto) {
  var t = String(assunto || '');
  return t.length <= 200 ? t : t.slice(0, 199).replace(/\s+$/, '') + '…';
}

function anexoDoBanco_(a) {
  return a.tipo === 'pdf' || a.tipo === 'arquivo';
}

/** Encaminhar pelo Numerador: os anexos do e-mail que chegou vão junto. */
function anexosDoOriginal_(d) {
  if (d.modo !== 'encaminhar' || !d.gmailId) return [];
  var msg = null;
  try {
    msg = GmailApp.getMessageById(d.gmailId);
  } catch (e) {
    msg = null;
  }
  if (!msg) throw new Error('O e-mail original não está mais no Gmail da P/3: envie como novo e-mail.');
  return msg.getAttachments({ includeInlineImages: false }).map(function (a) { return a.copyBlob(); });
}

function anexoEmail_(a) {
  if (a.tipo === 'planilha') {
    var resp = UrlFetchApp.fetch('https://docs.google.com/spreadsheets/d/' + a.id + '/export?format=xlsx', {
      headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
      muteHttpExceptions: true
    });
    if (resp.getResponseCode() !== 200) throw new Error('Não foi possível exportar a planilha (' + resp.getResponseCode() + ').');
    return resp.getBlob().setName(String(a.nome).replace(/[\\/:*?"<>|·]+/g, '-') + '.xlsx');
  }
  var cab = obterDoc_('arquivos/' + a.id);
  if (!cab) throw new Error('O anexo ' + a.nome + ' não está mais no portal: monte o e-mail de novo.');
  var b64 = '';
  for (var i = 0; i < cab.partes; i++) {
    var parte = obterDoc_('arquivos/' + a.id + '/partes/' + i);
    if (!parte) throw new Error('O anexo ' + a.nome + ' está incompleto.');
    b64 += parte.dados;
  }
  return Utilities.newBlob(Utilities.base64Decode(b64), cab.tipo || 'application/pdf', a.nome);
}

function apagarArquivo_(id) {
  var cab = obterDoc_('arquivos/' + id);
  firestore_('delete', caminhoDocs_() + '/arquivos/' + id);
  for (var i = 0; cab && i < cab.partes; i++) firestore_('delete', caminhoDocs_() + '/arquivos/' + id + '/partes/' + i);
}

/**
 * De hora em hora: e-mail que deu erro e ficou parado mais de 7 dias perde os anexos do banco (não ocupam espaço à toa).
 * Quem clicar em Reenviar depois disso recebe o aviso para montar o e-mail de novo.
 */
function apagarAnexosParados_(forcar) {
  var props = PropertiesService.getScriptProperties();
  var agora = Date.now();
  if (!forcar && agora - (Number(props.getProperty('ANEXOS_PARADOS_EM')) || 0) < 60 * 60 * 1000) return 0;
  var total = 0;
  consultar_('emails', 'status', 'erro', 100).forEach(function (e) {
    var ids = anexosParados(e.dados, agora);
    if (!ids.length) return;
    ids.forEach(apagarArquivo_);
    gravarCampos_('emails/' + e.id, { anexosApagados: true });
    total += ids.length;
  });
  props.setProperty('ANEXOS_PARADOS_EM', String(agora));
  return total;
}

function imagemDeDataUrl_(dataUrl, nome) {
  var m = /^data:([^;]+);base64,(.*)$/.exec(String(dataUrl || ''));
  if (!m) throw new Error('A imagem da assinatura (' + nome + ') está inválida.');
  return Utilities.newBlob(Utilities.base64Decode(m[2]), m[1], nome);
}

/** Versão em texto (para quem lê e-mail sem HTML). */
function htmlParaTexto_(html) {
  return String(html || '')
    .replace(/<img[^>]*>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
