import { ehDataISO, formatarData } from './datas';

// Operações → Gerador CPP (Cartão de Prioridade de Patrulhamento): o cronograma de cada viatura na operação.
// Sequência: Revista → Deslocamento → (Bloqueio) → Saturação e PE (Ponto de Estacionamento) alternados →
// Encerramento. Regra: duas viaturas nunca no mesmo PE ao mesmo tempo (no patrulhamento pode).
//
// Ondas: com N PEs, até N viaturas param juntas (cada uma num ponto). A onda seguinte para (duração do PE)
// minutos depois, enquanto a anterior patrulha. Cabem floor(Saturação / PE) + 1 ondas sem choque: com 40/20
// e 8 PEs são 3 ondas = 24 viaturas. O horário de cada PE é fixo da onda (não "empurra" depois de um PE O.Sv),
// então o PE O.Sv de algumas viaturas não desalinha as outras.

/** Ponto de bloqueio e quantos CPPs vão para ele (em ordem: os primeiros CPPs para o 1º ponto…). */
export type PontoBloqueio = { local: string; qtd: string };
/** PE O.Sv (cumprimento de ordem): todos no mesmo local e horário. cpps: '' = todos, ou "1-5, 8". */
export type PeOsv = { hora: string; dur: string; local: string; cpps: string };
export type SeFaltarPonto = 'ajustar' | 'manter';

/** O formulário como digitado (números em texto, listas um item por linha). */
export type FormCpp = {
  operacao: string;
  data: string;
  inicio: string;
  horas: string;
  localRevista: string;
  durRevista: string;
  durDeslocamento: string;
  bloqueio: boolean;
  durBloqueio: string;
  pontosBloqueio: PontoBloqueio[];
  durSaturacao: string;
  durPe: string;
  durEncerramento: string;
  localEncerramento: string;
  qtdCpps: string;
  aisps: string;
  pes: string;
  peOsv: PeOsv[];
  seFaltarPonto: SeFaltarPonto;
};

export type LinhaCpp = { atividade: string; dur: number; inicio: string; fim: string; local: string };
export type Cpp = { numero: number; linhas: LinhaCpp[] };
export type ErrosCpp = Partial<
  Record<'operacao' | 'data' | 'inicio' | 'horas' | 'revista' | 'tempos' | 'bloqueio' | 'qtdCpps' | 'aisps' | 'pes' | 'peOsv', string>
>;

export const MAX_CPPS = 60;
export const DESLOCAMENTO = 'Deslocamento para patrulhamento';

export const formCppVazio = (): FormCpp => ({
  operacao: '',
  data: '',
  inicio: '15:00',
  horas: '8',
  localRevista: '',
  durRevista: '40',
  durDeslocamento: '20',
  bloqueio: false,
  durBloqueio: '60',
  pontosBloqueio: [{ local: '', qtd: '10' }],
  durSaturacao: '40',
  durPe: '20',
  durEncerramento: '20',
  localEncerramento: 'Mediante Ordem',
  qtdCpps: '',
  aisps: '',
  pes: '',
  peOsv: [],
  seFaltarPonto: 'ajustar',
});

