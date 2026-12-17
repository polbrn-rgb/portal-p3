/**
 * MOTOR DO PORTAL P3 (Apps Script na conta 8bpmmp3@gmail.com)
 *
 * Roda na hora em que o portal salva (app da web) e, de reserva, a cada 10 minutos.
 * Procura demandas marcadas com "automacaoPendente" no Firestore e:
 *  - Prazo CPA / Prazo Cia -> evento de dia inteiro na agenda principal (como o painel do numerador);
 *  - Adicionar e gerar pasta CFP -> pasta (com P3 e CFP), evento na agenda do CFP com o link da pasta
 *    e linha na aba Operações.
 * Se o prazo ou as datas mudarem, move o evento em vez de criar outro.
 * Também traz para a aba "Demandas Pendentes" os e-mails encaminhados pela caixa funcional
 * e copia a agenda do CFP para a página do CFP no portal.
 * Instalação: veja LEIAME.md nesta pasta.
 */

/** Tem que ser igual ao VERSAO_LOGICA do Logica.gs (o diagnóstico confere: cole sempre os dois juntos). */
var VERSAO_MOTOR = '2026-12-16';
var CONFIG_P3 = {
  PROJETO: 'portal-p3',
  AGENDA_CFP: '3be42784b6e4ea29cd4d52fab39246f1bc670a94b01486464a4e904a85945506@group.calendar.google.com',
  PASTA_CFP: '1rqCpo4l64qmFG1FhPUWF1ivCL6DYffjo',
  PLANILHA_OPERACOES: '1cY1jbA7AGNLN66tTqH0CyuwHe9X-Xz_DVdcv0xWjado', // Numerador 2026 (aba "Operações")
  ABA_OPERACOES: 'Operações',
  POR_RODADA: 10,
  // Demandas Pendentes: entra todo e-mail recebido no Gmail do portal, menos os bloqueados (aba Administrador >
  // E-mails bloqueados) e os REMETENTES_IGNORADOS. Os encaminhados por esta caixa funcional usam o "De:" do texto.
  EMAIL_FUNCIONAL: '8bpmmp3@policiamilitar.sp.gov.br',
  // Avisos automáticos que chegam no Gmail do portal e nunca são demanda ("@dominio" = o domínio todo):
  // link de "Esqueci a senha" do portal, alertas da conta Google, falhas do motor e e-mail que voltou.
  REMETENTES_IGNORADOS: ['@portal-p3.firebaseapp.com', 'no-reply@accounts.google.com',
    'apps-scripts-notifications@google.com', 'mailer-daemon@googlemail.com'],
  // Cópias que o portal manda para a funcional e que voltam encaminhadas: não entram nas Demandas Pendentes
  EMAIL_PORTAL: '8bpmmp3@gmail.com',
  NOME_PORTAL: 'P/3 - 8º BPM/M', // nome com que o portal envia os e-mails
  ETIQUETA_GMAIL: 'Portal P3', // marca no Gmail os e-mails já trazidos
  PASTA_ANEXOS: '', // vazio = cria a pasta "Portal P3 - Anexos" no Drive na primeira vez
  // Checklist Operações
  PLANILHA_RESULTADO_MODELO: '1mI3hKilIloD0i3KYdvSXRLoNXgWpwoKBXdWUG-AIse0',
  PLANILHA_EFETIVO: '1IlTIPxp0rR4rzjFygxtldvQja4GgCsap2kLIK28z8Ck',
  ABA_EFETIVO: 'BD Efetivo', // lida primeiro; as outras abas com RE e NOME DE GUERRA completam
  HORA_EFETIVO: 5, // atualização diária do banco de efetivo
  // Página do CFP: eventos da agenda do CFP de X dias atrás até Y dias à frente
  AGENDA_CFP_DIAS_ANTES: 60,
  AGENDA_CFP_DIAS_DEPOIS: 365,
  // Aperfeiçoamento: EAP (cada EAP nova vira uma cópia zerada do modelo, nesta pasta)
  PLANILHA_EAP_MODELO: '12qEDEI1sdN_7FMZCLCs4gUWxfkokXdPGtT_rP4oxbdI',
  PASTA_EAP: '13eaHfoeX8BvK8wZQ_0Gt1aN207x_FRTk',
  // Operações → Controle de Operações: Relatório de Indicadores (mesmos IDs do script "Relatório P/3" do numerador)
  RELATORIO_MODELO: '1jt9sR10f2JsPQ57wmj0TrE3WeXyjsS89', // Modelo_Relatorio_Indicadores.docx
  RELATORIO_PASTA: '1cMxp1KcboYj_1VSib3DJPgFiTE_jnU0j', // onde os relatórios são salvos
  PLANILHA_INDICADORES: '1kLHkeia6NozgBm8nCvDal4xLC6M2CtWdkXmeNVsOZXM',
  ABA_INDICADORES: 'BTL',
  FAIXA_CRIMES: 'C36:E44', // 9 linhas: Homicídio ... Roubo a Banco
  FAIXA_PRODUTIVIDADE: 'C50:E57', // 8 linhas: Flagrante de tráfico ... Veículos vistoriados
  PREFIXO_RELATORIO: '8BPMM-',
  // Operações → Documentos Mensais: cópia de cada mês (uma subpasta por mês)
  // Operações → Gerador CPP: uma pasta por operação (nome e data) com os PDFs dos CPPs
  PASTA_CPP: '1lB1fkpk61iA1DZP7PtYknvCkme7lVKVe',
  PASTA_DOCS_MENSAIS_ARQUIVO: '1mkm8R8dTpYF1jp1C2kStpONI1eN95EpN',
  // Aperfeiçoamento → ICC: modelo das planilhas (cada ICC nova é uma cópia zerada, na mesma pasta)
  PLANILHA_ICC_MODELO: '1G5kd6AldoiYL8kV-mckAUf67aIBGy9LdhKzLiLNPJxw',
  // Operações → RAC: pasta onde o RAC GERAL de cada mês é arquivado ao fechar o mês
  PASTA_RAC_ARQUIVO: '1GPMB1HBLUW2K1AALy5en0L3SpkbmjfoG',
  // Operações → Banco de dados: cópias de segurança (vazio = cria "Portal P3 - Banco de dados" no Drive na primeira vez)
  PASTA_BANCO: '',
  // Sala de Operações → QAP do dia: modelo "QAP MODELO CPC CORRETA" (cada mês vira uma cópia, nesta pasta;
  // vazio = cria "Portal P3 - QAP" no Drive na primeira vez)
  PLANILHA_QAP_MODELO: '1SPS5X6-ORbqjhj_cexFbD4qWQ8JynzQxBdz6Ik8Sv4w',
  PASTA_QAP: '',
  // Numerador → Escoltas: planilha "Escolta de Preso 2026" (troque o ID quando abrirem a de outro ano)
  PLANILHA_ESCOLTA: '1lkY8Y54BaWUivVsG_Brr8_1IrlxvURszsOExvEyDGXw',
  ABA_ESCOLTA: 'ESCOLTA DE PRESO'
};

