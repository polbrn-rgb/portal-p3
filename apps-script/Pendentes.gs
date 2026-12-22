// Parte do motor do Portal P3 (Apps Script). Todos os arquivos .gs do projeto dividem o mesmo escopo:
// as funções daqui chamam as do Motor.gs, do Logica.gs e dos outros arquivos. Publicado pelo GitHub (veja LEIAME.md).

// ---------- E-mails recebidos no Gmail do portal -> aba Demandas Pendentes ----------

var FOLGA_EMAILS_MS = 10 * 60 * 1000;
var MAX_CONVERSAS_EMAILS = 200; // por rodada (de 50 em 50)
// O Gmail busca pela hora em que o e-mail CHEGOU, mas msg.getDate() é a hora em que foi ENVIADO. Encaminhado pelo
// Outlook pode chegar com atraso; se o atraso passar da folga, o e-mail nunca mais entrava. Aceita até 2 dias de atraso
// (o id fixo "email_" + id da mensagem impede duplicar).
var ATRASO_MAX_EMAILS_MS = 48 * 3600 * 1000;

/**
 * Traz os e-mails que chegaram no Gmail do portal desde a última busca: de qualquer remetente, menos os que o
 * próprio portal mandou, os avisos do sistema e os bloqueados pelo Administrador (entradaDoEmail, no Logica.gs).
 * Os encaminhados pela funcional que são cópia do próprio portal também não entram.
 * Cada e-mail vira um documento com id fixo ("email_" + id da mensagem): nunca entra duas vezes.
 * Se algum falhar, a marca de tempo não avança e a próxima rodada tenta de novo.
 */
function importarEmails_() {
  var props = PropertiesService.getScriptProperties();
  var agora = Date.now();
  // Primeira vez: busca as últimas 24 horas.
  var desde = (Number(props.getProperty('EMAILS_DESDE')) || agora - 24 * 3600 * 1000) - FOLGA_EMAILS_MS;
  var busca = 'after:' + Math.floor(desde / 1000) + ' -in:trash -in:spam';
  var etiqueta = GmailApp.getUserLabelByName(CONFIG_P3.ETIQUETA_GMAIL) || GmailApp.createLabel(CONFIG_P3.ETIQUETA_GMAIL);
  var bloqueados = null; // lido do banco só quando aparece e-mail
  var erros = [];
  var novos = 0;
  for (var inicio = 0; inicio < MAX_CONVERSAS_EMAILS; inicio += 50) {
    var conversas = GmailApp.search(busca, inicio, 50);
    conversas.forEach(function (conversa) {
      var trouxe = false;
      conversa.getMessages().forEach(function (msg) {
        if (msg.getDate().getTime() < desde - ATRASO_MAX_EMAILS_MS) return;
        if (bloqueados === null) bloqueados = lerBloqueados_();
        var corpo = msg.getPlainBody();
        var entrada = entradaDoEmail(msg.getFrom(), corpo, CONFIG_P3, bloqueados);
        if (entrada === 'ignorar' || (entrada === 'encaminhado' && ehCopiaDoPortal_(msg))) return;
        trouxe = true;
        try {
          if (importarEmail_(msg, conversa, corpo, entrada === 'direto' ? msg.getFrom() : '')) novos++;
        } catch (e) {
          erros.push(msg.getSubject() + ': ' + e.message);
        }
      });
      if (trouxe) conversa.addLabel(etiqueta);
    });
    if (conversas.length < 50) break;
  }
  if (erros.length) throw new Error(erros.join(' | '));
  props.setProperty('EMAILS_DESDE', String(agora));
  return novos;
}

/** Remetentes bloqueados na aba Administrador > E-mails bloqueados (config/emailsBloqueados). */
function lerBloqueados_() {
  var d = obterDoc_('config/emailsBloqueados');
  return d && Array.isArray(d.itens) ? d.itens : [];
}

// ---------- Remetente desbloqueado: traz o que chegou enquanto estava bloqueado ----------

