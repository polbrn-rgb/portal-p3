import { useState, type FormEvent } from 'react';
import type { Firestore } from 'firebase/firestore';
import { alterarDestinatarios, observarDestinatarios } from '../../data/emails';
import { erroDestinatario, gravarDestinatario, LIMITE_DESTINATARIO } from '../../domain/destinatario';
import { useAoVivo } from '../../lib/useAoVivo';
import { Campo } from '../Campo';

/** Administrador → Destinatários: as opções de um toque do campo "Ao" dos e-mails do portal. */
export function AdminDestinatarios({ db }: { db: Firestore }) {
  const destinatarios = useAoVivo<string[]>((ok, erro) => observarDestinatarios(db, ok, erro), [db], 'Não foi possível carregar os destinatários.');
  const [editando, setEditando] = useState('');
  const [mensagem, setMensagem] = useState('');
  const lista = destinatarios.valor ?? [];

  async function gravar(mudar: (atual: string[]) => string[], aviso: string): Promise<boolean> {
    try {
      await alterarDestinatarios(db, mudar);
      setMensagem(aviso);
      return true;
    } catch {
      setMensagem('Não foi possível salvar. Confira a internet e tente de novo.');
      return false;
    }
  }

  async function excluir(d: string) {
    if (!window.confirm(`Excluir "${d}" da lista?`)) return;
    await gravar((atual) => atual.filter((x) => x !== d), 'Destinatário excluído.');
  }

  return (
    <section className="painel" aria-label="Destinatários">
      <h2>Destinatários</h2>
      <p className="pendente-detalhe">
        Aparecem como botões embaixo do campo "Ao" ao montar um e-mail (Numerador e EAP). Escreva do jeito que deve sair no e-mail.
      </p>
      {destinatarios.erro && <p className="mensagem erro">{destinatarios.erro}</p>}
      {mensagem && (
        <p className={mensagem.startsWith('Não') ? 'mensagem erro' : 'mensagem aviso'} role="status">
          {mensagem}
        </p>
      )}
      {destinatarios.valor && (
        <FormDestinatario rotulo="Novo destinatário" lista={lista} aoSalvar={(t) => gravar((atual) => gravarDestinatario(atual, t), 'Destinatário salvo.')} />
      )}
      <ul className="lista-modelos">
        {lista.map((d) =>
          editando === d ? (
            <li key={d}>
              <FormDestinatario
                rotulo="Editar destinatário"
                inicial={d}
                lista={lista}
                aoSalvar={async (t) => {
                  const ok = await gravar((atual) => gravarDestinatario(atual, t, d), 'Destinatário salvo.');
                  if (ok) setEditando('');
                  return ok;
                }}
                aoCancelar={() => setEditando('')}
              />
            </li>
          ) : (
            <li key={d} className="item-modelo item-contato">
              <strong>{d}</strong>
              <div className="acoes-linha">
                <button className="botao secundario" type="button" onClick={() => setEditando(d)}>
                  Editar
                </button>
                <button className="botao-link" type="button" onClick={() => void excluir(d)}>
                  Excluir
                </button>
              </div>
            </li>
          ),
        )}
        {destinatarios.valor && lista.length === 0 && <li className="pendente-detalhe">Nenhum destinatário cadastrado.</li>}
      </ul>
    </section>
  );
}

function FormDestinatario(p: {
  rotulo: string;
  inicial?: string;
  lista: string[];
  aoSalvar: (texto: string) => Promise<boolean>;
  aoCancelar?: () => void;
}) {
  const [texto, setTexto] = useState(p.inicial ?? '');
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const falha = erroDestinatario(texto, p.lista, p.inicial);
    setErro(falha);
    if (falha) return;
    setSalvando(true);
    const ok = await p.aoSalvar(texto);
    setSalvando(false);
    if (ok) setTexto('');
  }

  return (
    <form className="form-atalho-email form-contato" onSubmit={enviar} noValidate aria-label={p.rotulo}>
      <Campo rotulo={p.rotulo} obrigatorio erro={erro}>
        <input
          type="text"
          autoComplete="off"
          maxLength={LIMITE_DESTINATARIO}
          value={texto}
          placeholder="Ao Sr. Cmt do CPA M-11 (Via GT)"
          onChange={(e) => setTexto(e.target.value)}
        />
      </Campo>
      <div className="acoes-linha">
        <button className="botao destaque" type="submit" disabled={salvando}>
          {salvando ? 'Salvando…' : 'Salvar destinatário'}
        </button>
        {p.aoCancelar && (
          <button className="botao secundario" type="button" onClick={p.aoCancelar} disabled={salvando}>
            Cancelar
          </button>
        )}
      </div>
    </form>
  );
}