/**
 * Arquivos do projeto além do Motor.gs e do Logica.gs, com uma função de cada um: o diagnóstico confere que todos
 * estão no projeto (o teste confere que a lista bate com a pasta apps-script do GitHub).
 */
var ARQUIVOS_DO_MOTOR = {
  Firestore: 'firestore_',
  Pendentes: 'importarEmails_',
  ChecklistOperacoes: 'processarPlanilhas_',
  AgendaCfp: 'sincronizarAgendaCfp_',
  Efetivo: 'sincronizarEfetivo',
  Eap: 'processarEap_',
  ControleOperacoes: 'processarRelatorios_',
  DocumentosMensais: 'processarDocsMensais_',
  Icc: 'processarIcc_',
  EmailPortal: 'processarEmails_',
  Acessos: 'processarAcessos_',
  Rac: 'processarRac_',
  BancoDados: 'processarBackupBanco_',
  Qap: 'processarQap_',
  Escolta: 'processarEscoltas_',
  MapaForca: 'processarMapaForca_',
  Cpp: 'processarCpp_'
};

/** Rode UMA vez pelo editor: liga o motor a cada 10 minutos. */
function instalarAutomacao() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'processarPendentes') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('processarPendentes').timeBased().everyMinutes(10).create();
  // O resumo diário por e-mail foi retirado: apaga o gatilho antigo, se ainda existir.
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'enviarResumoDiario' || t.getHandlerFunction() === 'sincronizarEfetivo') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('sincronizarEfetivo').timeBased().atHour(CONFIG_P3.HORA_EFETIVO).everyDays(1).create();
  testarConexao();
  sincronizarEfetivo();
  sincronizarAgendaCfp();
}

/** Confere a chave e o acesso ao Firestore (mostra no registro de execução). */
function testarConexao() {
  var pendentes = consultarPendentes_();
  Logger.log('Conexão OK. Demandas aguardando agenda/pasta: ' + pendentes.length);
}

/**
 * Rode pelo editor quando algo não funcionar: mostra no registro em qual conta e em quais
 * agendas/pastas o motor está gravando, e quantas demandas estão esperando.
 */
