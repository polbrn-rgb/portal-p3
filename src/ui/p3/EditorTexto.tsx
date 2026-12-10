import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { CORES_TEXTO, paraEditor, sanitizarRico } from '../../domain/textoRico';
import { Obrigatorio } from '../Campo';

// Campo "Texto" do e-mail com negrito, itálico, sublinhado e cores básicas (funciona no celular).
// O valor sai em domain/textoRico: texto puro quando não há formatação, senão só as marcas permitidas.

type Props = {
  rotulo: string;
  valor: string;
  aoMudar: (v: string) => void;
  erro?: string;
  obrigatorio?: boolean;
  /** Altura mínima, em linhas. */
  linhas?: number;
};

type Marca = 'bold' | 'italic' | 'underline';
const MARCAS: { cmd: Marca; rotulo: string; titulo: string; classe: string }[] = [
  { cmd: 'bold', rotulo: 'B', titulo: 'Negrito', classe: 'editor-b' },
  { cmd: 'italic', rotulo: 'I', titulo: 'Itálico', classe: 'editor-i' },
  { cmd: 'underline', rotulo: 'S', titulo: 'Sublinhado', classe: 'editor-u' },
];

export function EditorTexto({ rotulo, valor, aoMudar, erro, obrigatorio, linhas = 5 }: Props) {
  const id = useId();
  const area = useRef<HTMLDivElement>(null);
  // Último valor que o editor mesmo entregou: só reescreve o conteúdo quando a mudança veio de fora (modelo, demanda…).
  const ultimo = useRef<string | null>(null);
  const [ativas, setAtivas] = useState<Record<Marca, boolean>>({ bold: false, italic: false, underline: false });

  useLayoutEffect(() => {
    const el = area.current;
    if (!el || valor === ultimo.current) return;
    el.innerHTML = paraEditor(valor);
    ultimo.current = valor;
  }, [valor]);

  // Mostra quais botões estão ligados onde o cursor está.
  useEffect(() => {
    const ler = () => {
      const el = area.current;
      const sel = document.getSelection();
      if (!el || !sel?.anchorNode || !el.contains(sel.anchorNode)) return;
      setAtivas({
        bold: document.queryCommandState('bold'),
        italic: document.queryCommandState('italic'),
        underline: document.queryCommandState('underline'),
      });
    };
    document.addEventListener('selectionchange', ler);
    return () => document.removeEventListener('selectionchange', ler);
  }, []);

  function emitir() {
    const el = area.current;
    if (!el) return;
    const novo = sanitizarRico(el.innerHTML);
    if (novo === ultimo.current) return;
    ultimo.current = novo;
    aoMudar(novo);
  }

  function comando(cmd: string, arg?: string) {
    const el = area.current;
    if (!el) return;
    if (document.activeElement !== el) el.focus();
    document.execCommand('styleWithCSS', false, 'true');
    document.execCommand(cmd, false, arg);
    emitir();
  }

  // Não deixa o toque no botão tirar o cursor/seleção do texto (no celular fecharia o teclado).
  const manterFoco = (e: React.SyntheticEvent) => e.preventDefault();

  return (
    <div className={['campo', 'campo-editor', erro ? 'com-erro' : ''].filter(Boolean).join(' ')} role="group" aria-labelledby={`${id}-r`}>
      <span className="rotulo" id={`${id}-r`}>
        {rotulo}
        {obrigatorio && <Obrigatorio />}
      </span>
      <div className="editor-barra" role="toolbar" aria-label="Formatação do texto">
        {MARCAS.map((m) => (
          <button
            key={m.cmd}
            type="button"
            className={['editor-botao', m.classe, ativas[m.cmd] ? 'ligado' : ''].filter(Boolean).join(' ')}
            title={m.titulo}
            aria-label={m.titulo}
            aria-pressed={ativas[m.cmd]}
            onMouseDown={manterFoco}
            onClick={() => comando(m.cmd)}
          >
            {m.rotulo}
          </button>
        ))}
        <span className="editor-separador" aria-hidden="true" />
        {CORES_TEXTO.map((c) => (
          <button
            key={c.hex}
            type="button"
            className="editor-botao editor-cor"
            title={`Cor: ${c.nome}`}
            aria-label={`Cor ${c.nome}`}
            onMouseDown={manterFoco}
            onClick={() => comando('foreColor', c.hex)}
          >
            <span className="editor-amostra" style={{ background: c.hex }} />
          </button>
        ))}
      </div>
      <div
        ref={area}
        className="editor-area"
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label={rotulo}
        aria-invalid={erro ? true : undefined}
        spellCheck
        style={{ minHeight: `${linhas * 1.4 + 1.2}em` }}
        onInput={emitir}
        onBlur={emitir}
        onPaste={(e) => {
          // Cola sempre como texto simples: não traz fonte, tamanho e cor de outro programa.
          e.preventDefault();
          document.execCommand('insertText', false, e.clipboardData.getData('text/plain'));
        }}
      />
      {erro && <span className="erro-campo">{erro}</span>}
    </div>
  );
}
