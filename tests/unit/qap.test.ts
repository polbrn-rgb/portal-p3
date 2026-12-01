import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, test } from 'vitest';
import { codigoDoMotor } from '../appsScript';
import { extrasDoTalao, itensZerados, rotuloNatureza, validarTalao, type Itens, type Talao } from '../../src/domain/producao';
import {
  avisosQap,
  compilarQap,
  EMAILS_QAP,
  erroEnvioQap,
  IDS_QAP,
  LINHAS_QAP,
  lerValoresQap,
  RELATOS_QAP,
  relatosPedidos,
  relatosVazios,
  situacaoDoDia,
  todasLancaram,
  valoresQapZerados,
  type LancamentoQap,
  type ValoresQap,
} from '../../src/domain/qap';

type Logica = {
  EMAILS_QAP: string[];
  QAP_SEPARADORES: number[];
  QAP_LINHAS_RELATO: number[];
  colunaBQap: (v: Record<string, number>) => (number | null)[];
  linhasOcorrenciasQap: (o: { linha: string[] }[]) => string[][];
  formulaTotalQap: (abas: string[], col: string, linha: number) => string;
  abaDoDiaQap: (dia: string) => string;
  modeloQapConfere: (a8: unknown, a80: unknown) => boolean;
};
const ctx: Record<string, unknown> = {};
runInNewContext(codigoDoMotor(), ctx);
const logica = ctx as unknown as Logica;

const lanc = (unidadeId: string, pelotao: string, itens: Partial<Itens>, taloes: Talao[] = []) => ({
  unidadeId: unidadeId as '1cia',
  pelotao: pelotao as 'pelA',
  data: '2026-11-20',
  turno: (pelotao === 'pelA' || pelotao === 'pelC' ? 'dia' : 'noite') as 'dia' | 'noite',
  itens: { ...itensZerados(), ...itens },
  taloes,
});
const qap = (id: string, unidadeId: string, v: Partial<ValoresQap>, relatos: Partial<ReturnType<typeof relatosVazios>> = {}): LancamentoQap => ({
  id,
  unidadeId: unidadeId as '1cia',
  data: '2026-11-20',
  valores: { ...valoresQapZerados(), ...v },
  relatos: { ...relatosVazios(), ...relatos },
});
const talao = (natureza: Talao['natureza'], extra: Partial<Talao> = {}): Talao => ({ numero: `T${Math.random()}`, bopc: 'B1', data: '2026-11-20', natureza, ...extra });