function diagnostico() {
  var linhas = [];
  var ok = function (rotulo, fn) {
    try { linhas.push('✅ ' + rotulo + ': ' + fn()); } catch (e) { linhas.push('❌ ' + rotulo + ': ' + e.message); }
  };
  ok('Arquivos do script (Motor.gs + Logica.gs)', function () {
    if (typeof VERSAO_LOGICA === 'undefined' || typeof camposParaJs !== 'function') {
      throw new Error('falta o Logica.gs ou ele está antigo: crie/abra o arquivo "Logica" e cole o Logica.gs do GitHub inteiro');
    }
    if (VERSAO_LOGICA !== VERSAO_MOTOR) {
      throw new Error('versões diferentes (Motor ' + VERSAO_MOTOR + ', Logica ' + VERSAO_LOGICA + '): cole os dois arquivos do GitHub');
    }
    return 'versão ' + VERSAO_MOTOR;
  });
  ok('Arquivos do motor (um por assunto)', function () {
    var faltam = Object.keys(ARQUIVOS_DO_MOTOR).filter(function (arq) { return typeof globalThis[ARQUIVOS_DO_MOTOR[arq]] !== 'function'; });
    if (faltam.length) throw new Error('faltam ' + faltam.join(', ') + ': publique pelo GitHub (Actions) ou crie os arquivos e cole do GitHub');
    return Object.keys(ARQUIVOS_DO_MOTOR).length + ' arquivos';
  });
  ok('Agenda dos prazos (principal)', function () { var c = CalendarApp.getDefaultCalendar(); return c.getName() + ' (' + c.getId() + ')'; });
  ok('Agenda do CFP', function () { var c = CalendarApp.getCalendarById(CONFIG_P3.AGENDA_CFP); if (!c) throw new Error('sem acesso ou ID errado'); return c.getName(); });
  ok('Pasta do CFP', function () { return DriveApp.getFolderById(CONFIG_P3.PASTA_CFP).getName(); });
  ok('Planilha Operações', function () {
    if (CONFIG_P3.PLANILHA_OPERACOES.indexOf('COLE_AQUI') === 0) throw new Error('ID não preenchido no CONFIG_P3');
    var ss = SpreadsheetApp.openById(CONFIG_P3.PLANILHA_OPERACOES);
    if (!ss.getSheetByName(CONFIG_P3.ABA_OPERACOES)) throw new Error('aba Operações não encontrada em ' + ss.getName());
    return ss.getName();
  });
  ok('Gatilho de 10 minutos', function () {
    var n = ScriptApp.getProjectTriggers().filter(function (t) { return t.getHandlerFunction() === 'processarPendentes'; }).length;
    if (!n) throw new Error('não instalado: rode instalarAutomacao');
    return 'instalado';
  });
  ok('E-mails recebidos (últimos 2 dias)', function () {
    return GmailApp.search('newer_than:2d -in:trash -in:spam -from:me', 0, 50).length + ' conversa(s)';
  });
  ok('Modelo de resultados', function () { return DriveApp.getFileById(CONFIG_P3.PLANILHA_RESULTADO_MODELO).getName(); });
  ok('Banco de efetivo', function () { return SpreadsheetApp.openById(CONFIG_P3.PLANILHA_EFETIVO).getName(); });
  ok('Modelo do relatório (Word)', function () { return DriveApp.getFileById(CONFIG_P3.RELATORIO_MODELO).getName(); });
  ok('Pasta dos relatórios', function () { return DriveApp.getFolderById(CONFIG_P3.RELATORIO_PASTA).getName(); });
  ok('Pasta de arquivo dos Documentos Mensais', function () { return DriveApp.getFolderById(CONFIG_P3.PASTA_DOCS_MENSAIS_ARQUIVO).getName(); });
  ok('Pasta das cópias do Banco de dados', function () { return pastaBanco_().getName(); });
  ok('Documentos Mensais (formato das planilhas)', function () {
    var cfg = obterDoc_('config/documentosMensais');
    if (!cfg) throw new Error('a P/3 ainda não abriu Operações → Documentos Mensais no portal');
    return cfg.documentos.filter(function (d) { return d.celulas || d.direto; }).map(function (d) {
      try {
        if (d.direto) abasDiretas_(d);
        else conferirDocMensal_(d);
        return '✅ ' + d.nome;
      } catch (e) { return '❌ ' + d.nome + ': ' + e.message; }
    }).join(' | ');
  });
  ok('Modelo da planilha da ICC', function () {
    var ss = SpreadsheetApp.openById(CONFIG_P3.PLANILHA_ICC_MODELO);
    abaIcc_(ss);
    return ss.getName();
  });
  ok('EAP (modelo e pasta)', function () {
    var pedidos = consultar_('eap', 'planilha.status', 'pedida').length;
    return DriveApp.getFileById(CONFIG_P3.PLANILHA_EAP_MODELO).getName() + ' → ' + DriveApp.getFolderById(CONFIG_P3.PASTA_EAP).getName() +
      (pedidos ? ' (' + pedidos + ' planilha(s) esperando)' : '');
  });
  ok('Planilha de indicadores', function () {
    var ss = SpreadsheetApp.openById(CONFIG_P3.PLANILHA_INDICADORES);
    if (!ss.getSheetByName(CONFIG_P3.ABA_INDICADORES)) throw new Error('aba ' + CONFIG_P3.ABA_INDICADORES + ' não encontrada');
    return ss.getName();
  });
  ok('Tempo do motor hoje', function () {
    var props = PropertiesService.getScriptProperties();
    var d = JSON.parse(props.getProperty('TEMPO_DO_DIA') || '{}');
    var u = JSON.parse(props.getProperty('ULTIMA_RODADA') || '{}');
    if (!d.dia) return 'ainda sem rodada registrada';
    var lentas = Object.keys(u.etapas || {}).sort(function (a, b) { return u.etapas[b] - u.etapas[a]; }).slice(0, 3)
      .map(function (k) { return k + ' ' + (u.etapas[k] / 1000).toFixed(1) + 's'; });
    return (d.ms / 60000).toFixed(1) + ' min em ' + d.rodadas + ' rodada(s) (' + d.portal + ' pedidas pelo portal) em ' + d.dia +
      '. Conta Gmail comum: cerca de 90 min/dia de gatilhos. Última: ' + ((u.ms || 0) / 1000).toFixed(1) + 's (' + lentas.join(', ') + ')';
  });
  ok('Firestore (chave)', function () {
    var p = consultarPendentes_();
    return p.length + ' demanda(s) esperando' + (p.length ? ': nº ' + p.map(function (d) { return d.dados.numero; }).join(', ') : '');
  });
  Logger.log(linhas.join('\n'));
}

