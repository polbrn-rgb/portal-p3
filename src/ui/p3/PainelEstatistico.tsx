import { useEffect, useMemo, useState } from 'react';
import { demandasDoAno } from '../../data/estatisticas';
import { hojeISO } from '../../domain/datas';
import { filtrarPorCia, montarEstatisticas, type DemandaEstatistica } from '../../domain/estatisticas';
import { db } from '../../lib/firebase';
import { UNIDADES, type UnidadeId } from '../../domain/unidades';
import { Barras, Colunas } from '../Graficos';

const PRIMEIRO_ANO = 2026;

/** O "Dashboard" do numerador antigo, das demandas do portal no ano escolhido. */
export function PainelEstatistico() {
  const hoje = hojeISO();
  const anoAtual = Number(hoje.slice(0, 4));
  const [ano, setAno] = useState(anoAtual);
  const [cia, setCia] = useState<UnidadeId | ''>('');
  const [recarregar, setRecarregar] = useState(0);
  const [estado, setEstado] = useState<{ carregando: boolean; erro: string; lista: DemandaEstatistica[] }>({ carregando: true, erro: '', lista: [] });

  useEffect(() => {
    let vivo = true;
    setEstado((e) => ({ ...e, carregando: true, erro: '' }));
    demandasDoAno(db, ano, recarregar > 0)
      .then((lista) => vivo && setEstado({ carregando: false, erro: '', lista }))
      .catch(() => vivo && setEstado({ carregando: false, erro: 'Não foi possível carregar as estatísticas.', lista: [] }));
    return () => {
      vivo = false;
    };
  }, [ano, recarregar]);

  const est = useMemo(() => montarEstatisticas(cia ? filtrarPorCia(estado.lista, cia) : estado.lista, hoje), [estado.lista, cia, hoje]);
  const anos = Array.from({ length: Math.max(1, anoAtual - PRIMEIRO_ANO + 1) }, (_, i) => anoAtual - i);

  return (
    <section className="painel painel-estatistico" aria-label="Painel estatístico">
      <div className="painel-cabecalho">
        <h2>Painel estatístico</h2>
        <div className="filtros-estatistica">
          <label className="campo campo-compacto">
            Ano
            <select value={ano} onChange={(e) => setAno(Number(e.target.value))}>
              {anos.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </label>
          <label className="campo campo-compacto">
            Unidade
            <select value={cia} onChange={(e) => setCia(e.target.value as UnidadeId | '')}>
              <option value="">Batalhão todo</option>
              {UNIDADES.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.sigla}
                </option>
              ))}
            </select>
          </label>
          <button className="botao secundario" type="button" disabled={estado.carregando} onClick={() => setRecarregar((n) => n + 1)}>
            Atualizar
          </button>
        </div>
      </div>

      {estado.erro && (
        <p className="mensagem erro" role="alert">
          {estado.erro}
        </p>
      )}
      {estado.carregando && <p className="carregando">Carregando…</p>}
      {!estado.carregando && !estado.erro && est.total === 0 && <p className="vazio">Nenhuma demanda com entrada em {ano}{cia ? ` para a ${UNIDADES.find((u) => u.id === cia)?.sigla}` : ''}.</p>}

      {!estado.carregando && !estado.erro && est.total > 0 && (
        <>
          <div className="numeros-painel numeros-estatistica">
            <div className="numero-painel n-proximos">
              <strong>{est.total}</strong>
              <span>Total de demandas</span>
            </div>
            {ano === anoAtual && (
              <div className="numero-painel n-proximos">
                <strong>{est.doMes}</strong>
                <span>Entraram neste mês</span>
              </div>
            )}
            <div className="numero-painel n-cia">
              <strong>{est.emAberto}</strong>
              <span>Em aberto</span>
            </div>
            <div className="numero-painel n-hoje">
              <strong>{est.venceHoje}</strong>
              <span>Vencem hoje</span>
            </div>
            <div className="numero-painel n-atrasado">
              <strong>{est.atrasadas}</strong>
              <span>Atrasadas</span>
            </div>
          </div>

          <div className="grade-estatistica">
            {!cia && <Colunas titulo="Total por Cia" dados={est.porCia} />}
            <Barras titulo="Por status" dados={est.porStatus} />
            <Colunas titulo="Por mês de entrada" dados={est.porMes} destaque={ano === anoAtual ? Number(hoje.slice(5, 7)) - 1 : undefined} />
            <Barras titulo="Por responsável" dados={est.porResponsavel} />
            <Barras titulo="Por categoria" dados={est.porCategoria} />
            <Barras titulo="Por dia da semana (entrada)" dados={est.porDiaSemana} />
            <Barras titulo="Por tipo de saída" dados={est.porTipoSaida} />
          </div>
        </>
      )}
    </section>
  );
}
