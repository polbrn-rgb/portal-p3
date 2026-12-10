// Texto do e-mail com negrito, itálico, sublinhado e cor.
// Guardado como string, no mesmo campo `corpo` de sempre:
//  - sem formatação = texto puro (como era antes; e-mails e modelos antigos continuam valendo);
//  - com formatação = MARCA + texto com "\n" nas quebras e só as marcas <b>, <i>, <u> e <span style="color:#rrggbb">
//    (o resto é escapado). Cada linha fecha as suas marcas, então qualquer quebra de parágrafo mantém o HTML válido.
// Tudo que vem do editor (ou de um colar) passa por `sanitizarRico`, e `corpoParaHtml` filtra de novo ao montar o e-mail.

export const MARCA_RICO = '<!--rt-->';

/** Cores básicas do editor. */
export const CORES_TEXTO = [
  { nome: 'Preto', hex: '#000000' },
  { nome: 'Vermelho', hex: '#c0392b' },
  { nome: 'Azul', hex: '#1f5fbf' },
  { nome: 'Verde', hex: '#1e8449' },
  { nome: 'Laranja', hex: '#d35400' },
  { nome: 'Roxo', hex: '#7d3c98' },
] as const;

export const ehRico = (corpo: string): boolean => corpo.startsWith(MARCA_RICO);

const ENTIDADES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function decodificar(t: string): string {
  return t.replace(/&(?:#(\d+)|#x([0-9a-f]+)|([a-z]+));/gi, (todo, dec, hex, nome) => {
    if (dec || hex) {
      const n = dec ? Number(dec) : parseInt(hex, 16);
      return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
    }
    return ENTIDADES[String(nome).toLowerCase()] ?? todo;
  });
}

