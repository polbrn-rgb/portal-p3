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

/**
 * Mudanças pedidas pela P/3 na Agenda do portal (edicoesAgendaCfp): muda título/datas ou apaga o evento na agenda do
 * CFP, apaga o pedido e relê a agenda. Erro fica no pedido (o portal mostra). Devolve quantos foram feitos.
 */
function processarEdicoesCfp_() {
  var pedidos = consultar_('edicoesAgendaCfp', 'status', 'pedido', 20);
  if (!pedidos.length) return 0;
  var cal = agenda_('cfp');
  pedidos.forEach(function (p) {
    var caminho = 'edicoesAgendaCfp/' + p.id;
    try {
      var d = p.dados;
      var ev = cal.getEventById(d.eventoId);
      if (!ev) throw new Error('evento não encontrado na agenda do CFP (pode ter sido apagado lá)');
      if (d.excluir) {
        ev.deleteEvent();
      } else {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(d.inicio || '') || !/^\d{4}-\d{2}-\d{2}$/.test(d.fim || '') || d.fim < d.inicio) throw new Error('datas inválidas');
        if (d.titulo && d.titulo !== ev.getTitle()) ev.setTitle(d.titulo);
        if (ev.isAllDayEvent()) {
          ev.setAllDayDates(dataLocal(d.inicio), diaSeguinte(d.fim));
        } else {
          // Evento com hora: mantém os horários e muda só os dias.
          var ini = ev.getStartTime();
          var fim = ev.getEndTime();
          var novoIni = dataLocal(d.inicio);
          novoIni.setHours(ini.getHours(), ini.getMinutes(), 0, 0);
          var novoFim = dataLocal(d.fim);
          novoFim.setHours(fim.getHours(), fim.getMinutes(), 0, 0);
          if (novoFim <= novoIni) novoFim = new Date(novoIni.getTime() + (fim.getTime() - ini.getTime()));
          ev.setTime(novoIni, novoFim);
        }
      }
      var r = firestore_('delete', caminhoDocs_() + '/' + caminho);
      if (r.status !== 200) throw new Error('Firestore ' + r.status);
    } catch (e) {
      gravarCampos_(caminho, { status: 'erro', erro: e.message });
    }
  });
  sincronizarAgendaCfp_(true);
  return pedidos.length;
}

/** Rode pelo editor (o instalarAutomacao já roda): copia a agenda do CFP para o portal agora. */
function sincronizarAgendaCfp() {
  Logger.log('Agenda do CFP: ' + sincronizarAgendaCfp_(true) + ' evento(s) levados para o portal.');
}
