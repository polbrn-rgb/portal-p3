import { describe, expect, test } from 'vitest';
import { abasDoBackupCia, nomeBackupCia } from '../../src/domain/backupCia';
import { demandaCiaVazia, type DemandaCia } from '../../src/domain/numeradorCia';
import { itensZerados, type Producao } from '../../src/domain/producao';
import type { UnidadeId } from '../../src/domain/unidades';

function demanda(unidadeId: UnidadeId, ano: number, sequencia: number, extra: Partial<DemandaCia> = {}): DemandaCia {
  return {
    ...demandaCiaVazia('2026-11-10'),
    id: `${unidadeId}_${ano}_OFICIO_${sequencia}`,
    unidadeId,
    ano,
    sequencia,
    saida: `Assunto ${sequencia}`,
    numeroDocumento: `OFÍCIO 8BPMM-${String(sequencia).padStart(3, '0')}/103/${String(ano).slice(2)}`,
    status: 'em_aberto',
    agendaId: '',
    criadoPor: 'Sgt Silva',
    ...extra,
  };
}

function lanc(unidadeId: UnidadeId, data: string, extra: Partial<Producao> = {}): Producao {
  return {
    id: `${unidadeId}_${data}_pelA`,
    unidadeId,
    data,
    mes: data.slice(0, 7),
    pelotao: 'pelA',
    itens: { ...itensZerados(), abordagens: 3 },
    taloes: [],
    lancadoPor: 'Cb Souza',
    lancadoEm: null,
    atualizadoPor: 'Cb Souza',
    atualizadoEm: null,
    ...extra,
  } as Producao;
}

describe('backup da Cia (numerador + produção)', () => {
  const demandas = [
    demanda('1cia', 2027, 2, { status: 'concluida', prazo: '2027-01-20' }),
    demanda('2cia', 2026, 9),
    demanda('1cia', 2026, 7, { origem: 'Ordem Verbal', quemOrdenou: 'Cap Lima' }),
    demanda('1cia', 2027, 1),
  ];
  const producao = [lanc('1cia', '2026-12-02'), lanc('2cia', '2026-11-05'), lanc('1cia', '2026-11-03')];
  const abas = abasDoBackupCia('1cia', demandas, producao);

  test('tem o numerador e a produção de todo o período, sem os totais de um mês só', () => {
    expect(abas.map((a) => a.nome)).toEqual(['Numerador', 'Produção - Lançamentos', 'Produção - Por dia', 'Produção - Flagrantes']);
    // nome de aba do Excel: até 31 caracteres
    for (const a of abas) expect(a.nome.length).toBeLessThanOrEqual(31);
  });

  test('numerador só da própria Cia, em ordem de número, com os campos preenchidos', () => {
    const [cab, ...linhas] = abas[0].linhas;
    expect(cab[0]).toBe('Nº do documento');
    expect(linhas.map((l) => l[0])).toEqual(['OFÍCIO 8BPMM-007/103/26', 'OFÍCIO 8BPMM-001/103/27', 'OFÍCIO 8BPMM-002/103/27']);
    expect(linhas[0][cab.indexOf('Quem deu a ordem')]).toBe('Cap Lima');
    expect(linhas[2][cab.indexOf('Situação')]).toBe('Concluída');
    expect(linhas[2][cab.indexOf('Prazo')]).toBe('20/01/2027');
  });

  test('produção só da própria Cia, de vários meses, do dia mais antigo ao mais novo', () => {
    const [cab, ...linhas] = abas[1].linhas;
    expect(linhas.map((l) => [l[0], l[2]])).toEqual([
      ['03/11/2026', '1ª CIA'],
      ['02/12/2026', '1ª CIA'],
    ]);
    expect(cab).toContain('Lançado por');
  });

  test('Cia sem nada lançado ainda gera o arquivo, só com os cabeçalhos', () => {
    const vazias = abasDoBackupCia('ft', [], []);
    expect(vazias.every((a) => a.linhas.length === 1)).toBe(true);
  });

  test('nome do arquivo com a sigla da Cia e a data', () => {
    expect(nomeBackupCia('1cia', '2026-12-01')).toBe('Backup 1ª CIA 2026-12-01.xlsx');
    expect(nomeBackupCia('ft', '2026-12-01')).toBe('Backup CIA FT 2026-12-01.xlsx');
  });
});