function ultimasDemandas_(quantas) {
  var r = firestore_('post', 'projects/' + CONFIG_P3.PROJETO + '/databases/(default)/documents:runQuery', {
    structuredQuery: { from: [{ collectionId: 'demandas' }], orderBy: [{ field: { fieldPath: 'numero' }, direction: 'DESCENDING' }], limit: quantas }
  });
  if (r.status !== 200) throw new Error('Firestore ' + r.status + ': ' + JSON.stringify(r.json));
  return r.json
    .filter(function (x) { return x.document; })
    .map(function (x) { return { nome: x.document.name, atualizadoEm: x.document.updateTime, dados: camposParaJs(x.document.fields) }; });
}

/** Rode pelo editor: refaz agora o que faltou na demanda mais recente (sem repetir o que já foi feito). */
function reprocessarUltima() {
  var ultima = ultimasDemandas_(1)[0];
  if (!ultima) return Logger.log('Nenhuma demanda.');
  processarDemanda_(ultima);
  verUltimasDemandas();
}

/** Rode pelo editor: mostra as 3 demandas mais recentes como o motor as vê e o que ele faria com cada uma. */
function verUltimasDemandas() {
  ultimasDemandas_(3).forEach(function (doc) {
    var d = doc.dados;
    var a = d.automacao || {};
    Logger.log([
      'Nº ' + d.numero + ' — ' + d.saida,
      '  Prazo CPA: ' + (d.prazoCPA || '-') + ' | Prazo Cia: ' + (d.prazoCia || '-'),
      '  CFP: ' + (d.adicionarCFP ? 'sim' : 'não') + ' | Início/Término Btl: ' + (d.inicioBtl || '-') + ' / ' + (d.terminoBtl || '-'),
      '  Aguardando motor: ' + (d.automacaoPendente === true ? 'SIM' : d.automacaoPendente === false ? 'não' : 'campo ausente (portal antigo?)'),
      '  Já feito: ' + JSON.stringify({ agendaCPA: a.agendaCPA, agendaCia: a.agendaCia, cfp: a.cfp }),
      '  Último erro: ' + (a.erro || '-') + ' | Processado em: ' + (a.processadoEm || '-'),
      '  O motor faria agora: ' + JSON.stringify(planejarAutomacao(d, { agendaCPA: a.agendaCPA, agendaCia: a.agendaCia, cfp: a.cfp }).map(function (y) { return y.tipo + ' ' + y.chave; }))
    ].join('\n'));
  });
}

/**
 * Rode pelo editor (uma vez): refaz a limpeza de TODAS as demandas já excluídas no portal —
 * apaga o que sobrou nas agendas (inclusive a do CFP) e manda a pasta do CFP para a lixeira.
 * Serve para as excluídas antes desta versão. Não mexe em nenhuma demanda que não foi excluída.
 */
function limparExcluidas() {
  var excluidas = consultar_('demandas', 'status', 'excluido', 500);
  var limpas = 0;
  excluidas.forEach(function (doc) {
    var d = doc.dados;
    var auto = d.automacao || {};
    var feito = { agendaCPA: auto.agendaCPA || null, agendaCia: auto.agendaCia || null, cfp: auto.cfp || null, cfpPasta: auto.cfpPasta || null };
    var acoes = planejarAutomacao(d, feito).map(function (a) { return a.tipo + ' ' + a.chave; });
    if (!acoes.length) return;
    processarDemanda_(doc);
    limpas++;
    Logger.log('Nº ' + d.numero + ' — ' + d.saida + ': ' + acoes.join(', '));
  });
  sincronizarAgendaCfp_(true);
  Logger.log(excluidas.length + ' demanda(s) excluída(s); ' + limpas + ' tinham algo para limpar. Página do CFP atualizada.');
}

/** Gatilho de reserva (a cada 10 min): se outra rodada estiver trabalhando, deixa para ela. */
function processarPendentes() {
  // Madrugada (0h às 7h): quase não há uso, então o gatilho só roda a cada 1h30 para poupar a cota diária.
  // Quem salvar no portal nesse horário continua sendo atendido na hora (rodada pedida pelo portal).
  if (new Date().getHours() < HORA_FIM_MADRUGADA) {
    var ultima = Number(PropertiesService.getScriptProperties().getProperty('RODADA_INICIO')) || 0;
    if (Date.now() - ultima < INTERVALO_MADRUGADA_MS) return;
  }
  rodarMotor_(1000, { origem: 'gatilho' });
}

/**
 * Chamado pelo portal logo depois de salvar (app da web). Espera a vez se outra rodada estiver
 * trabalhando, para não deixar demanda para trás. Não recebe nem devolve dados: só faz o motor rodar.
 */
function doPost(e) {
  var p = (e && e.parameter) || {};
  if (p.acao === 'senha') {
    // "Esqueci minha senha" da tela de login: responde sempre igual (não revela se o RE existe).
    try {
      if (senhaPermitida_()) pedirTrocaDeSenha_(p.re);
    } catch (err) {
      console.error('Esqueci a senha: ' + err.message);
    }
    return ContentService.createTextOutput('ok');
  }
  // Várias gravações seguidas viram uma rodada só: quem esperou a vez e vê que outra rodada começou
  // depois do seu pedido não roda de novo.
  if (cutucadaPermitida_()) rodarMotor_(25000, { origem: 'portal', pedidoEm: Date.now() });
  return ContentService.createTextOutput('ok');
}

function doGet(e) {
  return doPost(e);
}