export function escaparHtml(t: string): string {
  return t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** "#abc", "#aabbcc" ou "rgb(1, 2, 3)" -> "#aabbcc" (qualquer outra coisa = sem cor). */
export function corValida(v: string | undefined | null): string {
  const t = (v ?? '').trim().toLowerCase();
  let m = /^#([0-9a-f]{3})$/.exec(t);
  if (m) return `#${m[1]!.replace(/./g, (c) => c + c)}`;
  m = /^#([0-9a-f]{6})$/.exec(t);
  if (m) return `#${m[1]}`;
  const rgb = /^rgba?\(\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*(?:[,/]\s*[\d.]+%?\s*)?\)$/.exec(t);
  if (rgb) {
    const [r, g, b] = [rgb[1], rgb[2], rgb[3]].map((x) => Math.min(255, Number(x)));
    return `#${[r, g, b].map((x) => x!.toString(16).padStart(2, '0')).join('')}`;
  }
  return '';
}

type Estilo = { b: boolean; i: boolean; u: boolean; cor: string };
type Trecho = { t: string; e: Estilo };

const SEM_ESTILO: Estilo = { b: false, i: false, u: false, cor: '' };
const BLOCOS = new Set(['div', 'p', 'li', 'ul', 'ol', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'pre', 'tr', 'table']);
const IGNORAR_CONTEUDO = new Set(['script', 'style', 'head', 'title', 'template']);

function atributo(attrs: string, nome: string): string {
  const m = new RegExp(`(?:^|[\\s;"'])${nome}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(attrs);
  return decodificar(m?.[1] ?? m?.[2] ?? m?.[3] ?? '');
}

function estiloDe(tag: string, attrs: string, base: Estilo): Estilo {
  const e = { ...base };
  if (tag === 'b' || tag === 'strong') e.b = true;
  else if (tag === 'i' || tag === 'em') e.i = true;
  else if (tag === 'u') e.u = true;
  if (tag === 'font') e.cor = corValida(atributo(attrs, 'color')) || e.cor;
  const css = atributo(attrs, 'style');
  if (css) {
    for (const decl of css.split(';')) {
      const [k, ...v] = decl.split(':');
      const chave = (k ?? '').trim().toLowerCase();
      const valor = v.join(':').trim().toLowerCase();
      if (chave === 'color') e.cor = corValida(valor) || e.cor;
      else if (chave === 'font-weight') e.b = e.b || valor === 'bold' || Number(valor) >= 600;
      else if (chave === 'font-style') e.i = e.i || valor === 'italic';
      else if (chave === 'text-decoration' || chave === 'text-decoration-line') e.u = e.u || valor.includes('underline');
    }
  }
  return e;
}

/**
 * Lê o HTML (do editor, de um colar ou o formato guardado) e devolve as linhas, cada uma com seus trechos e estilos.
 * `quebraNoTexto`: no formato guardado o "\n" é quebra de linha; no HTML do editor é só espaço.
 */
function linhasDe(html: string, quebraNoTexto: boolean): Trecho[][] {
  const linhas: Trecho[][] = [];
  let atual: Trecho[] = [];
  const nova = () => {
    linhas.push(atual);
    atual = [];
  };
  const temConteudo = () => atual.some((x) => x.t !== '');
  const pilha: { tag: string; e: Estilo }[] = [];
  let estilo = SEM_ESTILO;
  let ignorando = '';

  const fonte = html.replace(/<!--[\s\S]*?-->/g, '');
  const re = /<(\/?)([a-z][a-z0-9]*)\b([^>]*)>|([^<]+|<)/gi;
  for (let m = re.exec(fonte); m; m = re.exec(fonte)) {
    const [, fecha, nome, attrs = '', texto] = m;
    if (texto !== undefined) {
      if (ignorando) continue;
      const limpo = decodificar(texto).replace(/\r/g, '');
      const partes = quebraNoTexto ? limpo.split('\n') : [limpo.replace(/\s+/g, ' ')];
      partes.forEach((p, k) => {
        if (k > 0) nova();
        if (p) atual.push({ t: p, e: estilo });
      });
      continue;
    }
    const tag = nome!.toLowerCase();
    if (ignorando) {
      if (fecha && tag === ignorando) ignorando = '';
      continue;
    }
    if (!fecha && IGNORAR_CONTEUDO.has(tag)) {
      ignorando = tag;
      continue;
    }
    if (tag === 'br') {
      nova();
      continue;
    }
    if (!fecha) {
      if (BLOCOS.has(tag) && temConteudo()) nova();
      if (/\/\s*$/.test(attrs)) continue; // <tag/>
      pilha.push({ tag, e: estilo });
      estilo = estiloDe(tag, attrs, estilo);
    } else {
      const i = pilha.map((x) => x.tag).lastIndexOf(tag);
      if (i >= 0) {
        estilo = pilha[i]!.e;
        pilha.length = i;
      }
      if (BLOCOS.has(tag) && temConteudo()) nova();
    }
  }
  nova();
  // Sem linhas vazias no fim e sem espaço sobrando nas pontas das linhas (menos o recuo do que o usuário digitou).
  while (linhas.length && !linhas[linhas.length - 1]!.some((x) => x.t.trim())) linhas.pop();
  while (linhas.length && !linhas[0]!.some((x) => x.t.trim())) linhas.shift();
  return linhas;
}

function marcar(t: string, e: Estilo): string {
  let s = escaparHtml(t);
  if (e.cor && e.cor !== '#000000') s = `<span style="color:${e.cor}">${s}</span>`;
  if (e.u) s = `<u>${s}</u>`;
  if (e.i) s = `<i>${s}</i>`;
  if (e.b) s = `<b>${s}</b>`;
  return s;
}

const mesmo = (a: Estilo, b: Estilo) => a.b === b.b && a.i === b.i && a.u === b.u && a.cor === b.cor;
const semMarcas = (e: Estilo) => !e.b && !e.i && !e.u && (!e.cor || e.cor === '#000000');

function juntar(linhas: Trecho[][]): { texto: string; rico: boolean } {
  let rico = false;
  const saida = linhas.map((l) => {
    const fundidos: Trecho[] = [];
    for (const x of l) {
      const ultimo = fundidos[fundidos.length - 1];
      if (ultimo && mesmo(ultimo.e, x.e)) ultimo.t += x.t;
      else fundidos.push({ ...x });
    }
    return fundidos
      .map((x) => {
        if (!semMarcas(x.e)) rico = true;
        return marcar(x.t, x.e);
      })
      .join('');
  });
  return { texto: saida.join('\n'), rico };
}

/** HTML do editor -> valor guardado. Sem nenhuma formatação, volta texto puro (sem a marca). */
export function sanitizarRico(html: string): string {
  const linhas = linhasDe(html, false);
  if (!linhas.length) return '';
  const { texto, rico } = juntar(linhas);
  if (rico) return MARCA_RICO + texto;
  return linhas.map((l) => l.map((x) => x.t).join('')).join('\n');
}

/** Texto como a pessoa lê (sem marcas): para conferir se está vazio. */
export function textoPuro(corpo: string): string {
  if (!ehRico(corpo)) return corpo;
  return linhasDe(corpo.slice(MARCA_RICO.length), true)
    .map((l) => l.map((x) => x.t).join(''))
    .join('\n');
}

/** Valor guardado -> HTML para o editor (cada quebra vira <br>). */
export function paraEditor(corpo: string): string {
  if (!ehRico(corpo)) return escaparHtml(corpo).replace(/\n/g, '<br>');
  return juntar(linhasDe(corpo.slice(MARCA_RICO.length), true)).texto.replace(/\n/g, '<br>');
}

/** Valor guardado -> trecho de HTML seguro, sem parágrafos (quem monta o e-mail separa nas linhas em branco). */
export function corpoParaHtml(corpo: string): string {
  if (!ehRico(corpo)) return escaparHtml(corpo);
  return juntar(linhasDe(corpo.slice(MARCA_RICO.length), true)).texto;
}
