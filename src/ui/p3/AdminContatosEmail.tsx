import { useState, type FormEvent } from 'react';
import type { Firestore } from 'firebase/firestore';
import { alterarContatosEmail, observarContatosEmail } from '../../data/emails';
import { LIMITE_NOME_CONTATO, validarContato, type ContatoEmail, type ErrosContato } from '../../domain/contatoEmail';
import { useAoVivo } from '../../lib/useAoVivo';
import { Campo } from '../Campo';

/** Administrador → E-mails cadastrados (pré-validados): aparecem no "Adicionar da lista…" do Para / Cc dos e-mails do portal. */
export function AdminContatosEmail({ db }: { db: Firestore }) {
  const contatos = useAoVivo<ContatoEmail[]>((ok, erro) => observarContatosEmail(db, ok, erro), [db], 'Não foi possível carregar os e-mails cadastrados.');
  const [editando, setEditando] = useState<ContatoEmail | null>(null);
  const [mensagem, setMensagem] = useState('');
  const lista = contatos.valor ?? [];

  async function gravar(mudar: (atual: ContatoEmail[]) => ContatoEmail[], aviso: string): Promise<boolean> {
    try {
      await alterarContatosEmail(db, mudar);
      setMensagem(aviso);
      return true;
    } catch {
      setMensagem('Não foi possível salvar. Confira a internet e tente de novo.');
      return false;
    }
  }

  async function salvar(c: ContatoEmail) {
    const mudar = (atual: ContatoEmail[]) => (atual.some((x) => x.id === c.id) ? atual.map((x) => (x.id === c.id ? c : x)) : [...atual, c]);
    if (await gravar(mudar, 'E-mail salvo.')) setEditando(null);
  }

  async function excluir(c: ContatoEmail) {
    if (!window.confirm(`Excluir ${c.nome} (${c.email}) da lista?`)) return;
    await gravar((atual) => atual.filter((x) => x.id !== c.id), 'E-mail excluído.');
  }

  const novo = editando && !lista.some((x) => x.id === editando.id);
  return (
    <section className="painel contatos-email" aria-label="E-mails cadastrados">
      <div className="atalho-email-topo">
        <h2>E-mails cadastrados</h2>
        <button
          className="botao secundario"
          type="button"
          onClick={() => {
            setMensagem('');
            setEditando({ id: `contato-${Date.now().toString(36)}`, nome: '', email: '' });
          }}
        >
          + Novo e-mail
        </button>
      </div>
      <p className="pendente-detalhe">
        Aparecem para escolher no Para e no Cc ao montar um e-mail (Numerador e EAP). Escrever o endereço à mão continua valendo.
      </p>
      {contatos.erro && <p className="mensagem erro">{contatos.erro}</p>}
      {mensagem && (
        <p className={mensagem.startsWith('Não') ? 'mensagem erro' : 'mensagem aviso'} role="status">
          {mensagem}
        </p>
      )}
      {novo && <FormContato key={editando.id} inicial={editando} aoSalvar={salvar} aoCancelar={() => setEditando(null)} />}
      <ul className="lista-modelos">
        {lista.map((c) =>
          editando?.id === c.id ? (
            <li key={c.id}>
              <FormContato inicial={c} aoSalvar={salvar} aoCancelar={() => setEditando(null)} />
            </li>
          ) : (
            <li key={c.id} className="item-modelo item-contato">
              <strong>{c.nome}</strong>
              <span className="texto-modelo">{c.email}</span>
              <div className="acoes-linha">
                <button className="botao secundario" type="button" onClick={() => setEditando(c)}>
                  Editar
                </button>
                <button className="botao-link" type="button" onClick={() => void excluir(c)}>
                  Excluir
                </button>
              </div>
            </li>
          ),
        )}
        {contatos.valor && lista.length === 0 && <li className="pendente-detalhe">Nenhum e-mail cadastrado.</li>}
      </ul>
    </section>
  );
}

function FormContato(p: { inicial: ContatoEmail; aoSalvar: (c: ContatoEmail) => Promise<void>; aoCancelar: () => void }) {
  const [c, setC] = useState(p.inicial);
  const [erros, setErros] = useState<ErrosContato>({});
  const [salvando, setSalvando] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const encontrados = validarContato(c);
    setErros(encontrados);
    if (Object.keys(encontrados).length > 0) return;
    setSalvando(true);
    await p.aoSalvar(c);
    setSalvando(false);
  }

  return (
    <form className="form-atalho-email form-contato" onSubmit={enviar} noValidate aria-label={`Cadastro de ${p.inicial.nome || 'novo endereço'}`}>
      <Campo rotulo="Nome" obrigatorio erro={erros.nome}>
        <input type="text" maxLength={LIMITE_NOME_CONTATO} value={c.nome} placeholder="CPA M-11 - Seção Operacional" onChange={(e) => setC({ ...c, nome: e.target.value })} />
      </Campo>
      <Campo rotulo="E-mail" obrigatorio erro={erros.email}>
        <input
          type="text"
          inputMode="email"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          value={c.email}
          placeholder="um@pm.sp.gov.br; outro@pm.sp.gov.br"
          onChange={(e) => setC({ ...c, email: e.target.value })}
        />
      </Campo>
      <p className="pendente-detalhe">Mais de um e-mail: separe com ponto e vírgula (;). Ao escolher este nome na lista, todos entram juntos.</p>
      <div className="acoes-linha">
        <button className="botao destaque" type="submit" disabled={salvando}>
          {salvando ? 'Salvando…' : 'Salvar e-mail'}
        </button>
        <button className="botao secundario" type="button" onClick={p.aoCancelar} disabled={salvando}>
          Cancelar
        </button>
      </div>
    </form>
  );
}
