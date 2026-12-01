import { observarDaDemanda } from '../../data/encaminhamentos';
import { formatarData } from '../../domain/datas';
import { ROTULO_ENC, type Encaminhamento } from '../../domain/encaminhamento';
import { siglaDoDestino, UNIDADES } from '../../domain/unidades';
import { db } from '../../lib/firebase';
import { useAoVivo } from '../../lib/useAoVivo';

const ORDEM = UNIDADES.map((u) => u.id as string);

/** Dentro da demanda: para quais Cias foi enviada e se já visualizaram (a P/3 não espera resposta). */
export function RespostasCias({ demandaId }: { demandaId: string }) {
  const encs = useAoVivo<Encaminhamento[]>((ok, erro) => observarDaDemanda(db, demandaId, ok, erro), [demandaId]);
  const lista = (encs.valor ?? [])
    .filter((e) => e.status !== 'cancelado')
    .sort((a, b) => ORDEM.indexOf(a.unidadeId) - ORDEM.indexOf(b.unidadeId));

  return (
    <fieldset className="cartao grupo bloco-largo">
      <legend>Enviada às Cias</legend>
      {encs.carregando && <p className="carregando">Carregando…</p>}
      {encs.erro && <p className="mensagem erro">{encs.erro}</p>}
      {!encs.carregando && lista.length === 0 && <p className="vazio">Nenhuma Cia nesta demanda.</p>}
      <ul className="lista">
        {lista.map((e) => {
          const sigla = siglaDoDestino(e.unidadeId);
          return (
            <li key={e.id}>
              <article className="resposta-cia" aria-label={`Envio ${sigla}`}>
                <header className="item-topo">
                  <strong>{sigla}</strong>
                  <span className={`selo enc-${e.status}`}>{ROTULO_ENC[e.status]}</span>
                </header>
                {e.prazoCia && <p className="item-info">Prazo da Cia {formatarData(e.prazoCia)}</p>}
                {/* Resposta de antes da mudança (hoje a Cia não responde mais). */}
                {e.resposta && <p className="texto-resposta">{e.resposta}</p>}
              </article>
            </li>
          );
        })}
      </ul>
    </fieldset>
  );
}
