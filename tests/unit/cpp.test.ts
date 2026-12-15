import { runInNewContext } from 'node:vm';
import { describe, expect, test } from 'vitest';
import { codigoDoMotor } from '../appsScript';
import {
  analisarPontos,
  concomitancias,
  cppsDoTexto,
  formCppVazio,
  gerarCpps,
  montarPedidoCpp,
  nomePastaCpp,
  validarCpp,
  type Cpp,
  type FormCpp,
} from '../../src/domain/cpp';

// Listas da planilha "Gerador de CPP Grande Envergadura" (aba Listas) usada antes do portal.
const AISPS = [
  'Av. Gabriela Mistral; Av Dr Assis Ribeiro; Av. Dr. Salomão Vasconcelos; Av. Cangaiba; Av Gov. Carvalho Pinto',
  'Av. Gabriela Mistral; Av Dr Assis Ribeiro; Av. Dr. Salomão Vasconcelos; Av. Cangaiba; Av Gov. Carvalho Pinto',
  'Av. Gov. Carvalho Pinto; Av. Penha de França; R. Dr. João Ribeiro; Av. Amador Bueno; R. Cel Meireles',
  'Av. Cangaiba; R. São Florêncio; Av. Gov. Carvalho Pinto; Av. Gabriela Mistral; Av Dr Assis Ribeiro',
  'Av. Cangaiba; Av Penha de França; Av. Amador Bueno da Veiga; R. Mercedes Lopes; Av. Gov Carvalho Pinto',
  'Av. Padre Olivetanos; R. Alvinopolis; R. Mirandinha; Av. Amador Bueno da Veiga',
  'R. Alvinopolis; R. Mirandinha; Av. Amador Bueno da Veiga; R. Maria Carlota',
  'R. Cel Rodovalho; R. Dr. João Ribeiro; Av. Amador Bueno da Veiga; Av. Padre Olivetanos;',
];
const PES = [
  'Av. Gabriela Mistral x Av Dr Assis Ribeiro',
  'Av Dr Assis Ribeiro x Av. Doutor Salomão Vasconcelos',
  'Av Governador Carvalho Pinto x Av. Cangaiba',
  'Av. Cangaiba x R. São Florêncio',
  'R. Lourdes x Av. Penha de França',
  'Av. Padre Olivetanos x Av. Amador Bueno da Veiga',
  'R. Alvinopolis x R. Maria Carlota',
  'R. Guaiauna x R. Cel Rodovalho',
];

const bravo = (parte: Partial<FormCpp> = {}): FormCpp => ({
  ...formCppVazio(),
  operacao: 'Operação Bravo 8 BPM/M',
  data: '2026-12-20',
  localRevista: 'RUA VILELA, 331',
  qtdCpps: '24',
  aisps: AISPS.join('\n'),
  pes: PES.join('\n') + '\n\n',
  ...parte,
});

const gerar = (f: FormCpp) => {
  expect(validarCpp(f)).toEqual({});
  return gerarCpps(f);
};

/** Toda linha começa onde a anterior terminou e o total fecha com as horas da operação. */
function conferirHorarios(cpps: Cpp[], f: FormCpp) {
  for (const c of cpps) {
    expect(c.linhas.reduce((s, l) => s + l.dur, 0)).toBe(Number(f.horas) * 60);
    expect(c.linhas[0].inicio).toBe(f.inicio);
    c.linhas.slice(1).forEach((l, i) => expect(l.inicio).toBe(c.linhas[i].fim));
    expect(c.linhas.every((l) => l.dur > 0)).toBe(true);
    // Nunca duas saturações seguidas (o que sobra é uma linha só).
    c.linhas.slice(1).forEach((l, i) => expect(l.atividade === 'Saturação' && c.linhas[i].atividade === 'Saturação').toBe(false));
  }
}

