import { hojeISO } from './datas';

// Administrador → Saúde do portal: o motor (Apps Script) grava saude/motor no fim de cada rodada.

export type SaudeMotor = {
  versao?: string;
  ultimaRodada?: { em: string; origem: string; ms: number; etapas?: Record<string, number> };
  erros?: Record<string, string>;
  dia?: { dia: string; ms: number; msGatilho?: number; rodadas: number; portal: number };
  pedidosNaHora?: number;
  limitePedidosHora?: number;
  emailsRestantes?: number | null;
  drive?: { usado: number; limite: number; lidoEm: number } | null;
};

export type Nivel = 'ok' | 'atencao' | 'critico' | 'sem-dado';
export type Medidor = { id: string; rotulo: string; valor: string; detalhe: string; pct: number | null; nivel: Nivel };

const MIN = 60 * 1000;
/** Conta Gmail comum: cerca de 90 min/dia de execução dos gatilhos. */
export const LIMITE_GATILHOS_MS = 90 * MIN;
/** O Apps Script corta cada execução em 6 minutos. */
export const LIMITE_RODADA_MS = 6 * MIN;
/** Conta Gmail comum: 100 destinatários de e-mail por dia. */
export const LIMITE_EMAILS_DIA = 100;
/** O gatilho roda a cada 10 minutos: mais que isso sem rodada é sinal de motor parado. */
const ATRASO_ATENCAO_MS = 15 * MIN;
const ATRASO_CRITICO_MS = 30 * MIN;
/** Madrugada (0h às 7h): o gatilho só roda a cada 1h30 (Motor.gs). */
const HORA_FIM_MADRUGADA = 7;
const INTERVALO_MADRUGADA_MS = 90 * MIN;

/** Até 70% verde, até 90% amarelo, acima vermelho. */
export function nivelPorPct(pct: number): Nivel {
  if (pct >= 90) return 'critico';
  if (pct >= 70) return 'atencao';
  return 'ok';
}

const pctDe = (usado: number, limite: number) => (limite > 0 ? Math.min(100, Math.max(0, Math.round((usado / limite) * 100))) : 0);
const minutos = (ms: number) => `${(ms / MIN).toFixed(1).replace('.', ',')} min`;
const segundos = (ms: number) => `${(ms / 1000).toFixed(1).replace('.', ',')} s`;
const gb = (bytes: number) => `${(bytes / 1e9).toFixed(1).replace('.', ',')} GB`;

export function haQuanto(ms: number): string {
  if (ms < MIN) return 'agora há pouco';
  const m = Math.floor(ms / MIN);
  if (m < 60) return `há ${m} min`;
  const h = Math.floor(m / 60);
  return h < 24 ? `há ${h} h ${m % 60} min` : `há ${Math.floor(h / 24)} dia(s)`;
}

/** Etapas mais lentas da última rodada, da mais lenta para a mais rápida. */
export function etapasLentas(s: SaudeMotor, quantas = 5): { nome: string; ms: number }[] {
  return Object.entries(s.ultimaRodada?.etapas ?? {})
    .map(([nome, ms]) => ({ nome, ms: Number(ms) || 0 }))
    .sort((a, b) => b.ms - a.ms)
    .slice(0, quantas);
}