describe('QAP: compilação do dia', () => {
  test('soma as unidades e leva cada número para a linha certa da planilha', () => {
    const c = compilarQap(
      [
        lanc('1cia', 'pelA', { ocorrencias: 10, pessoasAbordadas: 40, carrosRemovidos: 1, motosRemovidas: 2, cicloRem: 1, ait: 3, ai: 2, flagrante: 2, maconhaKg: 0.25 }, [
          talao('trafico', { dp: '30º DP', bopm: 'X1', hora: '14:30' }),
          talao('embriaguez'),
        ]),
        lanc('2cia', 'pelB', { ocorrencias: 5, pessoasAbordadas: 2, maconhaKg: 0.5 }),
      ],
      [qap('1cia_2026-11-20_pelA', '1cia', { telefonemas: 3, efetivo: 20, dispPistola: 2, dispTaser: 1 }), qap('2cia_2026-11-20_pelB', '2cia', { efetivo: 15, dispRevolver: 1 })],
      rotuloNatureza,
    );
    expect(c.valores['8']).toBe(15);
    expect(c.valores['9']).toBe(3);
    expect(c.valores['10']).toBe(35);
    expect(c.valores['12']).toBe(42);
    expect(c.valores['23']).toBe(4); // carros + motos + ciclomotores removidos
    expect(c.valores['29']).toBe(1); // flagrante de embriaguez ao volante
    expect(c.valores['31']).toBe(5); // AIT + AI
    expect(c.valores['53']).toBe(2); // talões
    expect(c.valores['54']).toBe(2);
    expect(c.valores['61']).toBe(0.75);
    expect(c.valores['72']).toBe(3); // revólver + pistola; taser não é arma de fogo
    expect(c.ocorrencias).toEqual([
      ['Tráfico de drogas', '1ª CIA', '30º DP', 'X1', 'B1', '14:30', '20/11/2026', '8º BPM/M'],
      ['Embriaguez ao volante', '1ª CIA', '', '', 'B1', '', '20/11/2026', '8º BPM/M'],
    ]);
  });

  test('dia sem lançamento: tudo zero, sem relatos nem ocorrências', () => {
    const c = compilarQap([], [], rotuloNatureza);
    expect(Object.values(c.valores).every((v) => v === 0)).toBe(true);
    expect(Object.keys(c.valores)).toHaveLength(LINHAS_QAP.length);
    expect(c.textos).toEqual({});
    expect(c.ocorrencias).toEqual([]);
  });

  test('relatos: um por linha, com a Cia na frente, na ordem das unidades', () => {
    const c = compilarQap(
      [],
      [qap('2cia_x_pelA', '2cia', { partos: 1 }, { parto: 'BOPM 2; HOSP. TATUAPÉ' }), qap('1cia_x_pelA', '1cia', { partos: 1 }, { parto: ' BOPM 1 ' })],
      rotuloNatureza,
    );
    expect(c.textos).toEqual({ '74': 'PARTO REALIZADO POR PM - 1ª CIA: BOPM 1 | 2ª CIA: BOPM 2; HOSP. TATUAPÉ' });
  });

  test('as linhas do quadro batem com o motor: 8 a 72 sem os separadores, sem repetir', () => {
    const linhas = LINHAS_QAP.map((l) => l.linha);
    expect(new Set(linhas).size).toBe(linhas.length);
    const esperadas = Array.from({ length: 65 }, (_, i) => i + 8).filter((l) => !logica.QAP_SEPARADORES.includes(l));
    expect(linhas).toEqual(esperadas);
    expect(RELATOS_QAP.map((r) => r.linha)).toEqual([...logica.QAP_LINHAS_RELATO]);
  });
});

describe('QAP: quem lançou, avisos e envio', () => {
  test('Cia precisa do turno do dia e da noite; a FT, de um lançamento', () => {
    const s = situacaoDoDia([lanc('1cia', 'pelA', {}), lanc('ft', 'pelB', {}), lanc('2cia', 'pelA', {}), lanc('2cia', 'pelD', {})], '2026-11-20');
    const de = (u: string) => s.find((x) => x.unidadeId === u)!;
    expect(de('1cia')).toMatchObject({ faltaDia: false, faltaNoite: true, lancamentos: 1 });
    expect(de('2cia')).toMatchObject({ faltaDia: false, faltaNoite: false });
    expect(de('ft')).toMatchObject({ faltaDia: false, faltaNoite: false });
    expect(de('3cia')).toMatchObject({ faltaDia: true, faltaNoite: true, lancamentos: 0 });
    expect(todasLancaram(s)).toBe(false);
  });

  test('relato pedido quando o item tem valor; aviso se ficou em branco', () => {
    const v = { ...valoresQapZerados(), dispTaser: 1 };
    expect(relatosPedidos(v, relatosVazios())).toEqual(['taser']);
    expect(avisosQap(v, relatosVazios())).toContain('Houve disparo de taser: descreva no campo do relato.');
    expect(avisosQap(v, { ...relatosVazios(), taser: 'BOPM 1' })).toEqual([]);
  });

  test('lê do banco só inteiros não negativos (o resto vira 0)', () => {
    const v = lerValoresQap({ telefonemas: 3, efetivo: -1, partos: 'x', resgate: 1.5 });
    expect([v.telefonemas, v.efetivo, v.partos, v.resgate]).toEqual([3, 0, 0, 0]);
  });

  test('envio: dia já terminado, assunto, mensagem e números válidos', () => {
    const ok = { dia: '2026-11-20', assunto: 'QAP', corpo: 'Segue.', valores: { '8': 1 }, hoje: '2026-11-21' };
    expect(erroEnvioQap(ok)).toBe('');
    expect(erroEnvioQap({ ...ok, dia: '2026-11-21' })).toMatch(/já terminou/);
    expect(erroEnvioQap({ ...ok, corpo: '  ' })).toMatch(/mensagem/);
    expect(erroEnvioQap({ ...ok, assunto: '' })).toMatch(/assunto/);
    expect(erroEnvioQap({ ...ok, valores: { '8': NaN } })).toMatch(/inválido/);
  });

  test('talão: DP, BOPM e hora são opcionais; só gravados quando preenchidos', () => {
    const t: Talao = { numero: '1', bopc: '', data: '2026-11-20', natureza: 'roubo' };
    expect(extrasDoTalao(t)).toEqual({});
    expect(extrasDoTalao({ ...t, dp: ' 30º  DP ', bopm: 'ab 12', hora: '07:05' })).toEqual({ dp: '30º DP', bopm: 'AB12', hora: '07:05' });
    expect(extrasDoTalao({ ...t, hora: '25:00' })).toEqual({});
    expect(validarTalao({ ...t, hora: '25:00' }, [])).toMatch(/Hora/);
    expect(validarTalao({ ...t, bopm: 'a#b' }, [])).toMatch(/BOPM/);
    expect(validarTalao({ ...t, bopm: '123', hora: '23:59' }, [])).toBe('');
  });
});

