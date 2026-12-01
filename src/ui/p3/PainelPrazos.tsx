import { useMemo } from 'react';
import { formatarData, hojeISO } from '../../domain/datas';
import { montarPainel, type Prazo } from '../../domain/painel';
import { useDemandasAbertas } from '../../lib/useDemandasAbertas';

function Numero({ rotulo, valor, classe, href }: { rotulo: string; valor: number; classe: string; href?: string }) {
  const conteudo = (
    <>
      <strong>{valor}</strong>
      <span>{rotulo}</span>
    </>
  );
  return href ? (
    <a className={`numero-painel ${classe}`} href={href}>
      {conteudo}
    </a>
  ) : (
    <div className={`numero-painel ${classe}`}>{conteudo}</div>
  );
}

function quando(p: Prazo): string {
  if (p.dias === 0) return 'hoje';
  if (p.dias === 1) return 'amanhã';
  return `em ${p.dias} dias`;
}

/** Painel da P/3: prazos num relance (usa a mesma leitura da lista). */
export function PainelPrazos() {
  const hoje = hojeISO();
  const abertas = useDemandasAbertas();
  const painel = useMemo(() => montarPainel(abertas.lista, hoje), [abertas.lista, hoje]);

  if (abertas.erro) {
    return (
      <p className="mensagem erro" role="alert">
        Não foi possível carregar o painel.
      </p>
    );
  }
  if (abertas.carregando) return <p className="carregando">Carregando…</p>;

  return (
    <>
    <section className="painel">
      <div className="painel-cabecalho">
        <h2>Painel de prazos</h2>
        <span className="item-info">{formatarData(hoje)}</span>
      </div>

      <div className="numeros-painel">
        <Numero rotulo="Atrasadas" valor={painel.atrasadas} classe="n-atrasado" href="#/demandas/atrasado" />
        <Numero rotulo="Vencem hoje" valor={painel.venceHoje} classe="n-hoje" href="#/demandas/vence_hoje" />
        <Numero rotulo="Próximos 3 dias" valor={painel.proximos3} classe="n-proximos" />
      </div>

      <div className="grade-painel">
        <div className="cartao grupo">
          <h3>Próximos prazos</h3>
          {painel.proximosPrazos.length === 0 && <p className="vazio">Nenhum prazo daqui para frente.</p>}
          <ul className="lista-prazos">
            {painel.proximosPrazos.map((p) => (
              <li key={`${p.demandaId}-${p.tipo}`}>
                <a href={`#/demanda/${p.demandaId}`}>
                  <span className="prazo-data">
                    {formatarData(p.data)} · {quando(p)}
                  </span>
                  <span>
                    <strong>Nº {p.numero}</strong> {p.saida}
                  </span>
                  <span className="item-info">Prazo {p.tipo}</span>
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
    </>
  );
}
