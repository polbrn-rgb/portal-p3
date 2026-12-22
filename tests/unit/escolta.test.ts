import { deflateSync } from 'node:zlib';
import { runInNewContext } from 'node:vm';
import { describe, expect, test } from 'vitest';
import { codigoDoMotor } from '../appsScript';
import { ciaDaEscolta, dadosDoOficio, emailEscolta, escoltaVazia, montarEscolta, nomeCiaEscolta, proximaCia, soOficioEscolhido, validarEscolta } from '../../src/domain/escolta';
import { montarHtmlEmail } from '../../src/domain/email';
import { textosDoPdf } from '../../src/lib/textoPdf';

describe('rodízio das escoltas', () => {
  test('1ª, 2ª, 3ª, 4ª, 6ª e volta; sem nada salvo começa pela 1ª', () => {
    expect(['1cia', '2cia', '3cia', '4cia', '6cia'].map(proximaCia)).toEqual(['2cia', '3cia', '4cia', '6cia', '1cia']);
    expect(proximaCia(undefined)).toBe('1cia');
  });

  test('a FT só entra marcada e não muda a vez das Cias', () => {
    expect(ciaDaEscolta({ ft: true }, '1cia')).toBe('ft');
    expect(ciaDaEscolta({ ft: false }, '1cia')).toBe('2cia');
    expect(nomeCiaEscolta('ft')).toBe('FT');
    expect(nomeCiaEscolta('6cia')).toBe('6ª Cia PM');
  });

  test('campos obrigatórios e montagem', () => {
    expect(Object.keys(validarEscolta(escoltaVazia())).sort()).toEqual(['data', 'horario', 'nome', 'oficio']);
    const e = { nome: ' FULANO DE TAL ', oficio: '798/26', data: '2026-12-11', horario: '07h30', ft: false };
    expect(validarEscolta(e)).toEqual({});
    expect(montarEscolta(e, '2cia')).toEqual({ nome: 'FULANO DE TAL', oficio: '798/26', data: '2026-12-11', horario: '07h30', cia: '3cia' });
  });
});

describe('ofício da Fundação Casa', () => {
  const textos = ['00798/2026', 'Data', '11/12/2026', 'Hora', '07:30', '00775/2026', 'Adolescente(s)', 'FULANO DA SILVA', 'CICLANO SOUZA', '4'];

  test('lê nº do ofício, data, hora e os internos', () => {
    expect(dadosDoOficio(textos)).toEqual({ oficio: '798/26', data: '2026-12-11', horario: '07h30', nome: 'FULANO DA SILVA / CICLANO SOUZA' });
  });

  test('sem nada reconhecível não inventa', () => {
    expect(dadosDoOficio(['qualquer coisa'])).toEqual({});
  });

  test('tira os textos de um PDF compactado (Tj, TJ e parênteses escapados)', async () => {
    const conteudo = 'BT (00798/2026) Tj ET BT (Adolescente\\(s\\)) Tj ET BT [(FULANO) -20 ( DA SILVA)] TJ ET';
    const pdf = Buffer.concat([Buffer.from('%PDF-1.3\r\n1 0 obj << /Filter /FlateDecode >> stream\r\n'), deflateSync(conteudo), Buffer.from('\r\nendstream endobj')]);
    const t = await textosDoPdf(new Blob([pdf]));
    expect(t).toEqual(['00798/2026', 'Adolescente(s)', 'FULANO DA SILVA']);
    expect(dadosDoOficio(t)).toMatchObject({ oficio: '798/26', nome: 'FULANO DA SILVA' });
  });
});

describe('e-mail de escolta', () => {
  test('Ao da Cia, assunto e linha do anexo', () => {
    const e = emailEscolta('3cia', '820/26');
    expect(e.ao).toBe('Ao Sr. Cmt 3ª Cia.');
    expect(emailEscolta('ft', '').ao).toBe('Ao Sr. Cmt Cia FT.');
    expect(emailEscolta('ft', '').extra.anexo).toBe('');
    const html = montarHtmlEmail({ data: '2026-12-09', numeroMensagem: '8BPMM-2213/03/26', ao: e.ao, corpo: e.corpo, ...e.extra, assunto: e.extra.assunto }, { chefe: '', transmissor: '' });
    expect(html).toContain('MENSAGEM Nº 8BPMM-2213/03/26');
    expect(html).toContain('Do Ch Seç P/3');
    expect(html).toContain('Assunto: Solicitação de Escolta.</p><p style="margin:0;text-align:left;margin-bottom:16px;">Anexo: Ofício 820/26.');
    expect(html).toContain('SOLICITAÇÃO DE CONFIRMAÇÃO DE RECEBIMENTO');
  });
});