describe('Gerador CPP', () => {
  test('o CPP 1 sai igual ao da planilha antiga e os 24 não se encontram em nenhum PE', () => {
    const f = bravo();
    const cpps = gerar(f);
    expect(cpps).toHaveLength(24);
    expect(cpps[0].linhas.map((l) => [l.atividade, l.dur, l.inicio, l.fim, l.local])).toEqual([
      ['Revista', 40, '15:00', '15:40', 'RUA VILELA, 331'],
      ['Deslocamento', 20, '15:40', '16:00', 'Deslocamento para patrulhamento'],
      ['PE', 20, '16:00', '16:20', PES[0]],
      ['Saturação', 40, '16:20', '17:00', AISPS[0]],
      ['PE', 20, '17:00', '17:20', PES[1]],
      ['Saturação', 40, '17:20', '18:00', AISPS[1]],
      ['PE', 20, '18:00', '18:20', PES[2]],
      ['Saturação', 40, '18:20', '19:00', AISPS[2]],
      ['PE', 20, '19:00', '19:20', PES[3]],
      ['Saturação', 40, '19:20', '20:00', AISPS[3]],
      ['PE', 20, '20:00', '20:20', PES[4]],
      ['Saturação', 40, '20:20', '21:00', AISPS[4]],
      ['PE', 20, '21:00', '21:20', PES[5]],
      ['Saturação', 40, '21:20', '22:00', AISPS[5]],
      ['PE', 20, '22:00', '22:20', PES[6]],
      ['Saturação', 20, '22:20', '22:40', AISPS[6]],
      ['Encerramento', 20, '22:40', '23:00', 'Mediante Ordem'],
    ]);
    // 2ª onda (CPP 9): patrulha 20 min e para quando a 1ª sai do PE.
    expect(cpps[8].linhas.slice(2, 4).map((l) => [l.atividade, l.inicio, l.fim])).toEqual([
      ['Saturação', '16:00', '16:20'],
      ['PE', '16:20', '16:40'],
    ]);
    expect(concomitancias(cpps)).toEqual([]);
    conferirHorarios(cpps, f);
  });

  test('faltando ponto: mostra as opções; ajustar zera a concomitância, manter avisa onde bate', () => {
    expect(analisarPontos(bravo())).toMatchObject({ cabe: true, ondas: 3, maxOndas: 3, capacidade: 24 });
    const a = analisarPontos(bravo({ qtdCpps: '30' }));
    expect(a).toMatchObject({ cabe: false, ondas: 4, satSemChoque: 60, faltamPes: 2 });

    const ajustado = gerar(bravo({ qtdCpps: '30', seFaltarPonto: 'ajustar' }));
    expect(ajustado[0].linhas[3]).toMatchObject({ atividade: 'Saturação', dur: 60 });
    expect(concomitancias(ajustado)).toEqual([]);

    const mantido = gerar(bravo({ qtdCpps: '30', seFaltarPonto: 'manter' }));
    expect(mantido[0].linhas[3]).toMatchObject({ atividade: 'Saturação', dur: 40 });
    expect(concomitancias(mantido).length).toBeGreaterThan(0);
    expect(concomitancias(mantido)[0]).toMatchObject({ local: PES[0], cpps: [1, 25] });

    // Com 2 PEs a mais cabe sem mudar os tempos.
    expect(concomitancias(gerar(bravo({ qtdCpps: '30', seFaltarPonto: 'manter', pes: [...PES, 'Ponto 9', 'Ponto 10'].join('\n') })))).toEqual([]);
  });

  test('PE O.Sv só para alguns CPPs, mais de um, sem desalinhar os outros', () => {
    const f = bravo({
      peOsv: [
        { hora: '18:00', dur: '60', local: 'Fórum da Penha', cpps: '1-5, 9' },
        { hora: '20:10', dur: '30', local: 'Base', cpps: '' },
      ],
    });
    const cpps = gerar(f);
    const doCpp = (n: number) => cpps[n - 1].linhas.filter((l) => l.atividade === 'PE O.Sv').map((l) => `${l.inicio}-${l.fim} ${l.local}`);
    expect(doCpp(1)).toEqual(['18:00-19:00 Fórum da Penha', '20:10-20:40 Base']);
    expect(doCpp(9)).toEqual(['18:00-19:00 Fórum da Penha', '20:10-20:40 Base']);
    expect(doCpp(6)).toEqual(['20:10-20:40 Base']);
    // Quem não tem o PE O.Sv das 18h continua com o PE dele (o horário da onda não muda).
    expect(cpps[5].linhas.find((l) => l.inicio === '18:00')).toMatchObject({ atividade: 'PE' });
    expect(concomitancias(cpps)).toEqual([]);
    conferirHorarios(cpps, f);
  });

  test('operação que passa da meia-noite', () => {
    const f = bravo({ inicio: '19:00', horas: '12', peOsv: [{ hora: '01:00', dur: '40', local: 'Base', cpps: '2' }] });
    const cpps = gerar(f);
    expect(cpps[0].linhas.at(-1)).toMatchObject({ atividade: 'Encerramento', inicio: '06:40', fim: '07:00' });
    expect(cpps[1].linhas.find((l) => l.atividade === 'PE O.Sv')).toMatchObject({ inicio: '01:00', fim: '01:40' });
    expect(concomitancias(cpps)).toEqual([]);
    conferirHorarios(cpps, f);
    expect(montarPedidoCpp(f, cpps)).toMatchObject({ termino: '07:00', horas: 12, pasta: 'OPERAÇÃO BRAVO 8 BPM/M - 20-12-2026' });
  });

  test('bloqueio: o usuário escolhe quantos CPPs vão para cada ponto; quem sobra patrulha', () => {
    const f = bravo({
      qtdCpps: '20',
      bloqueio: true,
      durBloqueio: '60',
      pontosBloqueio: [
        { local: 'R. Juvenal Gomes Coimbra', qtd: '10' },
        { local: 'Av. Cangaiba', qtd: '5' },
      ],
    });
    const cpps = gerar(f);
    expect(cpps[0].linhas[2]).toMatchObject({ atividade: 'Bloqueio', inicio: '16:00', fim: '17:00', local: 'R. Juvenal Gomes Coimbra' });
    expect(cpps[10].linhas[2]).toMatchObject({ atividade: 'Bloqueio', local: 'Av. Cangaiba' });
    expect(cpps[15].linhas[2]).toMatchObject({ atividade: 'Saturação', inicio: '16:00' });
    expect(concomitancias(cpps)).toEqual([]);
    conferirHorarios(cpps, f);
  });

  test('nenhuma concomitância de PE em qualquer combinação que cabe (ou ajustada)', () => {
    let semente = 7;
    const sorteio = (n: number) => (semente = (semente * 16807) % 2147483647) % n;
    for (let rodada = 0; rodada < 300; rodada++) {
      const pes = Array.from({ length: 1 + sorteio(10) }, (_, i) => `PE ${i}`);
      const qtd = 1 + sorteio(60);
      const pe = 10 + sorteio(4) * 5;
      const f = bravo({
        inicio: `${String(sorteio(24)).padStart(2, '0')}:${sorteio(2) ? '30' : '00'}`,
        horas: String(4 + sorteio(9)),
        durSaturacao: String(pe + sorteio(50)),
        durPe: String(pe),
        qtdCpps: String(qtd),
        pes: pes.join('\n'),
        seFaltarPonto: 'ajustar',
        peOsv: sorteio(2) ? [{ hora: '', dur: '30', local: 'Base', cpps: `1-${Math.ceil(qtd / 2)}` }] : [],
      });
      const t0 = Number(f.inicio.slice(0, 2)) * 60 + Number(f.inicio.slice(3)) + 90;
      if (f.peOsv[0]) f.peOsv[0].hora = `${String(Math.floor(t0 / 60) % 24).padStart(2, '0')}:${String(t0 % 60).padStart(2, '0')}`;
      const cpps = gerar(f);
      expect(concomitancias(cpps)).toEqual([]);
      conferirHorarios(cpps, f);
    }
  });

  test('conferências do formulário', () => {
    expect(Object.keys(validarCpp(formCppVazio())).sort()).toEqual(['aisps', 'data', 'operacao', 'pes', 'qtdCpps', 'revista']);
    expect(validarCpp(bravo({ qtdCpps: '61' })).qtdCpps).toBe('De 1 a 60 CPPs.');
    expect(validarCpp(bravo({ horas: '1' })).tempos).toMatch(/ocupam a operação inteira/);
    expect(validarCpp(bravo({ durPe: '0' })).tempos).toMatch(/pelo menos 1/);
    expect(validarCpp(bravo({ bloqueio: true, pontosBloqueio: [{ local: 'X', qtd: '30' }] })).bloqueio).toMatch(/somam 30 CPPs/);
    expect(validarCpp(bravo({ bloqueio: true, pontosBloqueio: [{ local: '', qtd: '3' }] })).bloqueio).toMatch(/local/);
    expect(validarCpp(bravo({ peOsv: [{ hora: '15:10', dur: '30', local: 'Base', cpps: '' }] })).peOsv).toMatch(/entre 16:00 e 22:40/);
    expect(validarCpp(bravo({ peOsv: [{ hora: '18:00', dur: '30', local: 'Base', cpps: '30' }] })).peOsv).toMatch(/PE O.Sv 1/);
    expect(
      validarCpp(
        bravo({
          peOsv: [
            { hora: '18:00', dur: '60', local: 'A', cpps: '1-3' },
            { hora: '18:30', dur: '30', local: 'B', cpps: '3' },
          ],
        }),
      ).peOsv,
    ).toBe('PE O.Sv 1 e 2 no mesmo horário para o mesmo CPP.');
  });

  test('lista de CPPs e nome da pasta', () => {
    expect(cppsDoTexto('', 3)).toEqual([1, 2, 3]);
    expect(cppsDoTexto('1-3, 7;5', 10)).toEqual([1, 2, 3, 5, 7]);
    expect(cppsDoTexto('0', 10)).toBeNull();
    expect(cppsDoTexto('4-2', 10)).toBeNull();
    expect(cppsDoTexto('a', 10)).toBeNull();
    expect(nomePastaCpp({ operacao: ' bravo ', data: '2027-01-05' })).toBe('BRAVO - 05-01-2027');
  });

  // Motor (apps-script/Cpp.gs) com um Drive falso.
  function motor(pedido: unknown, pastas: string[] = [], falha = false) {
    const ctx: Record<string, unknown> = {};
    runInNewContext(codigoDoMotor(), ctx);
    const gravacoes: { pedido: Record<string, unknown> }[] = [];
    const arquivos: { nome: string; html: string }[] = [];
    let criada = '';
    ctx.obterDoc_ = () => ({ pedido });
    ctx.gravarCampos_ = (_: string, obj: { pedido: Record<string, unknown> }) => gravacoes.push(JSON.parse(JSON.stringify(obj)));
    ctx.Utilities = {
      newBlob: (html: string) => ({ getAs: () => ({ setName: (nome: string) => ({ nome, html }) }) }),
    };
    ctx.DriveApp = {
      getFolderById: (id: string) => {
        if (falha || id !== '1lB1fkpk61iA1DZP7PtYknvCkme7lVKVe') throw new Error('sem acesso');
        let i = 0;
        return {
          getFolders: () => ({ hasNext: () => i < pastas.length, next: () => ({ getName: () => pastas[i++] }) }),
          createFolder: (nome: string) => {
            criada = nome;
            return { getName: () => nome, getUrl: () => 'https://drive/' + nome, createFile: (a: { nome: string; html: string }) => arquivos.push(a) };
          },
        };
      },
    };
    (ctx.processarCpp_ as () => void)();
    return { gravacoes, arquivos, criada };
  }

  test('motor: cria a pasta da operação (outra se já existir) com um PDF por CPP e um com todos', () => {
    const f = bravo({ qtdCpps: '3', localRevista: 'RUA <VILELA>' });
    const pedido = { ...montarPedidoCpp(f, gerarCpps(f)), status: 'pedido' };
    const r = motor(pedido, ['OPERAÇÃO BRAVO 8 BPM/M - 20-12-2026', 'OUTRA']);
    expect(r.criada).toBe('OPERAÇÃO BRAVO 8 BPM/M - 20-12-2026 (2)');
    expect(r.arquivos.map((a) => a.nome)).toEqual([
      'CPP 01 - OPERAÇÃO BRAVO 8 BPM/M.pdf',
      'CPP 02 - OPERAÇÃO BRAVO 8 BPM/M.pdf',
      'CPP 03 - OPERAÇÃO BRAVO 8 BPM/M.pdf',
      'CPPs (todos) - OPERAÇÃO BRAVO 8 BPM/M.pdf',
    ]);
    expect(r.arquivos[0].html).toContain('>CPP 1</td>');
    expect(r.arquivos[0].html).toContain('data:image/jpeg;base64,');
    // O Google converte com o Chromium em modo de impressão: sem isto as cores de fundo somem do PDF.
    expect(r.arquivos[0].html).toContain('print-color-adjust:exact');
    // Linhas alternadas: 1ª, 3ª, 5ª… em cinza (como na planilha antiga).
    expect(r.arquivos[0].html.match(/<tr class="cinza"><td class="ativ">(\w+)/g)?.slice(0, 2)).toEqual(['<tr class="cinza"><td class="ativ">Revista', '<tr class="cinza"><td class="ativ">PE']);
    expect(r.arquivos[0].html).toContain('RUA &lt;VILELA&gt;');
    expect(r.arquivos[0].html).toContain('CPC  -  CPA/M-11  -  8º BPM/M');
    expect(r.arquivos[3].html.match(/page-break-after/g)).toHaveLength(2);
    expect(r.gravacoes[0].pedido.status).toBe('gerando');
    const fim = r.gravacoes[1].pedido;
    expect(fim).toMatchObject({ status: 'gerado', link: 'https://drive/OPERAÇÃO BRAVO 8 BPM/M - 20-12-2026 (2)', resultado: '3 CPP(s) + 1 PDF com todos.' });
    expect(fim.cpps).toBeUndefined();
  });

  test('motor: só age no pedido novo e avisa o erro', () => {
    expect(motor({ status: 'gerado' }).gravacoes).toEqual([]);
    const r = motor({ status: 'pedido', pasta: 'X', cpps: [] }, [], true);
    expect(r.gravacoes[1].pedido).toMatchObject({ status: 'erro', resultado: 'O motor não gerou os CPPs: sem acesso' });
  });
});
