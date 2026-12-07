import { observarContatosEmail } from '../../data/emails';
import { adicionarEndereco, emailsDoContato, type ContatoEmail } from '../../domain/contatoEmail';
import { listaEmails } from '../../domain/email';
import { db } from '../../lib/firebase';
import { useAoVivo } from '../../lib/useAoVivo';

/** E-mails cadastrados pelo Administrador (lista vazia enquanto carrega ou se não houver). */
export function useContatosEmail(): ContatoEmail[] {
  return useAoVivo<ContatoEmail[]>((ok, erro) => observarContatosEmail(db, ok, erro), []).valor ?? [];
}

/**
 * Caixa "Adicionar da lista…" embaixo do Para / Cc: escolhe um e-mail cadastrado e ele entra no campo.
 * O campo continua livre para escrever à mão. Sem nada cadastrado, não aparece.
 */
export function EscolherContato(p: { campo: string; valor: string; contatos: ContatoEmail[]; aoEscolher: (novo: string) => void }) {
  if (!p.contatos.length) return null;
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