var DIAS_DESBLOQUEADO = 30;
var LOTE_DESBLOQUEADOS = 20; // remetentes por busca (a busca do Gmail tem limite de tamanho)
var TEMPO_DESBLOQUEADOS_MS = 90 * 1000; // por rodada; o que faltar continua na próxima
var TENTATIVAS_DESBLOQUEADOS = 5;

/**
 * Ao desbloquear, o portal anota o remetente em config/emailsBloqueados.liberados. Enquanto estava bloqueado, a busca
 * normal passou direto pelos e-mails dele e não volta atrás: aqui o motor relê os últimos 30 dias só desse remetente
 * (inclusive os encaminhados pela funcional). O que já está no portal não entra de novo (id fixo).
 * Terminou: tira da lista de liberados. Não deu tempo: guarda onde parou e continua na próxima rodada.
 */
function importarDesbloqueados_() {
  var caminho = caminhoDocs_() + '/config/emailsBloqueados';
  var lido = firestore_('get', caminho);
  if (lido.status === 404) return 0;
  if (lido.status !== 200) throw new Error('Firestore ' + lido.status + ': ' + JSON.stringify(lido.json));
  var d = camposParaJs(lido.json.fields);
  var liberados = Array.isArray(d.liberados) ? d.liberados : [];
  if (!liberados.length) return 0;
  var bloqueados = Array.isArray(d.itens) ? d.itens : [];
  var lote = liberados.slice(0, LOTE_DESBLOQUEADOS);

  var props = PropertiesService.getScriptProperties();
  var parada = JSON.parse(props.getProperty('DESBLOQUEADOS_PARADA') || '{}');
  if (parada.versao !== lido.json.updateTime) parada = { versao: lido.json.updateTime, posicao: 0, tentativas: 0 };

  var comeco = Date.now();
  var desde = comeco - DIAS_DESBLOQUEADO * 24 * 3600 * 1000;
  var busca = buscaDosDesbloqueados(lote, CONFIG_P3.EMAIL_FUNCIONAL, desde);
  var etiqueta = GmailApp.getUserLabelByName(CONFIG_P3.ETIQUETA_GMAIL) || GmailApp.createLabel(CONFIG_P3.ETIQUETA_GMAIL);
  var posicao = parada.posicao;
  var primeiroErro = -1;
  var erros = [];
  var novos = 0;
  var acabou = false;
  var semTempo = false;
  while (!acabou && !semTempo) {
    var conversas = GmailApp.search(busca, posicao, 50);
    for (var i = 0; i < conversas.length && !semTempo; i++) {
      var trouxe = false;
      conversas[i].getMessages().forEach(function (msg) {
        if (msg.getDate().getTime() < desde) return;
        try {
          var corpo = msg.getPlainBody();
          if (!emailBloqueado(remetentesDoEmail(msg.getFrom(), corpo, CONFIG_P3.EMAIL_FUNCIONAL), lote)) return;
          var entrada = entradaDoEmail(msg.getFrom(), corpo, CONFIG_P3, bloqueados);
          if (entrada === 'ignorar' || (entrada === 'encaminhado' && ehCopiaDoPortal_(msg))) return;
          if (importarEmail_(msg, conversas[i], corpo, entrada === 'direto' ? msg.getFrom() : '')) novos++;
          trouxe = true;
        } catch (e) {
          erros.push(msg.getSubject() + ': ' + e.message);
          if (primeiroErro < 0) primeiroErro = posicao;
        }
      });
      if (trouxe) conversas[i].addLabel(etiqueta);
      posicao++;
      semTempo = Date.now() - comeco > TEMPO_DESBLOQUEADOS_MS;
    }
    acabou = !semTempo && conversas.length < 50;
  }

  // Com erro, volta para a conversa que falhou; um e-mail que falha sempre não prende o motor para sempre.
  if (erros.length && parada.tentativas + 1 < TENTATIVAS_DESBLOQUEADOS) {
    props.setProperty('DESBLOQUEADOS_PARADA', JSON.stringify({ versao: parada.versao, posicao: primeiroErro, tentativas: parada.tentativas + 1 }));
    throw new Error(erros.join(' | '));
  }
  if (acabou) {
    // Só grava se a lista não mudou enquanto lia (alguém desbloqueou outro): nesse caso a próxima rodada confere de novo.
    var r = firestore_('patch', caminho + '?updateMask.fieldPaths=liberados&currentDocument.updateTime=' + encodeURIComponent(lido.json.updateTime),
      { fields: jsParaValor({ liberados: liberados.slice(lote.length) }).mapValue.fields });
    var mudou = r.json.error && r.json.error.status === 'FAILED_PRECONDITION';
    if (r.status !== 200 && !mudou) throw new Error('Firestore ' + r.status + ': ' + JSON.stringify(r.json));
    props.deleteProperty('DESBLOQUEADOS_PARADA');
  } else {
    props.setProperty('DESBLOQUEADOS_PARADA', JSON.stringify({ versao: parada.versao, posicao: posicao, tentativas: 0 }));
  }
  if (erros.length) throw new Error('Desistiu depois de ' + TENTATIVAS_DESBLOQUEADOS + ' tentativas: ' + erros.join(' | '));
  return novos;
}

