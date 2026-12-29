import { describe, expect, test } from 'vitest';
import { destinatariosDe, erroDestinatario, gravarDestinatario, LIMITE_DESTINATARIO } from '../../src/domain/destinatario';

const gt = 'Ao Sr. Cmt do CPA M-11 (Via GT)';
const secop = 'Ao Sr. Cmt do CPA M-11 (Via Secop)';

describe('destinatários do "Ao"', () => {
  test('lê em ordem alfabética e ignora item quebrado', () => {
    expect(destinatariosDe(undefined)).toEqual([]);
    expect(destinatariosDe({ itens: [] })).toEqual([]);
    expect(destinatariosDe({ destinatarios: [secop, null, ' ', gt] })).toEqual([gt, secop]);
  });

  test('recusa vazio, longo demais e repetido; ao editar, o próprio texto não conta', () => {
    expect(erroDestinatario('  ', [])).toContain('Escreva');
    expect(erroDestinatario('x'.repeat(LIMITE_DESTINATARIO + 1), [])).toContain('caracteres');
    expect(erroDestinatario(gt.toUpperCase(), [gt])).toContain('já está');
    expect(erroDestinatario(gt, [gt], gt)).toBe('');
    expect(erroDestinatario(secop, [gt, secop], gt)).toContain('já está');
  });

  test('inclui e edita, limpando os espaços', () => {
    expect(gravarDestinatario([gt], '  Ao Sr. Cmt do CPA  M-11 (Via Secop) ')).toEqual([gt, secop]);
    expect(gravarDestinatario([gt], secop, gt)).toEqual([secop]);
  });
});