// Agenda do CFP e aba Operações podem mudar fora do portal: o gatilho de 10 minutos só as relê a cada 2 rodadas
// (19 min e não 20, porque o Google não dispara o gatilho no segundo exato).
var HORA_FIM_MADRUGADA = 7;
var INTERVALO_MADRUGADA_MS = 85 * 60 * 1000; // 1h30 com folga para o gatilho de 10 min não pular uma vez
var INTERVALO_VARREDURA_MS = 19 * 60 * 1000;
// Rodadas pedidas pelo portal por hora (proteção da cota do Google; acima disso fica só o gatilho de 10 minutos).
var LIMITE_CUTUCADAS_HORA = 120;

/**
 * Uma rodada do motor. opcoes.origem: 'gatilho' (10 minutos) ou 'portal' (cutucada ao salvar).
 * opcoes.pedidoEm: hora da cutucada; se outra rodada começou depois dela, essa já viu o que foi salvo.
 */
function rodarMotor_(esperaMs, opcoes) {
  opcoes = opcoes || {};
  var trava = LockService.getScriptLock();
  if (!trava.tryLock(esperaMs)) return;
  try {
    var props = PropertiesService.getScriptProperties();
    if (opcoes.pedidoEm && Number(props.getProperty('RODADA_INICIO')) > opcoes.pedidoEm) return;
    var comeco = Date.now();
    props.setProperty('RODADA_INICIO', String(comeco));
    var tempos = {};
    var erros = {};
    var etapa = function (nome, fn) {
      var t = Date.now();
      try {
        return fn();
      } catch (e) {
        // Uma etapa com erro não pode travar as outras: registra e tenta de novo na próxima rodada.
        console.error(nome + ': ' + e.message);
        erros[nome] = String(e.message).slice(0, 300);
      } finally {
        tempos[nome] = Date.now() - t;
      }
    };

    etapa('E-mails', importarEmails_);
    // Busca uma fila maior que a rodada e põe por último as que já deram erro: um erro que se repete
    // (ex.: limite do Google de apagar eventos) não trava as outras. Cada demanda no máximo 1 vez por rodada.
    var processadas = etapa('Demandas', function () {
      var vistas = {};
      var n = 0;
      for (var i = 0; i < 3; i++) {
        var pendentes = ordenarPendentes(consultarPendentes_()).filter(function (p) { return !vistas[p.nome]; });
        if (!pendentes.length) break;
        pendentes.slice(0, CONFIG_P3.POR_RODADA).forEach(function (p) {
          vistas[p.nome] = true;
          processarDemanda_(p);
          n++;
        });
        if (Date.now() - comeco > 4 * 60 * 1000) break; // o Apps Script corta em 6 minutos
      }
      return n;
    }) || 0;
    etapa('Mudanças na agenda do CFP', processarEdicoesCfp_);
    etapa('Escoltas', processarEscoltas_);
    etapa('Mapa Força', processarMapaForca_);
    etapa('Gerador CPP', processarCpp_);
    etapa('Planilhas de resultado', function () {
      processarPlanilhas_();
      gravarResultados_();
    });
    // Leituras grandes (agenda do CFP de 14 meses e aba Operações inteira): quando o portal pede, quando
    // alguma demanda mexeu nelas ou a cada ~20 minutos.
    var ultimaVarredura = Number(props.getProperty('VARREDURA_EM')) || 0;
    if (opcoes.origem === 'portal' || processadas > 0 || comeco - ultimaVarredura >= INTERVALO_VARREDURA_MS) {
      etapa('Agenda do CFP', function () { sincronizarAgendaCfp_(false); });
      etapa('Controle de Operações', function () { sincronizarControleOperacoes_(false); });
      props.setProperty('VARREDURA_EM', String(comeco));
    }
    etapa('EAP', processarEap_);
    etapa('Relatório', processarRelatorios_);
    etapa('Documentos Mensais', processarDocsMensais_);
    etapa('ICC', processarIcc_);
    etapa('Efetivo manual', levarEfetivoManual_);
    etapa('E-mails do portal', processarEmails_);
    etapa('QAP do dia', processarQap_);
    etapa('Acessos', processarAcessos_);
    etapa('RAC', processarRac_);
    etapa('Banco de dados (cópia)', processarBackupBanco_);
    etapa('Encaminhamentos sem demanda', limparEncaminhamentosOrfaos_);
    etapa('Fotos com mais de 15 dias', apagarFotosVencidas_);
    etapa('Ordens de serviço do CGP vencidas', apagarOrdensVencidas_);
    etapa('Anexos de e-mails parados', apagarAnexosParados_);
    registrarRodada_(props, opcoes.origem || 'gatilho', comeco, tempos, erros);
  } finally {
    trava.releaseLock();
  }
}

// Status em que o encaminhamento ainda aparece na tela da Cia (igual a STATUS_ATIVOS no portal).
var STATUS_ENC_NA_TELA = ['novo', 'visualizado', 'em_andamento', 'devolvido', 'respondido'];

/**
 * Uma vez por dia: tira da tela das Cias o encaminhamento cuja demanda foi apagada direto no banco ou
 * excluída (a lixeira do portal já apaga os dela; isto pega o que sobrou de outros caminhos).
 */
