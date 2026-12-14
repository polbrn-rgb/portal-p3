import { ehDataISO } from './datas';
import type { ModoEmail } from './modeloEmail';

// Numerador → categoria "Escoltas": dados da planilha "Escolta de Preso" (o motor grava a linha) e o e-mail de escolta.
// Rodízio: 1ª, 2ª, 3ª, 4ª e 6ª Cia PM. A Cia FT só entra quando a P/3 marca (escolta especial) e não mexe na vez das outras.

export const URL_PLANILHA_ESCOLTA =
  'https://docs.google.com/spreadsheets/d/1lkY8Y54BaWUivVsG_Brr8_1IrlxvURszsOExvEyDGXw/edit?gid=1502945355#gid=1502945355';

export const RODIZIO_ESCOLTA = ['1cia', '2cia', '3cia', '4cia', '6cia'] as const;
export type CiaEscolta = (typeof RODIZIO_ESCOLTA)[number] | 'ft';

/** Onde a planilha parou antes do portal (linha 0155: 1ª Cia PM). Vale só enquanto não existir config/escolta. */
export const ULTIMA_CIA_INICIAL: CiaEscolta = '1cia';

export type DadosEscolta = { nome: string; oficio: string; data: string; horario: string; ft: boolean };
export type Escolta = Omit<DadosEscolta, 'ft'> & { cia: CiaEscolta };
export type ErrosEscolta = Partial<Record<keyof DadosEscolta, string>>;

export const escoltaVazia = (): DadosEscolta => ({ nome: '', oficio: '', data: '', horario: '', ft: false });

/** A Cia seguinte à última do rodízio (a FT nunca é a "última"). */
export function proximaCia(ultima?: string): CiaEscolta {
  const i = RODIZIO_ESCOLTA.indexOf(ultima as (typeof RODIZIO_ESCOLTA)[number]);
  return RODIZIO_ESCOLTA[(i + 1) % RODIZIO_ESCOLTA.length];
}

export const ciaDaEscolta = (e: Pick<DadosEscolta, 'ft'>, ultima?: string): CiaEscolta => (e.ft ? 'ft' : proximaCia(ultima));

/** "2ª Cia PM" / "FT" (como a coluna DESTINO da planilha). */
export const nomeCiaEscolta = (cia: CiaEscolta): string => (cia === 'ft' ? 'FT' : `${cia[0]}ª Cia PM`);

export function validarEscolta(e: DadosEscolta): ErrosEscolta {
  const erros: ErrosEscolta = {};
  if (!e.nome.trim()) erros.nome = 'Informe o nome do interno.';
  if (!e.oficio.trim()) erros.oficio = 'Informe o nº do ofício.';
  if (!ehDataISO(e.data)) erros.data = 'Informe a data da escolta.';
  if (!e.horario.trim()) erros.horario = 'Informe o horário.';
  return erros;
}

export function montarEscolta(e: DadosEscolta, ultima?: string): Escolta {
  return { nome: e.nome.trim(), oficio: e.oficio.trim(), data: e.data, horario: e.horario.trim(), cia: ciaDaEscolta(e, ultima) };
}

/** Texto do e-mail de escolta (o {numero} vira o nº da mensagem). */
export function emailEscolta(cia: CiaEscolta, oficio: string) {
  return {
    ao: `Ao Sr. Cmt ${cia === 'ft' ? 'Cia FT' : `${cia[0]}ª Cia`}.`,
    corpo: 'Incumbiu-me o Sr. Cmt de enviar a V.S.ª o expediente anexo, para conhecimento e demais providências.',
    extra: { de: 'Ch Seç P/3', titulo: 'MENSAGEM', assunto: 'Solicitação de Escolta.', anexo: oficio.trim() ? `Ofício ${oficio.trim()}.` : '' },
  };
}

/**
 * Só o ofício escolhido vai no e-mail de escolta: troca o PDF anterior (outro ofício) pelo novo e, com o PDF em mãos,
 * deixa de encaminhar o e-mail que chegou (o motor juntaria todos os anexos dele). Anexos postos à mão continuam.
 */
export function soOficioEscolhido(arquivos: readonly File[], pdf: File | null, anterior?: File | null): { modo?: ModoEmail; gmailId?: undefined; arquivos?: File[] } {
  return pdf ? { modo: 'novo', gmailId: undefined, arquivos: [...arquivos.filter((f) => f !== anterior && f !== pdf), pdf] } : {};
}

/** Lê o ofício da Fundação Casa (textos do PDF, na ordem): interno(s), nº do ofício, data e hora da apresentação. */
export function dadosDoOficio(textos: readonly string[]): Partial<DadosEscolta> {
  const t = textos.map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const depois = (rotulo: RegExp, valor: RegExp) => {
    const i = t.findIndex((x) => rotulo.test(x));
    return i < 0 ? undefined : t.slice(i + 1, i + 4).find((x) => valor.test(x));
  };
  const r: Partial<DadosEscolta> = {};
  const oficio = t.map((x) => /^0*(\d{1,5})\/(?:\d{2})?(\d{2})$/.exec(x)).find(Boolean);
  if (oficio) r.oficio = `${oficio[1]}/${oficio[2]}`;
  const data = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(depois(/^Data$/i, /^\d{2}\/\d{2}\/\d{4}$/) ?? '');
  if (data) r.data = `${data[3]}-${data[2]}-${data[1]}`;
  const hora = depois(/^Hora$/i, /^\d{1,2}:\d{2}$/);
  if (hora) r.horario = hora.replace(':', 'h').padStart(5, '0');
  const i = t.findIndex((x) => /^Adolescente\(s\)/i.test(x));
  if (i >= 0) {
    const nomes = [];
    for (const x of t.slice(i + 1)) {
      if (!/^[A-ZÀ-Ý' ]+$/.test(x) || x.split(' ').length < 2) break;
      nomes.push(x);
    }
    if (nomes.length) r.nome = nomes.join(' / ');
  }
  return r;
}
