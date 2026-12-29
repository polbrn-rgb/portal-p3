import { observarDestinatarios } from '../../data/emails';
import { db } from '../../lib/firebase';
import { useAoVivo } from '../../lib/useAoVivo';

/** Botões embaixo do "Ao": um toque põe o destinatário cadastrado no campo, que continua livre para escrever à mão. */
export function EscolherDestinatario(p: { valor: string; aoEscolher: (novo: string) => void }) {
  const { valor: lista, erro } = useAoVivo<string[]>(
    (ok, falha) => observarDestinatarios(db, ok, falha),
    [],
    'Não foi possível carregar os destinatários cadastrados. Escreva à mão.',
  );
  if (erro) return <p className="pendente-detalhe">{erro}</p>;
  if (!lista) return null;
  if (!lista.length) return <p className="pendente-detalhe">Para ter opções prontas aqui, cadastre em Administrador → Destinatários.</p>;
  return (
    <div className="opcoes-destinatario" role="group" aria-label="Destinatários cadastrados">
      {lista.map((d) => (
        <button key={d} type="button" aria-pressed={p.valor.trim() === d} onClick={() => p.aoEscolher(d)}>
          {d}
        </button>
      ))}
    </div>
  );
}