function limparEncaminhamentosOrfaos_(forcar) {
  var props = PropertiesService.getScriptProperties();
  var dia = Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyy-MM-dd');
  if (!forcar && props.getProperty('ORFAOS_EM') === dia) return 0;
  var r = firestore_('post', caminhoDocs_() + ':runQuery', {
    structuredQuery: {
      from: [{ collectionId: 'encaminhamentos' }],
      where: { fieldFilter: { field: { fieldPath: 'status' }, op: 'IN', value: jsParaValor(STATUS_ENC_NA_TELA) } },
      select: { fields: [{ fieldPath: 'demandaId' }] }
    }
  });
  if (r.status !== 200) throw new Error('Firestore ' + r.status + ': ' + JSON.stringify(r.json));
  var encs = r.json
    .filter(function (x) { return x.document; })
    .map(function (x) {
      return { id: x.document.name.split('/').pop(), demandaId: String(camposParaJs(x.document.fields || {}).demandaId || '') };
    });
  var ids = [];
  encs.forEach(function (e) { if (e.demandaId && ids.indexOf(e.demandaId) < 0) ids.push(e.demandaId); });
  var status = {};
  for (var i = 0; i < ids.length; i += 100) {
    var g = firestore_('post', caminhoDocs_() + ':batchGet', {
      documents: ids.slice(i, i + 100).map(function (id) { return caminhoDocs_() + '/demandas/' + id; }),
      mask: { fieldPaths: ['status'] }
    });
    if (g.status !== 200) throw new Error('Firestore ' + g.status + ': ' + JSON.stringify(g.json));
    g.json.forEach(function (x) {
      if (x.found) status[x.found.name.split('/').pop()] = String(camposParaJs(x.found.fields || {}).status || 'em_aberto');
    });
  }
  var orfaos = encaminhamentosOrfaos(encs, status);
  orfaos.forEach(function (id) { firestore_('delete', caminhoDocs_() + '/encaminhamentos/' + id); });
  if (orfaos.length) console.info(orfaos.length + ' encaminhamento(s) de demanda apagada removido(s) das Cias.');
  props.setProperty('ORFAOS_EM', dia);
  return orfaos.length;
}

// Fotos que saem do sistema 15 dias depois de gravadas: coleção do resumo, coleção da foto (mesmo id) e o campo da data.
var FOTOS_COM_PRAZO = [
  { resumo: 'fotosCgp', dados: 'fotosCgpDados', campo: 'enviadoEm' },
  { resumo: 'fotosTds', dados: 'fotosTdsDados', campo: 'enviadoEm' },
  { resumo: 'fotosEncaminhadas', dados: 'fotosEncaminhadasDados', campo: 'encaminhadaEm' }
];

/** De hora em hora: apaga as fotos (CGP, TDS e encaminhadas à P/3) com mais de 15 dias no sistema. */
function apagarFotosVencidas_(forcar) {
  var props = PropertiesService.getScriptProperties();
  var agora = Date.now();
  if (!forcar && agora - (Number(props.getProperty('FOTOS_VENCIDAS_EM')) || 0) < 60 * 60 * 1000) return 0;
  var limite = limiteFotosVencidas(agora);
  var total = 0;
  if (limite) {
    FOTOS_COM_PRAZO.forEach(function (c) {
      var r = firestore_('post', caminhoDocs_() + ':runQuery', {
        structuredQuery: {
          from: [{ collectionId: c.resumo }],
          where: { fieldFilter: { field: { fieldPath: c.campo }, op: 'LESS_THAN', value: { timestampValue: limite } } },
          select: { fields: [{ fieldPath: '__name__' }] },
          limit: 300
        }
      });
      if (r.status !== 200) throw new Error(c.resumo + ': Firestore ' + r.status + ': ' + JSON.stringify(r.json));
      r.json.filter(function (x) { return x.document; }).forEach(function (x) {
        var id = x.document.name.split('/').pop();
        // A foto primeiro: se o resumo falhar, ele é apagado na próxima rodada (nunca fica foto sem resumo).
        firestore_('delete', caminhoDocs_() + '/' + c.dados + '/' + id);
        firestore_('delete', caminhoDocs_() + '/' + c.resumo + '/' + id);
        total++;
      });
    });
  }
  if (total) console.info(total + ' foto(s) com mais de ' + FOTOS_DIAS_NO_SISTEMA + ' dias apagada(s).');
  props.setProperty('FOTOS_VENCIDAS_EM', String(agora));
  return total;
}

/**
 * Uma vez por dia (na primeira rodada do dia): apaga a ordem de serviço (PDF ou link) das missões do CGP que
 * terminaram há ORDENS_DIAS_APOS_FIM dia(s) ou mais. As partes primeiro: se o cabeçalho falhar, ele é apagado na próxima rodada.
 */
function apagarOrdensVencidas_(forcar) {
  var props = PropertiesService.getScriptProperties();
  var dia = Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyy-MM-dd');
  if (!forcar && props.getProperty('ORDENS_VENCIDAS_EM') === dia) return 0;
  var r = firestore_('post', caminhoDocs_() + ':runQuery', {
    structuredQuery: {
      from: [{ collectionId: 'ordensCgp' }],
      where: { fieldFilter: { field: { fieldPath: 'fim' }, op: 'LESS_THAN', value: { stringValue: limiteOrdensVencidas(Date.now()) } } },
      select: { fields: [{ fieldPath: 'partes' }] },
      limit: 300
    }
  });
  if (r.status !== 200) throw new Error('ordensCgp: Firestore ' + r.status + ': ' + JSON.stringify(r.json));
  var total = 0;
  r.json.filter(function (x) { return x.document; }).forEach(function (x) {
    var id = x.document.name.split('/').pop();
    var partes = Number(camposParaJs(x.document.fields || {}).partes) || 0;
    for (var i = 0; i < partes; i++) firestore_('delete', caminhoDocs_() + '/ordensCgp/' + id + '/partes/' + i);
    firestore_('delete', caminhoDocs_() + '/ordensCgp/' + id);
    total++;
  });
  if (total) console.info(total + ' ordem(ns) de serviço do CGP vencida(s) apagada(s).');
  props.setProperty('ORDENS_VENCIDAS_EM', dia);
  return total;
}