export const linhasDe = (texto: string) => texto.split('\n').map((l) => l.trim()).filter(Boolean);
const ehHora = (h: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(h);
const minutosDe = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
export const hhmm = (min: number) => {
  const m = ((min % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};
/** Inteiro de 0 a max (texto vazio ou inválido = NaN). */
const inteiro = (v: string, max = 600) => (/^\d{1,4}$/.test(v.trim()) && Number(v) <= max ? Number(v) : NaN);

/** "1-5, 8" -> [1,2,3,4,5,8]; '' -> todos; null se tiver número fora de 1..qtd ou texto inválido. */
export function cppsDoTexto(texto: string, qtd: number): number[] | null {
  const t = texto.trim();
  if (!t) return Array.from({ length: qtd }, (_, i) => i + 1);
  const r = new Set<number>();
  for (const parte of t.split(/[,;\s]+/).filter(Boolean)) {
    const m = /^(\d+)(?:-(\d+))?$/.exec(parte);
    if (!m) return null;
    const [a, b] = [Number(m[1]), Number(m[2] ?? m[1])];
    if (a < 1 || b > qtd || a > b) return null;
    for (let n = a; n <= b; n++) r.add(n);
  }
  return [...r].sort((x, y) => x - y);
}

/** Tempos em minutos contados do início da operação. */
function tempos(f: FormCpp) {
  const total = inteiro(f.horas, 24) * 60;
  const rev = inteiro(f.durRevista);
  const desl = inteiro(f.durDeslocamento);
  const bloq = f.bloqueio ? inteiro(f.durBloqueio) : 0;
  const enc = inteiro(f.durEncerramento);
  return { total, rev, desl, bloq, enc, t0: rev + desl + bloq, limite: total - enc, sat: inteiro(f.durSaturacao), pe: inteiro(f.durPe) };
}

/** PE O.Sv com minutos relativos ao início (o horário pode passar da meia-noite). */
function osvsDe(f: FormCpp, qtd: number) {
  const ini = minutosDe(f.inicio);
  return f.peOsv.map((o) => ({
    ini: ehHora(o.hora) ? (minutosDe(o.hora) - ini + 1440) % 1440 : NaN,
    dur: inteiro(o.dur),
    local: o.local.trim(),
    cpps: cppsDoTexto(o.cpps, qtd),
  }));
}

export function validarCpp(f: FormCpp): ErrosCpp {
  const e: ErrosCpp = {};
  if (!f.operacao.trim()) e.operacao = 'Informe o nome da operação.';
  if (!ehDataISO(f.data)) e.data = 'Escolha a data.';
  if (!ehHora(f.inicio)) e.inicio = 'Horário inválido.';
  const t = tempos(f);
  if (!(t.total >= 60)) e.horas = 'De 1 a 24 horas.';
  if (Number.isNaN(t.rev) || !f.localRevista.trim()) e.revista = 'Informe o local e a duração da revista.';
  if ([t.desl, t.enc, t.bloq].some(Number.isNaN) || !(t.sat >= 1) || !(t.pe >= 1)) {
    e.tempos = 'Tempos em minutos inteiros (Saturação e PE de pelo menos 1).';
  } else if (!e.horas && !(t.t0 < t.limite)) {
    e.tempos = 'Revista, deslocamento, bloqueio e encerramento ocupam a operação inteira.';
  }
  const qtd = inteiro(f.qtdCpps, MAX_CPPS);
  if (!(qtd >= 1)) e.qtdCpps = `De 1 a ${MAX_CPPS} CPPs.`;
  if (!linhasDe(f.aisps).length) e.aisps = 'Informe ao menos um local de saturação (um por linha).';
  if (!linhasDe(f.pes).length) e.pes = 'Informe ao menos um ponto de estacionamento (um por linha).';
  if (f.bloqueio) {
    const qtds = f.pontosBloqueio.map((p) => inteiro(p.qtd, MAX_CPPS));
    if (!f.pontosBloqueio.length || f.pontosBloqueio.some((p, i) => !p.local.trim() || !(qtds[i] >= 1))) {
      e.bloqueio = 'Cada ponto de bloqueio precisa do local e de quantos CPPs vão para ele.';
    } else if (qtd >= 1 && qtds.reduce((s, n) => s + n, 0) > qtd) {
      e.bloqueio = `Os pontos somam ${qtds.reduce((s, n) => s + n, 0)} CPPs, mais que os ${qtd} da operação.`;
    }
  }
  if (qtd >= 1 && !e.tempos && !e.horas && !e.inicio) {
    const osvs = osvsDe(f, qtd);
    const ruim = osvs.findIndex((o) => !o.local || !o.cpps || !(o.dur >= 1) || !(o.ini >= t.t0) || o.ini + o.dur > t.limite);
    if (ruim >= 0) {
      e.peOsv = `PE O.Sv ${ruim + 1}: informe local, CPPs e duração, entre ${hhmm(minutosDe(f.inicio) + t.t0)} e ${hhmm(minutosDe(f.inicio) + t.limite)}.`;
    } else {
      osvs.forEach((a, i) =>
        osvs.slice(i + 1).forEach((b, j) => {
          const comum = a.cpps!.some((n) => b.cpps!.includes(n));
          if (!e.peOsv && comum && a.ini < b.ini + b.dur && b.ini < a.ini + a.dur) e.peOsv = `PE O.Sv ${i + 1} e ${i + j + 2} no mesmo horário para o mesmo CPP.`;
        }),
      );
    }
  }
  return e;
}

/** Quantas viaturas cabem nos PEs sem choque e o que fazer se não couber. */
export function analisarPontos(f: FormCpp) {
  const qtd = inteiro(f.qtdCpps, MAX_CPPS) || 0;
  const pes = Math.max(1, linhasDe(f.pes).length);
  const { sat, pe } = tempos(f);
  const ondas = Math.max(1, Math.ceil(qtd / pes));
  const maxOndas = Math.floor(sat / pe) + 1;
  return {
    qtd,
    pes,
    ondas,
    maxOndas,
    capacidade: maxOndas * pes,
    cabe: ondas <= maxOndas,
    /** Saturação mínima para todas as ondas pararem em horários diferentes. */
    satSemChoque: Math.max(sat, (ondas - 1) * pe),
    /** PEs a mais para caber sem mudar os tempos. */
    faltamPes: Math.max(0, Math.ceil(qtd / maxOndas) - pes),
  };
}

type Trecho = { atividade: string; ini: number; fim: number; local: string };

/** Os CPPs da operação (o formulário precisa estar válido: veja validarCpp). */
export function gerarCpps(f: FormCpp): Cpp[] {
  const t = tempos(f);
  const a = analisarPontos(f);
  const ajustar = !a.cabe && f.seFaltarPonto === 'ajustar';
  const sat = ajustar ? a.satSemChoque : t.sat;
  const ondas = a.cabe || ajustar ? a.ondas : a.maxOndas;
  const ciclo = sat + t.pe;
  const pes = linhasDe(f.pes);
  const aisps = linhasDe(f.aisps);
  const osvs = osvsDe(f, a.qtd);
  const donoBloqueio = f.bloqueio ? f.pontosBloqueio.flatMap((p) => Array<string>(inteiro(p.qtd, MAX_CPPS) || 0).fill(p.local.trim())) : [];
  const ini = minutosDe(f.inicio);

  return Array.from({ length: a.qtd }, (_, i) => {
    const numero = i + 1;
    const fixos: Trecho[] = [
      { atividade: 'Revista', ini: 0, fim: t.rev, local: f.localRevista.trim() },
      { atividade: 'Deslocamento', ini: t.rev, fim: t.rev + t.desl, local: DESLOCAMENTO },
      { atividade: 'Encerramento', ini: t.limite, fim: t.total, local: f.localEncerramento.trim() },
    ];
    if (donoBloqueio[i]) fixos.push({ atividade: 'Bloqueio', ini: t.rev + t.desl, fim: t.t0, local: donoBloqueio[i] });
    const meus = osvs.filter((o) => o.cpps?.includes(numero)).map((o) => ({ atividade: 'PE O.Sv', ini: o.ini, fim: o.ini + o.dur, local: o.local }));
    fixos.push(...meus);
    // PEs da onda: horário fixo; o que bate no PE O.Sv ou passa do encerramento vira saturação.
    const onda = Math.floor(i / pes.length) % ondas;
    for (let k = 0; ; k++) {
      const s = t.t0 + onda * t.pe + k * ciclo;
      if (s >= t.limite) break;
      const e = s + t.pe;
      if (e > t.limite || meus.some((o) => s < o.fim && e > o.ini)) continue;
      fixos.push({ atividade: 'PE', ini: s, fim: e, local: pes[(i + k) % pes.length] });
    }
    fixos.sort((x, y) => x.ini - y.ini);
    // O que sobra entre os trechos fixos é saturação, cada uma no próximo local da lista.
    const trechos: Trecho[] = [];
    let agora = 0;
    let n = 0;
    for (const x of fixos.filter((x) => x.fim > x.ini)) {
      if (x.ini > agora) trechos.push({ atividade: 'Saturação', ini: agora, fim: x.ini, local: aisps[(i + n++) % aisps.length] });
      trechos.push(x);
      agora = x.fim;
    }
    return {
      numero,
      linhas: trechos.map((x) => ({ atividade: x.atividade, dur: x.fim - x.ini, inicio: hhmm(ini + x.ini), fim: hhmm(ini + x.fim), local: x.local })),
    };
  });
}

/** Minutos desde o início da operação de cada linha (para comparar horários que passam da meia-noite). */
function relativos(c: Cpp) {
  let m = 0;
  return c.linhas.map((l) => {
    const r = { ...l, de: m, ate: m + l.dur };
    m += l.dur;
    return r;
  });
}

export type Concomitancia = { local: string; inicio: string; fim: string; cpps: [number, number] };

/** Duas viaturas no mesmo PE ao mesmo tempo (o PE O.Sv é ordem: não conta). */
export function concomitancias(cpps: Cpp[]): Concomitancia[] {
  const pes = cpps.flatMap((c) => relativos(c).filter((l) => l.atividade === 'PE').map((l) => ({ ...l, numero: c.numero })));
  const r: Concomitancia[] = [];
  pes.forEach((a, i) =>
    pes.slice(i + 1).forEach((b) => {
      if (a.numero !== b.numero && a.local === b.local && a.de < b.ate && b.de < a.ate) {
        r.push({ local: a.local, inicio: a.de >= b.de ? a.inicio : b.inicio, fim: a.ate <= b.ate ? a.fim : b.fim, cpps: [a.numero, b.numero] });
      }
    }),
  );
  return r;
}

/** Pasta no Drive: "NOME DA OPERAÇÃO - dd-mm-aaaa" (o motor acrescenta " (2)" se já existir). */
export const nomePastaCpp = (f: Pick<FormCpp, 'operacao' | 'data'>) =>
  `${f.operacao.trim().toUpperCase()} - ${formatarData(f.data).replace(/\//g, '-')}`;

/** Cabeçalho e linhas que o motor põe no PDF (Firestore não guarda lista dentro de lista: cada linha é um mapa). */
export type PedidoCpp = {
  pasta: string;
  operacao: string;
  data: string;
  inicio: string;
  termino: string;
  horas: number;
  revista: string;
  cpps: { numero: number; linhas: LinhaCpp[] }[];
};

export function montarPedidoCpp(f: FormCpp, cpps: Cpp[]): PedidoCpp {
  const horas = inteiro(f.horas, 24);
  return {
    pasta: nomePastaCpp(f),
    operacao: f.operacao.trim().toUpperCase(),
    data: formatarData(f.data),
    inicio: f.inicio,
    termino: hhmm(minutosDe(f.inicio) + horas * 60),
    horas,
    revista: f.localRevista.trim(),
    cpps,
  };
}

/** O que fica guardado para a próxima operação com o mesmo nome (sem a data). */
export const modeloDoForm = ({ data: _, ...resto }: FormCpp) => ({ ...resto, operacao: resto.operacao.trim().toUpperCase() });
