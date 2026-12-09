// Textos de um PDF simples (como o ofício da Fundação Casa), sem biblioteca: abre os "stream" compactados e junta as
// strings dos comandos de texto (Tj/TJ), na ordem. Só as strings literais "(...)": as de fonte embutida (<hex>) ficam de fora.

const latin1 = new TextDecoder('latin1');

async function inflar(bytes: Uint8Array): Promise<string> {
  try {
    const saida = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate'));
    return latin1.decode(await new Response(saida).arrayBuffer());
  } catch {
    return latin1.decode(bytes);
  }
}

const ESCAPES: Record<string, string> = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' };

function literal(s: string): string {
  return s.replace(/\\(\d{1,3}|.)/gs, (_, c: string) => (/\d/.test(c) ? String.fromCharCode(parseInt(c, 8)) : (ESCAPES[c] ?? c)));
}

export async function textosDoPdf(arquivo: Blob): Promise<string[]> {
  const bytes = new Uint8Array(await arquivo.arrayBuffer());
  const bruto = latin1.decode(bytes);
  const textos: string[] = [];
  for (const m of bruto.matchAll(/stream\r?\n/g)) {
    const inicio = m.index + m[0].length;
    // Sem a quebra de linha antes do "endstream" (sobra no fim faz o descompactador falhar).
    const fim = bruto.slice(0, bruto.indexOf('endstream', inicio)).replace(/\r?\n$|\r$/, '').length;
    const conteudo = await inflar(bytes.subarray(inicio, fim));
    for (const bloco of conteudo.matchAll(/BT([\s\S]*?)ET/g)) {
      // "[(FEL) -20 (IPE)] TJ" é uma palavra só; "(...) Tj" é um texto.
      for (const c of bloco[1].matchAll(/\[((?:\\.|[^\\\]])*)\]\s*TJ|\(((?:\\.|[^\\)])*)\)\s*Tj/gs)) {
        textos.push(c[2] !== undefined ? literal(c[2]) : [...c[1].matchAll(/\(((?:\\.|[^\\)])*)\)/gs)].map((s) => literal(s[1])).join(''));
      }
    }
  }
  return textos;
}
