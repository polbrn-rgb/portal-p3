import { useState, type FormEvent } from 'react';
import type { Firestore } from 'firebase/firestore';
import { alterarEmailsBloqueados, observarEmailsBloqueados } from '../../data/emails';
import { novosBloqueios } from '../../domain/emailBloqueado';
import { cutucarMotor } from '../../lib/motor';
import { useAoVivo } from '../../lib/useAoVivo';
import { Campo } from '../Campo';

/** Remetentes que não entram nas Demandas Pendentes (o motor confere a cada rodada). */
export function AdminEmailsBloqueados({ db }: { db: Firestore }) {
  const lista = useAoVivo<string[]>((ok, erro) => observarEmailsBloqueados(db, ok, erro), [db], 'Não foi possível carregar os e-mails bloqueados.');
  const [texto, setTexto] = useState('');
  const [erro, setErro] = useState('');
  const [mensagem, setMensagem] = useState('');
  const [salvando, setSalvando] = useState(false);
  const itens = lista.valor ?? [];

  async function gravar(mudar: (atual: string[]) => string[], aviso: string): Promise<boolean> {
    setSalvando(true);
    try {
      await alterarEmailsBloqueados(db, mudar);
      setMensagem(aviso);
      return true;
    } catch {
      setMensagem('Não foi possível salvar. Confira a internet e tente de novo.');
      return false;
    } finally {
      setSalvando(false);
    }
  }

  async function bloquear(e: FormEvent) {
    e.preventDefault();
    setMensagem('');
    const r = novosBloqueios(texto, itens);
    setErro(r.erro ?? '');
    if (r.erro) return;
    const aviso = r.novos.length > 1 ? `${r.novos.length} e-mails bloqueados.` : 'E-mail bloqueado.';
    if (await gravar((atual) => [...atual, ...r.novos], aviso)) setTexto('');
  }

  async function desbloquear(item: string) {
    if (!window.confirm(`Desbloquear ${item}? Os e-mails dele dos últimos 30 dias e os próximos entram nas Demandas Pendentes.`)) return;
    setErro('');
    const aviso = 'E-mail desbloqueado. Os e-mails dos últimos 30 dias voltam para as Demandas Pendentes em alguns minutos.';
    if (await gravar((atual) => atual.filter((x) => x !== item), aviso)) cutucarMotor();
  }

  return (
    <section className="painel">
      <div className="cartao grupo contatos-email" role="region" aria-label="E-mails bloqueados">
        <h3>E-mails bloqueados</h3>
        <p className="pendente-detalhe">
          Todo e-mail que chega no Gmail do portal entra nas Demandas Pendentes, menos os destes remetentes. Vale o endereço
          inteiro (fulano@exemplo.com) ou o domínio todo (@exemplo.com). Bloquear não apaga o que já entrou.
          Ao desbloquear, voltam os e-mails dos últimos 30 dias que ficaram de fora.
        </p>
        <form className="form-atalho-email form-contato" onSubmit={bloquear} noValidate aria-label="Bloquear e-mail">
          <Campo rotulo="E-mail ou domínio" obrigatorio erro={erro}>
            <input
              type="text"
              inputMode="email"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              value={texto}
              placeholder="fulano@exemplo.com; @outro.com"
              onChange={(e) => setTexto(e.target.value)}
            />
          </Campo>
          <p className="pendente-detalhe">Mais de um de uma vez: separe com ponto e vírgula (;).</p>
          <div className="acoes-linha">
            <button className="botao destaque" type="submit" disabled={salvando || !lista.valor}>
              {salvando ? 'Salvando…' : 'Bloquear'}
            </button>
          </div>
        </form>
        {lista.erro && <p className="mensagem erro">{lista.erro}</p>}
        {mensagem && (
          <p className={mensagem.startsWith('Não') ? 'mensagem erro' : 'mensagem aviso'} role="status">
            {mensagem}
          </p>
        )}
        <ul className="lista-modelos">
          {itens.map((item) => (
            <li key={item} className="item-modelo item-contato">
              <span className="texto-modelo">{item}</span>
              <div className="acoes-linha">
                <button className="botao-link" type="button" disabled={salvando} onClick={() => void desbloquear(item)}>
                  Desbloquear
                </button>
              </div>
            </li>
          ))}
          {lista.valor && itens.length === 0 && <li className="pendente-detalhe">Nenhum e-mail bloqueado.</li>}
        </ul>
      </div>
    </section>
  );
}