describe('e-mail de escolta: só o ofício escolhido vai anexo', () => {
  const pdf = (n: string) => new File(['%PDF'], n, { type: 'application/pdf' });
  const [of1, of2, extra] = [pdf('of1.pdf'), pdf('of2.pdf'), pdf('extra.pdf')];

  test('com o PDF escolhido não encaminha o e-mail que chegou (iria com todos os ofícios)', () => {
    expect(soOficioEscolhido([], of1)).toEqual({ modo: 'novo', gmailId: undefined, arquivos: [of1] });
  });

  test('trocar de ofício troca o anexo (não acumula) e mantém o que foi posto à mão', () => {
    expect(soOficioEscolhido([extra, of1], of2, of1).arquivos).toEqual([extra, of2]);
    expect(soOficioEscolhido([of1], of1, of1).arquivos).toEqual([of1]);
  });

  test('sem PDF (não deu para ler) não muda nada: segue encaminhando o original', () => {
    expect(soOficioEscolhido([extra], null, of1)).toEqual({});
  });
});

describe('motor: linha na planilha Escolta de Preso', () => {
  const ctx: Record<string, unknown> = {};
  runInNewContext(codigoDoMotor(), ctx);
  const m = ctx as {
    linhaDaEscolta: (v: unknown[][], d: Record<string, unknown>) => number;
    valoresDaEscolta: (d: Record<string, unknown>, controle: unknown, i: number) => unknown[];
    numeroDaEscolta: (d: Record<string, unknown>) => string;
  };
  const vazia = (c: string) => [c, 'ESCOLTA DE PRESO', '', '', '', '', '', '', ''];
  const cheia = (c: string, resp: string) => [c, 'ESCOLTA DE PRESO', 'X', '1/26', new Date(2026, 11, 4), '7h', '1ª Cia PM', 'd', resp];

  test('segue de onde parou (linha meio preenchida conta) e não duplica a mesma demanda', () => {
    const d = (numero: number) => ({ numero, escolta: { nome: 'X', data: '2026-12-04' } });
    const v = [cheia('0001', 'Haffner - 2200'), ['0002', 'ESCOLTA DE PRESO', '', '182/26', '', '', '', '', ''], vazia('0003'), vazia('0004')];
    expect(m.linhaDaEscolta(v, d(2213))).toBe(2);
    expect(m.linhaDaEscolta([...v.slice(0, 2), cheia('0003', 'Haffner - 2213')], d(2213))).toBe(2);
    expect(m.linhaDaEscolta([cheia('0001', '2213')], d(2213))).toBe(0); // sem responsável: só o número
    expect(m.linhaDaEscolta([], d(1))).toBe(0);
  });

  test('2027: mesmo nº em outro tipo de saída vai para outra linha (não apaga a escolta anterior)', () => {
    const d = (tipo: string, nome: string, data = '2027-01-06') => ({
      numeroDocumento: `${tipo} 8BPMM-001/03/27`, dataEntrada: '2027-01-05', responsavel: 'Cb Haffner', escolta: { nome, oficio: '1/27', data, horario: '8h', cia: '2cia' },
    });
    const v = [m.valoresDaEscolta(d('MSG ELETRÔNICA', 'FULANO'), '', 0)];
    expect(m.linhaDaEscolta(v, d('OFÍCIO', 'CICLANO'))).toBe(1);
    expect(m.linhaDaEscolta(v, d('OFÍCIO', 'FULANO', '2027-01-09'))).toBe(1);
    expect(m.linhaDaEscolta(v, d('MSG ELETRÔNICA', 'FULANO'))).toBe(0);
  });

  test('valores das colunas A a I', () => {
    const d = { numero: 2213, dataEntrada: '2026-11-30', responsavel: 'Cb Haffner', escolta: { nome: 'FULANO', oficio: '820/26', data: '2026-12-04', horario: '15h00', cia: '3cia' } };
    const [a, b, c, dOf, data, hora, destino, envio, resp] = m.valoresDaEscolta(d, '', 155);
    expect([a, b, c, dOf, hora, destino, resp]).toEqual(['0156', 'ESCOLTA DE PRESO', 'FULANO', '820/26', '15h00', '3ª Cia PM', 'Haffner - 2213']);
    expect([(data as Date).getDate(), (envio as Date).getMonth()]).toEqual([4, 10]);
    const ft = m.valoresDaEscolta({ ...d, responsavel: '', escolta: { ...d.escolta, cia: 'ft' } }, '0156', 0);
    expect([ft[0], ft[6], ft[8]]).toEqual(['0156', 'FT', '2213']);
    expect(m.numeroDaEscolta({ numero: 5, numeroDocumento: 'MSG ELETRÔNICA 8BPMM-001/03/27' })).toBe('001');
  });
});
