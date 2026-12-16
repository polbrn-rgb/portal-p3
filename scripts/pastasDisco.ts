// Parte do vigia que mexe no disco (testada em tests/unit/pastasDisco.test.ts com pastas temporárias).
// Só cria pastas: nunca apaga, move ou renomeia nada.
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  partesDoCaminho,
  pastasComNome,
  RAIZ_DA_CATEGORIA,
  type PastasExistentes,
  type PedidoPasta,
} from '../src/domain/pastaServidor';

export function subpastas(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name);
}

/** Cria a pasta da demanda (e as que faltarem no caminho). Devolve o caminho completo. */
export function criarPastaDaDemanda(
  base: string,
  d: { categoria: string; dataEntrada: string; numero: number },
  p: PedidoPasta,
): string {
  if (!existsSync(base)) throw new Error(`Pasta base não encontrada: ${base}`);
  // Onde ficam as pastas de mês: a raiz (modo 'mes') ou a pasta com nome.
  const semMes = partesDoCaminho(d, p).slice(0, -2);
  const ondeFicaOMes = join(base, ...semMes);
  if (p.modo === 'existente' && !existsSync(ondeFicaOMes)) {
    throw new Error(`A pasta "${p.pasta}" não existe mais no servidor.`);
  }
  const caminho = join(base, ...partesDoCaminho(d, p, subpastas(ondeFicaOMes)));
  mkdirSync(caminho, { recursive: true });
  return caminho;
}

/** Pastas com nome (não de mês) que já existem em cada raiz do ano. */
export function listarPastasExistentes(base: string, ano: string): PastasExistentes {
  const lista: PastasExistentes = {};
  for (const raiz of Object.values(RAIZ_DA_CATEGORIA)) lista[raiz] = pastasComNome(subpastas(join(base, ano, raiz)));
  return lista;
}
