import { diasEntre, ehDataISO, somarDias } from './datas';

// Operações → Mapa Força: o que a P/3 lança no SICOORDOP (Mapa Força → Inserção), preenchido uma vez para vários dias.
// Cada dia usa o padrão, menos os dias marcados como diferentes. O lançamento copiado já leva os campos com os nomes
// do formulário do SICOORDOP (mf/insere.php e mf/insere_local.php); o favorito só envia.

/** Lista de operações do SICOORDOP (copiada em 14/12/2026). Operação nova lá: acrescente aqui. */
export const OPERACOES_SICOORDOP = (
  'ELEICAO|SERVIR E PROTEGER|ADAGA|ANIVERSARIO-DO-CPAMB|APOIO A OUTRAS OPM|AUTODROMO-DE-INTERLAGOS|BARRETOS|' +
  'BLOQUEIO|CAMINHAO|CAVALO DE ACO|COMBATE-AO-TRAFICO-|COMPRAS-M-1|DEMARCACAO-DE-TERRAS-INDIGENAS-|' +
  'DIGNIDADE|ENEM|ESCOLA SEGURA|ESCOLTA DE PRESOS|ESCOLTA DE VALORES|' +
  'ESCOLTA E/OU PROTECAO DE AUTORIDADES E/OU PUBLICO|ESTAGIO OPERACIONAL CFSD|FERIADO|' +
  'FERIADOS-E-COMPRAS-FINAL-DE-ANO|FIM-DA-LINHA|FISCALIZACAO-DE-CICLOMOTOR|FORMULA 1|FUTEBOL|IMPACTO|' +
  'IMPACTO-ADEGA|IMPACTO-ATLANTICO|IMPACTO-ATLANTICO-FERROVIARIO|IMPACTO-CANIL-INTEGRADO|IMPACTO-LETALIDADE|' +
  'IMPACTO-METROPOLITANO-GRANDE-ABC|MANIFESTACOES|MATRICIAL-FORCA-TATICA|MECS|MEGA-CAVALO-DE-ACO|NOVA LUZ|' +
  'ODS|ODSI|OP-TESTE-COORDOP|OPERACAO PROGRAMA SILENCIO URBANO PSIU|OPERACAO-ALGAE|OPERACAO-ATOMO|' +
  'OPERACAO-BATALHAO-ACADEMICO|OPERACAO-BATALHAO-ESCOLA|OPERACAO-BRAVO|OPERACAO-DE-GRANDE-ENVERGADURA|' +
  'OPERACAO-DE-GRANDE-ENVERGADURA-PARA-RESTAURACAO-DA-ORDEM-PUBLICA|' +
  'OPERACAO-EM-COMUNIDADES-VULNERAVEIS-PARA-RESTAURACAO-DA-ORDEM-PUBLICA|OPERACAO-FORCA-TOTAL|' +
  'OPERACAO-GRANDE-ENVERGADURA-CPI-7|OPERACAO-GUARDIOES-RODOVIARIOS|OPERACAO-HUMANITARIA|' +
  'OPERACAO-IMPACTO-MERCADO-OCULTO|OPERACAO-IMPACTO-PARQUES|OPERACAO-NACIONAL-LIBERTAS|OPERACAO-PIRACEMA|' +
  'OPERACAO-POR-DO-SOL|OPERACAO-PRO-CARGA-|OPERACAO-SAO-PAULO-EXPO|OPERACAO-TESTE---COORDOP|PARAISOPOLIS|' +
  'PAZ E PROTECAO|PND|POLICIAMENTO AMBIENTAL|POLICIAMENTO OSTENSIVO DE TRANSITO|' +
  'POLICIAMENTO-AMBIENTAL-RURAL|PREVENCAO-CRIMINAL|PRONTA-RESPOSTA|PROVAO-PAULISTA-SERIADO|QUEBRA-VIDRO|' +
  'REINTEGRACAO DE POSSE|REVISTA FUNDACAO CASA|ROMEIROS|ROUBO-E-FURTO-DE-MOTOCICLETAS|SATURACAO|' +
  'THE-TOWN-2025|TRANSPORTE DE PASSAGEIROS|VERAO|VERAO-PERMANENTE|VISIBILIDADE'
).split('|');

export const BATALHAO_SICOORDOP = '8.BPM/M';
/** [valor no SICOORDOP, rótulo]: 1.CIA / 1ª Cia, 1.GP / 1ª GP, 1.Pel / 1ª Pel. */
const ord = (n: number, valor: string, rotulo: string) => Array.from({ length: n }, (_, i) => [`${i + 1}.${valor}`, `${i + 1}ª ${rotulo}`] as const);
export const CIAS_SICOORDOP: readonly (readonly [string, string])[] = [['N/A', 'N/A'], ...ord(7, 'CIA', 'Cia'), ['CIA FT', 'Cia FT']];
export const GPS_SICOORDOP: readonly (readonly [string, string])[] = [['N/A', 'N/A'], ...ord(7, 'GP', 'GP'), ...ord(7, 'Pel', 'Pel')];