/** Cópia de e-mail que o próprio Gmail da P/3 mandou para a funcional (não volta para as pendentes). */
function ehCopiaDoPortal_(msg) {
  var r = copiaDoPortal(msg.getPlainBody(), CONFIG_P3.EMAIL_PORTAL, CONFIG_P3.NOME_PORTAL);
  if (r !== 'talvez') return r === 'sim';
  var assunto = limparAssunto(msg.getSubject()).replace(/["\\]/g, ' ');
  if (assunto === '(sem assunto)') return false;
  var enviados = GmailApp.search('in:sent newer_than:14d subject:"' + assunto + '"', 0, 10);
  return enviados.some(function (conversa) {
    return conversa.getMessages().some(function (m) {
      return enderecoEmail(m.getFrom()) === CONFIG_P3.EMAIL_PORTAL &&
        mesmoEnvio(msg.getSubject(), { assunto: m.getSubject(), para: m.getTo(), cc: m.getCc() }, CONFIG_P3.EMAIL_FUNCIONAL);
    });
  });
}

function caminhoDocs_() {
  return 'projects/' + CONFIG_P3.PROJETO + '/databases/(default)/documents';
}

/** true = entrou agora; false = já estava no portal. */
function importarEmail_(msg, conversa, corpo, remetente) {
  var id = 'email_' + msg.getId();
  var existe = firestore_('get', caminhoDocs_() + '/caixaEntrada/' + id + '?mask.fieldPaths=status');
  if (existe.status === 200) return false;
  var item = pendenteDoEmail({
    assunto: msg.getSubject(),
    corpo: corpo,
    remetente: remetente,
    dataEntrada: Utilities.formatDate(msg.getDate(), 'America/Sao_Paulo', 'yyyy-MM-dd'),
    recebidoEm: msg.getDate().toISOString(),
    link: conversa.getPermalink()
  }, salvarAnexos_(msg, pareceEscolta(msg.getSubject(), corpo)));
  var resposta = respostaDeEmailEnviado_(conversa);
  if (resposta) item.respostaA = resposta;
  var r = firestore_('post', caminhoDocs_() + '/caixaEntrada?documentId=' + id, { fields: jsParaValor(item).mapValue.fields });
  if (r.status !== 200 && r.status !== 409) throw new Error('Firestore ' + r.status + ': ' + JSON.stringify(r.json));
  if (item.anexos.length) PropertiesService.getScriptProperties().deleteProperty('ANEXOS_' + msg.getId());
  return r.status === 200;
}

/**
 * Resposta a um e-mail que o portal enviou? A conversa do Gmail é a mesma gravada em emails/{id}.gmailThreadId.
 * Devolve { demanda, mensagem } ou null. Falha na consulta não impede a importação (a resposta entra sem o vínculo).
 */
function respostaDeEmailEnviado_(conversa) {
  try {
    var achados = consultar_('emails', 'gmailThreadId', conversa.getId(), 1);
    if (!achados.length || !achados[0].dados.demandaNumero) return null;
    var d = achados[0].dados;
    var r = { demanda: d.demandaNumero };
    if (d.numeroMensagem) r.mensagem = d.numeroMensagem;
    return r;
  } catch (e) {
    console.error('Vínculo da resposta: ' + e.message);
    return null;
  }
}

function pastaAnexos_() {
  var props = PropertiesService.getScriptProperties();
  var id = CONFIG_P3.PASTA_ANEXOS || props.getProperty('PASTA_ANEXOS');
  if (id) return DriveApp.getFolderById(id);
  var pasta = DriveApp.createFolder('Portal P3 - Anexos');
  props.setProperty('PASTA_ANEXOS', pasta.getId());
  return pasta;
}

/**
 * Anexos vão para o Drive da P/3; o portal guarda só o nome e o link. Os já salvos ficam anotados nas propriedades do
 * script até o e-mail entrar: se a importação falhar, a próxima rodada reaproveita em vez de salvar outra cópia.
 */
function salvarAnexos_(msg, guardarPdfs) {
  var lista = msg.getAttachments({ includeInlineImages: false });
  if (!lista.length) return [];
  var pasta = pastaAnexos_();
  var props = PropertiesService.getScriptProperties();
  var salvos = JSON.parse(props.getProperty('ANEXOS_' + msg.getId()) || '[]');
  return lista.map(function (a, i) {
    if (salvos[i]) return salvos[i];
    var arquivo = pasta.createFile(a.copyBlob()).setName(a.getName());
    var anexo = { nome: a.getName(), url: arquivo.getUrl() };
    // Escolta: cópia do PDF no banco (como os PDFs de SEI), para o portal ler o ofício e escolher qual vira demanda.
    if (guardarPdfs && /\.pdf$/i.test(a.getName())) {
      try {
        var id = guardarPdfNoBanco_(a.copyBlob(), a.getName());
        if (id) anexo.arquivoId = id;
      } catch (e) {
        console.error('PDF ' + a.getName() + ' (cópia no banco): ' + e.message);
      }
    }
    salvos.push(anexo);
    try {
      props.setProperty('ANEXOS_' + msg.getId(), JSON.stringify(salvos));
    } catch (e) {
      console.error('Anexos já salvos (anotação): ' + e.message); // lista grande demais: não impede a importação
    }
    return anexo;
  });
}

/** Grava o PDF em arquivos/{id} + partes (mesmo formato do portal; até 10 MB). Devolve o id ('' = grande demais). */
function guardarPdfNoBanco_(blob, nome) {
  var bytes = blob.getBytes();
  if (!bytes.length || bytes.length > 10 * 1024 * 1024) return '';
  var b64 = Utilities.base64Encode(bytes);
  var partes = [];
  for (var i = 0; i < b64.length; i += 700000) partes.push(b64.slice(i, i + 700000));
  var id = Utilities.getUuid().replace(/-/g, '');
  partes.forEach(function (p, n) {
    var r = firestore_('post', caminhoDocs_() + '/arquivos/' + id + '/partes?documentId=' + n, { fields: jsParaValor({ dados: p }).mapValue.fields });
    if (r.status !== 200) throw new Error('Firestore ' + r.status + ': ' + JSON.stringify(r.json));
  });
  var campos = jsParaValor({ nome: nome, tipo: 'application/pdf', tamanho: bytes.length, partes: partes.length }).mapValue.fields;
  campos.criadoEm = { timestampValue: new Date().toISOString() };
  var c = firestore_('post', caminhoDocs_() + '/arquivos?documentId=' + id, { fields: campos });
  if (c.status !== 200) throw new Error('Firestore ' + c.status + ': ' + JSON.stringify(c.json));
  return id;
}

/** Rode pelo editor para reler os e-mails dos últimos 2 dias (traz os que ficaram para trás; não duplica). */
function buscarEmailsDeNovo() {
  PropertiesService.getScriptProperties().setProperty('EMAILS_DESDE', String(Date.now() - ATRASO_MAX_EMAILS_MS));
  Logger.log(importarEmails_() + ' e-mail(s) recuperado(s) na aba Demandas Pendentes.');
}

/** Rode pelo editor para buscar os e-mails agora e ver quantos entraram. */
function testarEmails() {
  Logger.log(importarEmails_() + ' e-mail(s) novo(s) na aba Demandas Pendentes.');
}
