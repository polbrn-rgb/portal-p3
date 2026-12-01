// Parte do motor do Portal P3 (Apps Script). Todos os arquivos .gs do projeto dividem o mesmo escopo:
// as funções daqui chamam as do Motor.gs, do Logica.gs e dos outros arquivos. Publicado pelo GitHub (veja LEIAME.md).

// ---------- Agenda do CFP -> página do CFP no portal ----------

var MEIA_HORA_MS = 30 * 60 * 1000;

/**
 * Lê a agenda do CFP e grava os eventos em agendaCfp/eventos (a página do CFP mostra só isso).
 * Evento criado, mudado ou apagado direto na agenda aparece no portal na próxima rodada (até 10 min).
 * Para não gastar gravações, só grava se a agenda mudou (ou a cada meia hora, para o "conferido às").
 */
function sincronizarAgendaCfp_(forcar) {
  var cal = agenda_('cfp');
  var tz = cal.getTimeZone() || 'America/Sao_Paulo';
  var iso = function (dt) { return Utilities.formatDate(dt, tz, 'yyyy-MM-dd'); };
  var hoje = new Date();
  var de = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - CONFIG_P3.AGENDA_CFP_DIAS_ANTES);
  var ate = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + CONFIG_P3.AGENDA_CFP_DIAS_DEPOIS + 1);

  var eventos = ordenarMissoes(cal.getEvents(de, ate).map(function (ev) {
    var inicio;
    var fim;
    if (ev.isAllDayEvent()) {
      inicio = iso(ev.getAllDayStartDate());
      var ultimo = ev.getAllDayEndDate(); // no Google o fim é o dia seguinte ao último
      ultimo.setDate(ultimo.getDate() - 1);
      fim = iso(ultimo);
    } else {
      inicio = iso(ev.getStartTime());
      fim = iso(new Date(ev.getEndTime().getTime() - 1)); // termina 00:00 = acabou no dia anterior
    }
    return missaoDaAgenda({ id: ev.getId(), titulo: ev.getTitle(), descricao: ev.getDescription(), inicio: inicio, fim: fim });
  }));

  var props = PropertiesService.getScriptProperties();
  var resumo = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, JSON.stringify(eventos), Utilities.Charset.UTF_8));
  var ultimaGravacao = Number(props.getProperty('AGENDA_CFP_GRAVADA_EM')) || 0;
  if (!forcar && resumo === props.getProperty('AGENDA_CFP_RESUMO') && Date.now() - ultimaGravacao < MEIA_HORA_MS) return eventos.length;

  gravarCampos_('agendaCfp/eventos', { eventos: eventos, conferidoEm: new Date().toISOString() });
  props.setProperty('AGENDA_CFP_RESUMO', resumo);
  props.setProperty('AGENDA_CFP_GRAVADA_EM', String(Date.now()));
  return eventos.length;
}

/** Rode pelo editor (o instalarAutomacao já roda): copia a agenda do CFP para o portal agora. */
function sincronizarAgendaCfp() {
  Logger.log('Agenda do CFP: ' + sincronizarAgendaCfp_(true) + ' evento(s) levados para o portal.');
}