export function medidores(s: SaudeMotor, agora = Date.now()): Medidor[] {
  const lista: Medidor[] = [];
  const semDado = (id: string, rotulo: string, detalhe: string): Medidor => ({ id, rotulo, valor: '—', detalhe, pct: null, nivel: 'sem-dado' });

  // Última rodada: o motor está vivo?
  const u = s.ultimaRodada;
  if (u?.em) {
    const atraso = Math.max(0, agora - Date.parse(u.em));
    // De 0h às 7h o gatilho roda a cada 1h30: só é atraso depois disso.
    const madrugada = new Date(agora - ATRASO_CRITICO_MS).getHours() < HORA_FIM_MADRUGADA;
    const folga = madrugada ? INTERVALO_MADRUGADA_MS : 0;
    const nivel: Nivel = atraso > ATRASO_CRITICO_MS + folga ? 'critico' : atraso > ATRASO_ATENCAO_MS + folga ? 'atencao' : 'ok';
    lista.push({
      id: 'ultima',
      rotulo: '🕒 Última rodada',
      valor: haQuanto(atraso),
      detalhe: `${u.origem === 'portal' ? 'Pedida pelo portal' : 'Gatilho de 10 minutos'}. ${madrugada ? 'Madrugada (0h às 7h): normal a cada 1h30.' : 'Normal: no máximo a cada 10 min.'}`,
      pct: null,
      nivel,
    });
  } else lista.push(semDado('ultima', '🕒 Última rodada', 'O motor ainda não registrou nenhuma rodada.'));

  // Tempo dos gatilhos hoje (cota diária). Dia que ainda não teve rodada conta como zero.
  const hoje = hojeISO(new Date(agora));
  const d = s.dia?.dia === hoje ? s.dia : { dia: hoje, ms: 0, msGatilho: 0, rodadas: 0, portal: 0 };
  const gatilho = d.msGatilho ?? d.ms;
  const pctDia = pctDe(gatilho, LIMITE_GATILHOS_MS);
  lista.push({
    id: 'tempo',
    rotulo: '⚙️ Tempo do motor hoje',
    valor: `${minutos(gatilho)} de 90 min`,
    detalhe: `${d.rodadas} rodada(s), ${d.portal} pedida(s) pelo portal. Total com as do portal: ${minutos(d.ms)}.`,
    pct: pctDia,
    nivel: nivelPorPct(pctDia),
  });

  // Duração da última rodada (limite de 6 min por execução).
  if (u) {
    const pct = pctDe(u.ms, LIMITE_RODADA_MS);
    const lenta = etapasLentas(s, 1)[0];
    lista.push({
      id: 'duracao',
      rotulo: '⏱️ Duração da última rodada',
      valor: `${segundos(u.ms)} de 6 min`,
      detalhe: lenta ? `Etapa mais lenta: ${lenta.nome} (${segundos(lenta.ms)}).` : '',
      pct,
      nivel: nivelPorPct(pct),
    });
  } else lista.push(semDado('duracao', '⏱️ Duração da última rodada', ''));

  // Pedidos do portal na hora (proteção da cota).
  const limiteHora = s.limitePedidosHora || 120;
  const pedidos = s.pedidosNaHora ?? 0;
  const pctHora = pctDe(pedidos, limiteHora);
  lista.push({
    id: 'pedidos',
    rotulo: '🔁 Pedidos do portal nesta hora',
    valor: `${pedidos} de ${limiteHora}`,
    detalhe: 'Acima do limite, as gravações esperam o gatilho de 10 minutos.',
    pct: pctHora,
    nivel: nivelPorPct(pctHora),
  });

  // E-mails que ainda podem ser enviados hoje.
  if (typeof s.emailsRestantes === 'number') {
    const limite = Math.max(LIMITE_EMAILS_DIA, s.emailsRestantes);
    const pct = pctDe(limite - s.emailsRestantes, limite);
    lista.push({
      id: 'emails',
      rotulo: '✉️ E-mails que ainda dá para enviar hoje',
      valor: `${s.emailsRestantes} de ${limite}`,
      detalhe: 'Cota diária de destinatários do Gmail do portal.',
      pct,
      nivel: nivelPorPct(pct),
    });
  } else lista.push(semDado('emails', '✉️ E-mails que ainda dá para enviar hoje', 'Sem leitura da cota.'));

  // Espaço do Drive (dividido com o Gmail).
  if (s.drive && s.drive.limite > 0) {
    const pct = pctDe(s.drive.usado, s.drive.limite);
    lista.push({
      id: 'drive',
      rotulo: '💾 Espaço do Drive',
      valor: `${gb(s.drive.usado)} de ${gb(s.drive.limite)}`,
      detalhe: `Dividido com o Gmail da conta. Lido ${haQuanto(Math.max(0, agora - s.drive.lidoEm))} (1 vez por hora).`,
      pct,
      nivel: nivelPorPct(pct),
    });
  } else lista.push(semDado('drive', '💾 Espaço do Drive', 'Sem leitura do espaço.'));

  // Erros da última rodada.
  const erros = Object.keys(s.erros ?? {});
  lista.push({
    id: 'erros',
    rotulo: '❗ Erros na última rodada',
    valor: erros.length ? `${erros.length} etapa(s)` : 'Nenhum',
    detalhe: erros.length ? erros.map((e) => `${e}: ${s.erros![e]}`).join(' | ') : 'Todas as etapas rodaram.',
    pct: null,
    nivel: !u ? 'sem-dado' : erros.length ? 'critico' : 'ok',
  });

  return lista;
}

/** Pior nível entre os medidores (para o resumo no topo). */
export function nivelGeral(lista: Medidor[]): Nivel {
  const ordem: Nivel[] = ['critico', 'atencao', 'ok'];
  return ordem.find((n) => lista.some((m) => m.nivel === n)) ?? 'sem-dado';
}