describe('QAP no motor (Logica.gs) e nas regras', () => {
  test('mesmos e-mails no portal, no motor e nas regras do banco', () => {
    expect([...logica.EMAILS_QAP]).toEqual([...EMAILS_QAP]);
    const regras = readFileSync('firestore.rules', 'utf8');
    expect(regras).toContain(`e.para == [${EMAILS_QAP.map((e) => `'${e}'`).join(', ')}]`);
  });

  test('as regras conferem exatamente os itens do QAP e os relatos', () => {
    const regras = readFileSync('firestore.rules', 'utf8');
    expect(regras).toContain(`v.keys().hasOnly([${IDS_QAP.map((i) => `'${i}'`).join(', ')}])`);
    for (const id of IDS_QAP) expect(regras).toContain(`qtdProducao(v.get('${id}', 0))`);
    expect(regras).toContain(`r.keys().hasOnly([${RELATOS_QAP.map((r) => `'${r.id}'`).join(', ')}])`);
  });

  test('coluna B: 65 linhas, separador e número inválido ficam como estão', () => {
    const b = logica.colunaBQap({ '8': 225, '17': 9, '9': -1, '59': 0.25 });
    expect(b).toHaveLength(65);
    expect(b[0]).toBe(225);
    expect(b[1]).toBeNull();
    expect(b[17 - 8]).toBeNull();
    expect(b[59 - 8]).toBe(0.25);
    expect(b[10 - 8]).toBeNull();
  });

  test('ocorrências: colunas A a I (B vazia), aba do dia, fórmula do Total e conferência do modelo', () => {
    const c = compilarQap([lanc('1cia', 'pelA', {}, [talao('roubo', { dp: '10º DP' })])], [], rotuloNatureza);
    expect(logica.linhasOcorrenciasQap(c.ocorrencias.map((linha) => ({ linha })))).toEqual([
      ['Roubo', '', '1ª CIA', '10º DP', '', 'B1', '', '20/11/2026', '8º BPM/M'],
    ]);
    expect(logica.abaDoDiaQap('2026-11-05')).toBe('05');
    expect(logica.formulaTotalQap(['01', '02'], 'B', 8)).toBe("=SUM('01'!B8,'02'!B8)");
    expect(logica.modeloQapConfere('Quantidade de ocorrências atendidas', 'Ocorrências/Indiciado/Sindicado')).toBe(true);
    expect(logica.modeloQapConfere('Busca pessoal', 'Ocorrências/Indiciado/Sindicado')).toBe(false);
  });
});
