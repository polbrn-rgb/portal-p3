import { describe, expect, it } from 'vitest';
import { montarHtmlEmail, validarEmail, type DadosEmail } from '../../src/domain/email';
import { aplicarModelo } from '../../src/domain/modeloEmail';
import { corpoParaHtml, corValida, ehRico, MARCA_RICO, paraEditor, sanitizarRico, textoPuro } from '../../src/domain/textoRico';

const img = { chefe: '', transmissor: '' };
const base = { data: '2026-12-10', numeroMensagem: '8BPMM-1/03/26', ao: 'Ao Sr. Cmt', assunto: 'Teste' };

describe('sanitizarRico', () => {
  it('sem formatação volta texto puro, sem marca', () => {
    expect(sanitizarRico('Olá<br>mundo')).toBe('Olá\nmundo');
    expect(ehRico(sanitizarRico('só texto'))).toBe(false);
  });

  it('guarda negrito, itálico, sublinhado e cor (formas que os navegadores geram)', () => {
    expect(sanitizarRico('<b>a</b>')).toBe(`${MARCA_RICO}<b>a</b>`);
    expect(sanitizarRico('<strong>a</strong><em>b</em><u>c</u>')).toBe(`${MARCA_RICO}<b>a</b><i>b</i><u>c</u>`);
    expect(sanitizarRico('<span style="color: rgb(192, 57, 43);">x</span>')).toBe(`${MARCA_RICO}<span style="color:#c0392b">x</span>`);
    expect(sanitizarRico('<font color="#1F5FBF">x</font>')).toBe(`${MARCA_RICO}<span style="color:#1f5fbf">x</span>`);
    expect(sanitizarRico('<span style="font-weight: bold; text-decoration: underline">x</span>')).toBe(`${MARCA_RICO}<b><u>x</u></b>`);
  });

  it('preto é a cor padrão: não conta como formatação', () => {
    expect(sanitizarRico('<span style="color: rgb(0, 0, 0)">x</span>')).toBe('x');
  });

  it('linhas do Chrome (div) e do Firefox (br) viram quebras; linha vazia é preservada', () => {
    expect(sanitizarRico('a<div>b</div><div><br></div><div>c</div>')).toBe('a\nb\n\nc');
    expect(sanitizarRico('<div>a</div><div>b</div>')).toBe('a\nb');
    expect(sanitizarRico('<p>a</p><p>b</p>')).toBe('a\nb');
    expect(sanitizarRico('a<br><br>b<br>')).toBe('a\n\nb');
  });

  it('cada linha fecha as suas marcas (negrito atravessando parágrafos continua válido)', () => {
    expect(sanitizarRico('<b>a<br><br>b</b>')).toBe(`${MARCA_RICO}<b>a</b>\n\n<b>b</b>`);
  });

  it('descarta o que não é permitido (script, atributos, eventos, links, imagens)', () => {
    const sujo = '<script>alert(1)</script><img src=x onerror=alert(1)><a href="javascript:alert(1)" onclick="x()"><b onmouseover="y()">ok</b></a><style>p{}</style>';
    const r = sanitizarRico(sujo);
    expect(r).toBe(`${MARCA_RICO}<b>ok</b>`);
    expect(r).not.toMatch(/script|onerror|onclick|onmouseover|javascript|href|<img/i);
  });

  it('cor inválida ou maliciosa é ignorada', () => {
    expect(sanitizarRico('<span style="color: red; background:url(x)">x</span>')).toBe('x');
    expect(sanitizarRico('<span style="color: #fff;}</style><script>">x</span>')).not.toMatch(/script/);
    expect(corValida('#ABC')).toBe('#aabbcc');
    expect(corValida('rgb(300, 0, 0)')).toBe('#ff0000');
    expect(corValida('expression(alert(1))')).toBe('');
  });

  it('texto com < > & é escapado e volta igual', () => {
    const r = sanitizarRico('<b>a &lt;b&gt; &amp; c</b>');
    expect(r).toBe(`${MARCA_RICO}<b>a &lt;b&gt; &amp; c</b>`);
    expect(textoPuro(r)).toBe('a <b> & c');
    expect(paraEditor(r)).toBe('<b>a &lt;b&gt; &amp; c</b>');
  });

  it('é idempotente (ir ao editor e voltar não muda o valor)', () => {
    const v = sanitizarRico('<b>Atenção</b>: <span style="color:#c0392b">urgente</span><div><br></div><i>fim</i>');
    expect(sanitizarRico(paraEditor(v))).toBe(v);
  });
});

describe('montarHtmlEmail com texto formatado', () => {
  it('texto puro continua saindo como antes', () => {
    const h = montarHtmlEmail({ ...base, corpo: 'Linha 1\nLinha 2\n\nSegundo <parágrafo> & mais' }, img);
    expect(h).toContain('justify;">Linha 1</p><p style="margin:0;text-indent:48px;text-align:justify;margin-bottom:12px;">Linha 2</p>');
    expect(h).toContain('Segundo &lt;parágrafo&gt; &amp; mais</p>');
  });

  it('formatação entra no e-mail e cada parágrafo fica com as marcas fechadas', () => {
    const corpo = sanitizarRico('<b>Atenção</b> ao <span style="color:#c0392b">prazo</span><br><br><i>Segundo</i>');
    const h = montarHtmlEmail({ ...base, corpo }, img);
    expect(h).toContain('<b>Atenção</b> ao <span style="color:#c0392b">prazo</span></p>');
    expect(h).toContain('<i>Segundo</i></p>');
    expect(h).not.toContain('rt--');
  });

  it('valor adulterado no banco não vira HTML perigoso', () => {
    const h = montarHtmlEmail({ ...base, corpo: `${MARCA_RICO}<script>alert(1)</script><b onclick="x()">oi</b>` }, img);
    expect(h).not.toMatch(/<script|onclick/i);
    expect(h).toContain('<b>oi</b>');
  });
});

describe('modelo e validação com texto formatado', () => {
  it('as variáveis entram escapadas no texto formatado e crus no texto puro', () => {
    const d = { demanda: 'A <b> & B', numero: '1', tipo: 'OFÍCIO', origem: '2' };
    expect(aplicarModelo('Sobre {demanda}', d)).toBe('Sobre A <b> & B');
    expect(aplicarModelo(`${MARCA_RICO}<b>Sobre</b> {demanda}`, d)).toBe(`${MARCA_RICO}<b>Sobre</b> A &lt;b&gt; &amp; B`);
    expect(corpoParaHtml(aplicarModelo(`${MARCA_RICO}{demanda}`, d))).toBe('A &lt;b&gt; &amp; B');
  });

  it('só formatação sem texto conta como vazio', () => {
    const d: DadosEmail = { para: 'a@b.com', cc: '', ao: 'Ao Sr.', assunto: 'x', corpo: `${MARCA_RICO}<b></b>`, transmissor: 'Fulano', anexarPlanilha: false };
    expect(validarEmail(d).corpo).toBeTruthy();
    expect(validarEmail({ ...d, corpo: `${MARCA_RICO}<b>oi</b>` }).corpo).toBeUndefined();
  });
});
