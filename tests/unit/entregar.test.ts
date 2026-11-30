import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { entregarAoAparelho } from '../../src/lib/entregar';

// Simula o mínimo do navegador (os testes rodam em Node) para conferir o download único do portal.
type Link = { href: string; download: string; naPagina: boolean; clicadoNaPagina?: boolean; click(): void; remove(): void };

let links: Link[];
let blobs: Blob[];
let liberadas: string[];

beforeEach(() => {
  vi.useFakeTimers();
  links = [];
  blobs = [];
  liberadas = [];
  vi.stubGlobal('document', {
    createElement: () => {
      const a: Link = {
        href: '',
        download: '',
        naPagina: false,
        click() {
          a.clicadoNaPagina = a.naPagina;
        },
        remove() {
          a.naPagina = false;
        },
      };
      links.push(a);
      return a;
    },
    body: { appendChild: (a: Link) => (a.naPagina = true) },
  });
  vi.stubGlobal('URL', {
    createObjectURL: (b: Blob) => (blobs.push(b), `blob:${blobs.length}`),
    revokeObjectURL: (u: string) => liberadas.push(u),
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('entregarAoAparelho (todo download do portal)', () => {
  test('mantém o nome do arquivo, com acentos, e clica com o link dentro da página', () => {
    entregarAoAparelho('CGP Operação - Praça 1ª Cia.jpg', new Uint8Array([1, 2]), 'image/jpeg');
    expect(links).toHaveLength(1);
    expect(links[0].download).toBe('CGP Operação - Praça 1ª Cia.jpg');
    expect(links[0].clicadoNaPagina).toBe(true);
    expect(links[0].naPagina).toBe(false); // sai da página depois do clique
    expect(blobs[0].type).toBe('image/jpeg');
  });

  test('só libera o arquivo 1 minuto depois (celular lento ainda está baixando)', () => {
    entregarAoAparelho('RAC GERAL - MAIO-2026.pptx', new Uint8Array([1]));
    vi.advanceTimersByTime(59_000);
    expect(liberadas).toEqual([]);
    vi.advanceTimersByTime(1_000);
    expect(liberadas).toEqual(['blob:1']);
  });

  test('aceita Blob pronto e texto (CSV) sem perder o tipo', () => {
    const pdf = new Blob(['%PDF'], { type: 'application/pdf' });
    entregarAoAparelho('OS 4cia.pdf', pdf);
    entregarAoAparelho('backup.csv', 'a;b', 'text/csv;charset=utf-8');
    expect(blobs[0]).toBe(pdf);
    expect(blobs[1].type).toBe('text/csv;charset=utf-8');
  });
});
