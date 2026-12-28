import { observarContatosEmail } from '../../data/emails';
import { adicionarEndereco, emailsDoContato, type ContatoEmail } from '../../domain/contatoEmail';
import { listaEmails } from '../../domain/email';
import { db } from '../../lib/firebase';
import { useAoVivo } from '../../lib/useAoVivo';

/** E-mails cadastrados pelo Administrador e, quando não há o que escolher, o motivo (vazio enquanto carrega). */
export function useContatosEmail(): { contatos: ContatoEmail[]; aviso: string } {
  const { valor, erro } = useAoVivo<ContatoEmail[]>(
    (ok, falha) => observarContatosEmail(db, ok, falha),
    [],
    'Não foi possível carregar os e-mails cadastrados. Escreva o endereço à mão.',
  );
  const vazia = valor?.length === 0 ? 'Para escolher de uma lista, cadastre em Administrador → E-mails cadastrados.' : '';
  return { contatos: valor ?? [], aviso: erro || vazia };
}

/**
 * Caixa "Adicionar da lista…" embaixo do Para / Cc: escolhe um e-mail cadastrado e ele entra no campo.
 * O campo continua livre para escrever à mão. Sem nada cadastrado, mostra o aviso (se vier).
 */
export function EscolherContato(p: { campo: string; valor: string; contatos: ContatoEmail[]; aviso?: string; aoEscolher: (novo: string) => void }) {
  if (!p.contatos.length) return p.aviso ? <p className="pendente-detalhe">{p.aviso}</p> : null;
  const ja = new Set(listaEmails(p.valor));
  return (
    <select
      className="escolher-contato"
      aria-label={`Adicionar ao ${p.campo} um e-mail cadastrado`}
      value=""
      onChange={(e) => e.target.value && p.aoEscolher(adicionarEndereco(p.valor, e.target.value))}
    >
      <option value="">+ Adicionar da lista…</option>
      {p.contatos.map((c) => (
        <option key={c.id} value={c.email} disabled={emailsDoContato(c).every((x) => ja.has(x))}>
          {c.nome} ({c.email})
        </option>
      ))}
    </select>
  );
}