/** [campo do SICOORDOP, rótulo]. Os 12 primeiros são o efetivo (o SICOORDOP compara com as COP). */
export const GRUPOS_MAPA = [
  { titulo: 'Oficiais', itens: [['cel', 'CEL PM'], ['tcel', 'TEN CEL PM'], ['maj', 'MAJ PM'], ['cap', 'CAP PM'], ['ten', 'TEN PM'], ['asp', 'ASP OF PM']] },
  { titulo: 'Praças / Alunos', itens: [['sgt', 'SUBTEN/SGT PM'], ['cbsd', 'CB/SD PM'], ['alof', 'AL OF PM'], ['alcsta', 'AL CSTA PM'], ['alsgt', 'AL SGT PM'], ['alsd', 'AL SD PM']] },
  {
    titulo: 'Meios utilizados',
    itens: [['vtr4', 'VTR 4 RODAS LEVE'], ['vtr2', 'VTR 2 RODAS (MOTO)'], ['ft', 'VTR FT/ROTA/TOR'], ['bcm', 'BCM'], ['bus', 'ÔNIBUS/CENTURION/GUARDIÃO'], ['cam', 'CAMINHÃO/GUINCHO'], ['vant', 'UAS (DRONE)'], ['bike', 'BIKE'], ['quadri', 'QUADRICICLO'], ['barco', 'EMBARCAÇÃO'], ['aero', 'AERONAVE'], ['caes', 'CÃES'], ['cav', 'CAVALOS']],
  },
] as const;
const CAMPOS_QTD = GRUPOS_MAPA.flatMap((g) => g.itens.map(([c]) => c));
const CAMPOS_EFETIVO = CAMPOS_QTD.slice(0, 12);

/** Até um mês por lançamento. */
export const MAX_DIAS_MAPA = 31;

/** Quantidades como digitadas ('' = em branco), pelo nome do campo no SICOORDOP; locais: um logradouro por linha. */
export type DadosMapa = {
  operacao: string;
  cia: string;
  gp: string;
  municipio: string;
  inicio: string;
  termino: string;
  qtd: Record<string, string>;
  cop: boolean;
  qtdCop: string;
  motivoCop: string;
  obsCop: string;
  locais: string;
};
export type ErrosMapa = Partial<Record<'operacao' | 'municipio' | 'horario' | 'qtd' | 'qtdCop' | 'motivoCop' | 'obsCop' | 'locais', string>>;
export type Lancamento = { de: string; ate: string; padrao: DadosMapa; diferentes: Record<string, DadosMapa> };
/** Um dia como o favorito envia: os campos de mf/insere.php e cada local de mf/insere_local.php. */
export type DiaSicoordop = { data: string; campos: Record<string, string>; locais: Record<'logradouro' | 'd1' | 'h1' | 'd2' | 'h2', string>[] };

export const mapaVazio = (): DadosMapa => ({
  operacao: '', cia: 'N/A', gp: 'N/A', municipio: 'SAO PAULO', inicio: '00:00', termino: '23:59', qtd: {}, cop: true, qtdCop: '', motivoCop: '', obsCop: '', locais: '',
});

