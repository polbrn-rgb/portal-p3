import type { ReactNode } from 'react';

/** Mensagem do portal abaixo de um formulário ou lista: erro (lido na hora pelo leitor de tela) ou aviso. Sem texto, não aparece. */
export function Mensagem({ tipo, children }: { tipo: 'erro' | 'aviso'; children: ReactNode }) {
  if (!children) return null;
  return (
    <p className={`mensagem ${tipo}`} role={tipo === 'erro' ? 'alert' : 'status'}>
      {children}
    </p>
  );
}