/** Guarda o tempo da última rodada e o total do dia (o diagnóstico mostra; a cota do Google é por dia). */
function registrarRodada_(props, origem, comeco, tempos, erros) {
  var total = Date.now() - comeco;
  var dia = Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyy-MM-dd');
  var hoje = {};
  try {
    hoje = JSON.parse(props.getProperty('TEMPO_DO_DIA') || '{}');
  } catch (e) {
    hoje = {};
  }
  if (hoje.dia !== dia) hoje = { dia: dia, ms: 0, msGatilho: 0, rodadas: 0, portal: 0 };
  hoje.ms += total;
  // A cota de ~90 min/dia é dos gatilhos; as rodadas pedidas pelo portal (app da web) ficam fora dela.
  if (origem !== 'portal') hoje.msGatilho = (hoje.msGatilho || 0) + total;
  hoje.rodadas++;
  if (origem === 'portal') hoje.portal++;
  var ultima = { em: new Date(comeco).toISOString(), origem: origem, ms: total, etapas: tempos };
  props.setProperties({
    TEMPO_DO_DIA: JSON.stringify(hoje),
    ULTIMA_RODADA: JSON.stringify(ultima)
  });
  try {
    publicarSaude_(props, hoje, ultima, erros || {});
  } catch (e) {
    console.error('Saúde do portal: ' + e.message);
  }
}

// Espaço do Drive: leitura mais lenta, então só uma vez por hora.
var INTERVALO_DRIVE_MS = 60 * 60 * 1000;

/**
 * Administrador → Saúde do portal: resumo da rodada em saude/motor (só o Administrador lê).
 * Uma gravação por rodada; o portal mostra ao vivo, sem consultar o Google.
 */
function publicarSaude_(props, hoje, ultima, erros) {
  var agora = Date.now();
  var drive = null;
  try {
    drive = JSON.parse(props.getProperty('DRIVE_ESPACO') || 'null');
  } catch (e) {
    drive = null;
  }
  if (!drive || agora - drive.lidoEm >= INTERVALO_DRIVE_MS) {
    try {
      drive = { usado: DriveApp.getStorageUsed(), limite: DriveApp.getStorageLimit(), lidoEm: agora };
      props.setProperty('DRIVE_ESPACO', JSON.stringify(drive));
    } catch (e) {
      console.error('Espaço do Drive: ' + e.message);
    }
  }
  var emails = null;
  try {
    emails = MailApp.getRemainingDailyQuota();
  } catch (e) {
    console.error('Cota de e-mails: ' + e.message);
  }
  var hora = Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyyMMddHH');
  gravarCampos_('saude/motor', {
    versao: VERSAO_MOTOR,
    ultimaRodada: ultima,
    erros: erros,
    dia: { dia: hoje.dia, ms: hoje.ms, msGatilho: hoje.msGatilho || 0, rodadas: hoje.rodadas, portal: hoje.portal },
    pedidosNaHora: Number(CacheService.getScriptCache().get('cutucadas_' + hora)) || 0,
    limitePedidosHora: LIMITE_CUTUCADAS_HORA,
    emailsRestantes: emails,
    drive: drive
  });
}

// Pedidos de "Esqueci a senha" por hora, somando todos os RE (cada RE já tem 1 a cada 5 minutos).
var LIMITE_SENHAS_HORA = 30;

function senhaPermitida_() {
  var cache = CacheService.getScriptCache();
  var chave = 'senhas_' + Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyyMMddHH');
  var n = Number(cache.get(chave)) || 0;
  if (n >= LIMITE_SENHAS_HORA) return false;
  cache.put(chave, String(n + 1), 3700);
  return true;
}

/** Cutucadas do portal: no máximo LIMITE_CUTUCADAS_HORA por hora (a URL do app da web é pública). */
function cutucadaPermitida_() {
  var cache = CacheService.getScriptCache();
  var chave = 'cutucadas_' + Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyyMMddHH');
  var n = Number(cache.get(chave)) || 0;
  if (n >= LIMITE_CUTUCADAS_HORA) return false;
  cache.put(chave, String(n + 1), 3700);
  return true;
}

function processarDemanda_(doc) {
  var d = doc.dados;
  var auto = d.automacao || {};
  var feito = { agendaCPA: auto.agendaCPA || null, agendaCia: auto.agendaCia || null, cfp: auto.cfp || null, cfpPasta: auto.cfpPasta || null };
  var erros = [];

  planejarAutomacao(d, feito).forEach(function (acao) {
    try {
      executar_(acao, d, feito);
    } catch (e) {
      erros.push(acao.chave + ': ' + e.message);
    }
  });

  feito.erro = erros.join(' | ');
  feito.processadoEm = new Date().toISOString();
  // Com erro, continua pendente: o gatilho tenta de novo a cada 10 minutos até dar certo.
  gravarResultado_(doc, feito, erros.length > 0);
}