const ehHora = (h: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(h);

/** O SICOORDOP não grava acento, Ç, ponto nem caractere especial (vale para o logradouro e os textos). */
export const semEspeciais = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

export const locaisDe = (d: Pick<DadosMapa, 'locais'>) => d.locais.split('\n').map(semEspeciais).filter(Boolean);

/** Efetivo (oficiais + praças): o SICOORDOP pede observação quando usou menos COP do que isso. */
export const efetivoDe = (d: Pick<DadosMapa, 'qtd'>) => CAMPOS_EFETIVO.reduce((s, c) => s + (Number(d.qtd[c]) || 0), 0);
export const pedeObsCop = (d: DadosMapa) => /^\d+$/.test(d.qtdCop.trim()) && Number(d.qtdCop) < efetivoDe(d);

export function validarMapa(d: DadosMapa): ErrosMapa {
  const e: ErrosMapa = {};
  if (!OPERACOES_SICOORDOP.includes(d.operacao)) e.operacao = 'Escolha a operação.';
  if (!semEspeciais(d.municipio)) e.municipio = 'Informe o município.';
  if (!ehHora(d.inicio) || !ehHora(d.termino) || d.inicio >= d.termino) e.horario = 'Horário inválido: o término precisa ser depois do início, no mesmo dia.';
  if (!Object.values(d.qtd).every((v) => /^\d{0,4}$/.test(v.trim()))) e.qtd = 'As quantidades são números inteiros de até 4 dígitos (ou em branco).';
  if (!/^\d{1,3}$/.test(d.qtdCop.trim())) e.qtdCop = 'Informe quantas COP foram usadas (0 a 999).';
  if (!d.cop && !semEspeciais(d.motivoCop)) e.motivoCop = 'Sem COP: informe o motivo.';
  if (pedeObsCop(d) && !semEspeciais(d.obsCop)) e.obsCop = `Menos COP que o efetivo (${efetivoDe(d)}): explique na observação.`;
  if (!locaisDe(d).length) e.locais = 'Informe ao menos um local.';
  return e;
}

/** Dias do período, em ordem ([] se o período for inválido). */
export function diasDoPeriodo(de: string, ate: string): string[] {
  if (!ehDataISO(de) || !ehDataISO(ate) || ate < de) return [];
  return Array.from({ length: Math.min(diasEntre(de, ate) + 1, MAX_DIAS_MAPA + 1) }, (_, i) => somarDias(de, i));
}

export function erroDoPeriodo(de: string, ate: string): string {
  const n = diasDoPeriodo(de, ate).length;
  if (!n) return 'Escolha a data inicial e a final (a final não pode ser antes da inicial).';
  return n > MAX_DIAS_MAPA ? `No máximo ${MAX_DIAS_MAPA} dias por lançamento.` : '';
}

/** Os dados de um dia: os dele, se foi marcado como diferente, ou o padrão. */
export const dadosDoDia = (l: Lancamento, data: string) => l.diferentes[data] ?? l.padrao;

/** Dias (do período) com algum erro, para avisar antes de copiar. */
export const diasComErro = (l: Lancamento) => diasDoPeriodo(l.de, l.ate).filter((d) => Object.keys(validarMapa(dadosDoDia(l, d))).length > 0);

/** O que o favorito envia ao SICOORDOP, dia por dia (os mesmos campos que o formulário dele manda). */
export function montarLancamento(l: Lancamento): DiaSicoordop[] {
  return diasDoPeriodo(l.de, l.ate).map((data) => {
    const d = dadosDoDia(l, data);
    const campos = {
      batalhao: BATALHAO_SICOORDOP, subunidade1: d.cia, subunidade2: d.gp, operacao: d.operacao, cidade: semEspeciais(d.municipio),
      dt_inicio: data, hr_inicio: d.inicio, dt_fim: data, hr_fim: d.termino,
      ...Object.fromEntries(CAMPOS_QTD.map((c) => [c, (d.qtd[c] ?? '').trim()])),
      cop_camera: d.cop ? 'SIM' : 'NAO', cop_motivo: d.cop ? '' : semEspeciais(d.motivoCop), cop_qtd: String(Number(d.qtdCop)),
      cop_obs: pedeObsCop(d) ? semEspeciais(d.obsCop) : '', "b'": 'Enviar',
    };
    return { data, campos, locais: locaisDe(d).map((logradouro) => ({ logradouro, d1: data, h1: d.inicio, d2: data, h2: d.termino })) };
  });
}

export const textoDoLancamento = (l: Lancamento) => JSON.stringify({ mapaForca: 1, dias: montarLancamento(l) });

/** Chave da operação nos envios de números (o motor grava "envios.CHAVE": só letra, número e _). */
export const chaveMapa = (operacao: string) => operacao.replace(/[^A-Z0-9]+/g, '_');

/** O que o favorito mostra ("✅ 01/12/2026: mapa nº 21628170") -> { '2026-12-01': '21628170' }. Linhas com ❌ ficam fora. */
export const numerosDoLog = (texto: string): Record<string, string> =>
  Object.fromEntries(
    [...texto.matchAll(/^(.*?)(\d{2})\/(\d{2})\/(\d{4})\D+?(\d+)/gm)].filter((m) => !m[1].includes('❌')).map((m) => [`${m[4]}-${m[3]}-${m[2]}`, m[5]]),
  );

/** Erro do envio dos números para a planilha de resultado (só Planilhas Google: .xlsx o motor não consegue escrever). */
export function erroEnvioNumeros(link: string | null, numeros: Record<string, string>): string {
  if (!link) return 'Cole o link da planilha de resultado.';
  if (!link.startsWith('https://docs.google.com/spreadsheets/')) return 'Arquivo .xlsx não recebe os números: no Drive, abra e use Arquivo → Salvar como Planilhas Google.';
  return Object.keys(numeros).length ? '' : 'Cole o resultado do favorito (as linhas com ✅ e o nº do mapa).';
}