/** Texto do evento do CFP: link da pasta + número da demanda (a página do CFP lê os dois daqui). */
function descricaoCfp_(pastaUrl, numero) {
  return '📂 PASTA CFP:\n' + pastaUrl + (numero ? '\n\nNº ' + numero : '');
}

function agenda_(qual) {
  var cal = qual === 'cfp' ? CalendarApp.getCalendarById(CONFIG_P3.AGENDA_CFP) : CalendarApp.getDefaultCalendar();
  if (!cal) throw new Error('Agenda ' + qual + ' não encontrada');
  return cal;
}

function executar_(a, d, feito) {
  var cal = agenda_(a.agenda);
  if (a.tipo === 'criar') {
    var ev = cal.createAllDayEvent(a.titulo, dataLocal(a.inicio), diaSeguinte(a.fim), { description: a.descricao || '' });
    feito[a.chave] = { eventoId: ev.getId(), inicio: a.inicio, fim: a.fim, titulo: a.titulo };
  } else if (a.tipo === 'atualizar') {
    var existente = a.eventoId ? cal.getEventById(a.eventoId) : null;
    if (!existente) {
      // Apagaram o evento na mão: cria de novo.
      var desc = a.pastaUrl ? descricaoCfp_(a.pastaUrl, d.numero) : a.descricao || '';
      existente = cal.createAllDayEvent(a.titulo, dataLocal(a.inicio), diaSeguinte(a.fim), { description: desc });
    } else {
      existente.setTitle(a.titulo);
      existente.setAllDayDates(dataLocal(a.inicio), diaSeguinte(a.fim));
    }
    var novo = { eventoId: existente.getId(), inicio: a.inicio, fim: a.fim, titulo: a.titulo };
    if (a.pastaUrl) novo.pastaUrl = a.pastaUrl;
    feito[a.chave] = novo;
  } else if (a.tipo === 'apagar') {
    var ev2 = a.eventoId ? cal.getEventById(a.eventoId) : null;
    if (ev2) ev2.deleteEvent();
    feito[a.chave] = null;
  } else if (a.tipo === 'criarCFP') {
    // 1) pasta (reaproveita se já foi criada numa tentativa anterior)
    if (!feito.cfpPasta) {
      var pasta = DriveApp.getFolderById(CONFIG_P3.PASTA_CFP).createFolder(a.nomePasta);
      pasta.createFolder('P3');
      pasta.createFolder('CFP');
      feito.cfpPasta = pasta.getUrl();
    }
    // 2) evento na agenda do CFP com o link da pasta
    var evCfp = cal.createAllDayEvent(a.titulo, dataLocal(a.inicio), diaSeguinte(a.fim), { description: descricaoCfp_(feito.cfpPasta, d.numero) });
    feito.cfp = { eventoId: evCfp.getId(), inicio: a.inicio, fim: a.fim, titulo: a.titulo, pastaUrl: feito.cfpPasta, operacoes: false };
    // 3) linha na aba Operações
    adicionarOperacao_(d);
    feito.cfp.operacoes = true;
  } else if (a.tipo === 'apagarPasta') {
    // Vai para a lixeira do Drive. Se já tinham apagado na mão, segue sem erro.
    var alvo = null;
    try {
      alvo = DriveApp.getFolderById(a.pastaId);
    } catch (e) {
      alvo = null;
    }
    if (alvo && !alvo.isTrashed()) alvo.setTrashed(true);
    feito.cfpPasta = null;
  } else if (a.tipo === 'operacoes') {
    adicionarOperacao_(d);
    feito.cfp.operacoes = true;
  }
}

/** Mesma linha que o painel do numerador colocava na aba Operações. */
function adicionarOperacao_(d) {
  if (CONFIG_P3.PLANILHA_OPERACOES.indexOf('COLE_AQUI') === 0) return;
  var aba = SpreadsheetApp.openById(CONFIG_P3.PLANILHA_OPERACOES).getSheetByName(CONFIG_P3.ABA_OPERACOES);
  if (!aba) throw new Error('Aba Operações não encontrada');
  var maiorSeq = 0;
  var total = aba.getLastRow();
  if (total >= 2) {
    aba.getRange(2, 1, total - 1, 1).getValues().forEach(function (l) {
      var n = parseInt(l[0], 10);
      if (!isNaN(n) && n > maiorSeq) maiorSeq = n;
    });
  }
  aba.insertRowBefore(2);
  var linha = aba.getRange(2, 1, 1, aba.getLastColumn());
  linha.clearFormat().setFontFamily('Roboto').setFontSize(10).setVerticalAlignment('middle');
  if (aba.getLastRow() >= 3) {
    aba.getRange(3, 1, 1, aba.getLastColumn()).copyTo(linha, SpreadsheetApp.CopyPasteType.PASTE_DATA_VALIDATION, false);
  }
  aba.getRange('A2:G2').setValues([[maiorSeq + 1, d.saida, '8º BPM/M', d.numeroOrigem || d.quemOrdenou || '', d.origem || 'P/3',
    dataLocal(d.inicioBtl), dataLocal(d.terminoBtl)]]);
  ['A2', 'C2', 'E2', 'F2', 'G2'].forEach(function (c) { aba.getRange(c).setHorizontalAlignment('center'); });
}
