import { useEffect, useState, type FormEvent } from 'react';
import { buscarProducaoDoPeriodo } from '../../data/producao';
import { buscarQapDoDia, observarEnvioQap, pedirEnvioQap } from '../../data/qap';
import { formatarData, hojeISO, somarDias } from '../../domain/datas';
import { rotuloNatureza, textoQuantidade } from '../../domain/producao';
import {
  assuntoPadraoQap,
  compilarQap,
  EMAILS_QAP,
  erroEnvioQap,
  LIMITE_CORPO,
  LINHAS_QAP,
  RELATOS_QAP,
  situacaoDoDia,
  todasLancaram,
  type EnvioQap,
  type QapCompilado,
  type SituacaoUnidade,
} from '../../domain/qap';
import { db } from '../../lib/firebase';
import { cutucarMotor } from '../../lib/motor';
import { quemSou } from '../../lib/quemSou';
import { useAoVivo } from '../../lib/useAoVivo';
import { Campo } from '../Campo';
import { Mensagem } from '../Mensagem';

// Sala de Operações do batalhão → QAP do dia: confere se todas as Salas das Cias/FT lançaram o dia de serviço,
// compila o Quadro de Atividades do Policiamento a partir do banco, deixa ajustar e escrever a mensagem e pede o envio.
// O motor preenche a aba do dia na planilha do mês e manda pelo Gmail da P/3 aos dois e-mails do QAP.
// Lê o banco só ao abrir e ao clicar em Conferir (~2 leituras por pelotão que lançou no dia).

type Dados = { situacao: SituacaoUnidade[]; compilado: QapCompilado; lancamentos: number };

const lerNumero = (t: string): number => {
  const v = t.trim().replace(',', '.');
  return v === '' ? 0 : /^\d+(\.\d{1,3})?$/.test(v) ? Number(v) : NaN;
};

export function QapDoDia() {
  const hoje = hojeISO();
  const [dia, setDia] = useState(somarDias(hoje, -1));
  const [carregando, setCarregando] = useState(false);
  const [erroLeitura, setErroLeitura] = useState('');
  const [dados, setDados] = useState<(Dados & { dia: string }) | null>(null);
  const [numeros, setNumeros] = useState<Record<string, string>>({});
  const [textos, setTextos] = useState<Record<string, string>>({});
  const [assunto, setAssunto] = useState('');
  const [corpo, setCorpo] = useState('');
  const [mesmoAssim, setMesmoAssim] = useState(false);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');
  const [enviando, setEnviando] = useState(false);
  const envio = useAoVivo<EnvioQap | null>((ok, e) => (dados ? observarEnvioQap(db, dados.dia, ok, e) : (ok(null), () => undefined)), [dados?.dia]);

  async function conferir(d: string) {
    setCarregando(true);
    setErroLeitura('');
    setAviso('');
    setErro('');
    try {
      const [lancamentos, qaps] = await Promise.all([buscarProducaoDoPeriodo(db, d, d), buscarQapDoDia(db, d)]);
      const compilado = compilarQap(lancamentos, qaps, rotuloNatureza);
      setDados({ dia: d, situacao: situacaoDoDia(lancamentos, d), compilado, lancamentos: lancamentos.length });
      setNumeros(
        Object.fromEntries(LINHAS_QAP.map((l) => [String(l.linha), textoQuantidade(compilado.valores[String(l.linha)] ?? 0, l.decimal) || '0'])),
      );
      setTextos({ ...compilado.textos });
      setAssunto(assuntoPadraoQap(d));
      setMesmoAssim(false);
    } catch {
      setErroLeitura('Não foi possível ler os lançamentos do dia. Tente de novo.');
    }
    setCarregando(false);
  }

  useEffect(() => {
    void conferir(somarDias(hojeISO(), -1));
  }, []);

  async function enviar(ev: FormEvent) {
    ev.preventDefault();
    if (!dados) return;
    setAviso('');
    const valores = Object.fromEntries(Object.entries(numeros).map(([k, v]) => [k, lerNumero(v)]));
    const problema = erroEnvioQap({ dia: dados.dia, assunto, corpo, valores, hoje });
    if (problema) return setErro(problema);
    if (!todasLancaram(dados.situacao) && !mesmoAssim) return setErro('Ainda falta lançamento. Marque "Enviar mesmo assim" para enviar com o que já foi lançado.');
    setErro('');
    setEnviando(true);
    try {
      const textosLimpos = Object.fromEntries(Object.entries(textos).filter(([, v]) => v.trim()).map(([k, v]) => [k, v.trim()]));
      const por = quemSou() ?? 'Sala de Operações';
      await pedirEnvioQap(db, { dia: dados.dia, assunto, corpo, valores, textos: textosLimpos, ocorrencias: dados.compilado.ocorrencias, por });
      cutucarMotor();
      setAviso('Pedido enviado. O portal preenche a planilha e manda o e-mail em instantes; acompanhe abaixo.');
    } catch {
      setErro('Não foi possível pedir o envio (pode já estar sendo enviado). Tente de novo em instantes.');
    }
    setEnviando(false);
  }

  const st = envio.valor;
  const ocupadoMotor = st?.status === 'pedido' || st?.status === 'enviando';
  const faltam = dados ? dados.situacao.filter((s) => s.faltaDia || s.faltaNoite) : [];

  return (
    <section className="painel painel-estreito" aria-label="QAP do dia">
      <div className="painel-cabecalho">
        <h2>QAP do dia</h2>
      </div>
      <p className="item-info">
        Confira se todas as Salas de Operações lançaram o dia de serviço (o turno da noite conta no dia em que começou). O quadro sai do que as Cias
        lançaram; ajuste se precisar, escreva a mensagem e envie. A planilha do mês é preenchida e vai anexada para {EMAILS_QAP.join(' e ')}.
      </p>

      <form
        className="filtros-estatistica filtros-resultados"
        onSubmit={(e) => {
          e.preventDefault();
          void conferir(dia);
        }}
        aria-label="Escolher o dia"
      >
        <Campo rotulo="Dia de serviço">
          <input type="date" value={dia} max={somarDias(hoje, -1)} onChange={(e) => setDia(e.target.value)} />
        </Campo>
        <button className="botao" type="submit" disabled={carregando || !/^\d{4}-\d{2}-\d{2}$/.test(dia) || dia >= hoje}>
          {carregando ? 'Conferindo…' : 'Conferir'}
        </button>
      </form>
      {erroLeitura && (
        <p className="mensagem erro" role="alert">
          {erroLeitura}
        </p>
      )}
      {carregando && !dados && <p className="carregando">Carregando…</p>}

      {dados && (
        <>
          <h3 className="titulo-secao">Quem lançou em {formatarData(dados.dia)}</h3>
          <ul className="lista-pendencias" aria-label="Lançamentos por unidade">
            {dados.situacao.map((s) => (
              <li key={s.unidadeId}>
                <strong>{s.sigla}</strong>:{' '}
                {!s.faltaDia && !s.faltaNoite
                  ? `✅ ${s.lancamentos} lançamento(s)`
                  : `❌ falta ${[s.faltaDia && 'o turno do dia', s.faltaNoite && 'o turno da noite'].filter(Boolean).join(' e ')}`}
              </li>
            ))}
          </ul>
          {faltam.length > 0 ? (
            <p className="mensagem atencao" role="status">
              {faltam.length} unidade(s) ainda sem todos os lançamentos. Cobre a Sala da Cia e clique em Conferir de novo.
            </p>
          ) : (
            <p className="mensagem aviso" role="status">
              Todas as unidades lançaram o dia.
            </p>
          )}

          {st && (
            <p className={`mensagem ${st.status === 'erro' ? 'erro' : st.status === 'enviado' ? 'aviso' : 'atencao'}`} role="status">
              {st.status === 'enviado' && (
                <>
                  ✅ QAP de {formatarData(dados.dia)} enviado{st.enviadoEm ? ` em ${new Date(st.enviadoEm).toLocaleString('pt-BR')}` : ''}.{' '}
                  {st.planilhaUrl && (
                    <a href={st.planilhaUrl} target="_blank" rel="noreferrer">
                      Abrir planilha do mês
                    </a>
                  )}
                </>
              )}
              {ocupadoMotor && '⏳ Preenchendo a planilha e enviando o e-mail…'}
              {st.status === 'erro' && `❌ Não foi enviado: ${st.erro ?? 'erro no motor'}. Corrija e envie de novo.`}
            </p>
          )}

          <form onSubmit={enviar} noValidate aria-label="Quadro e e-mail do QAP">
            <h3 className="titulo-secao">Quadro (coluna 8M)</h3>
            <div className="tabela-rolagem">
              <table className="tabela-icc tabela-producao tabela-qap" aria-label="Quadro de Atividades do Policiamento">
                <thead>
                  <tr>
                    <th scope="col">Item</th>
                    <th scope="col">8M</th>
                  </tr>
                </thead>
                <tbody>
                  {LINHAS_QAP.map((l) => {
                    const k = String(l.linha);
                    return (
                      <tr key={k}>
                        <th scope="row" title={`Vem de: ${l.origem}`}>
                          {l.rotulo}
                        </th>
                        <td>
                          <input
                            className="entrada-qap"
                            aria-label={l.rotulo}
                            inputMode={l.decimal ? 'decimal' : 'numeric'}
                            value={numeros[k] ?? ''}
                            aria-invalid={Number.isNaN(lerNumero(numeros[k] ?? '')) || undefined}
                            onChange={(e) => {
                              const v = e.target.value;
                              setNumeros((n) => ({ ...n, [k]: v }));
                            }}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <h3 className="titulo-secao">Relatos</h3>
            {RELATOS_QAP.map((r) => (
              <Campo key={r.id} rotulo={`Relato · ${r.rotulo}`}>
                <textarea
                  rows={2}
                  placeholder="Sem ocorrência (fica o modelo da planilha)"
                  value={textos[String(r.linha)] ?? ''}
                  onChange={(e) => {
                    const v = e.target.value;
                    setTextos((t) => ({ ...t, [String(r.linha)]: v }));
                  }}
                />
              </Campo>
            ))}

            <h3 className="titulo-secao">Ocorrências / Indiciado / Sindicado ({dados.compilado.ocorrencias.length})</h3>
            {dados.compilado.ocorrencias.length === 0 ? (
              <p className="vazio">Nenhum flagrante anotado no dia.</p>
            ) : (
              <ul className="lista-taloes" aria-label="Ocorrências do dia">
                {dados.compilado.ocorrencias.map((o, i) => (
                  <li key={i}>
                    <span>
                      {o[0]} · {o[1]}
                      {o[2] ? ` · ${o[2]}` : ''} · BOPM {o[3] || '—'} · BOPC {o[4] || '—'}
                      {o[5] ? ` · ${o[5]}` : ''} · {o[6]}
                    </span>
                  </li>
                ))}
              </ul>
            )}

            <h3 className="titulo-secao">E-mail</h3>
            <p className="item-info">
              Para: <strong>{EMAILS_QAP.join(', ')}</strong> (enviado pelo Gmail da P/3, com a planilha do mês anexada).
            </p>
            <Campo rotulo="Assunto" obrigatorio>
              <input value={assunto} maxLength={200} onChange={(e) => setAssunto(e.target.value)} />
            </Campo>
            <Campo rotulo="Mensagem" obrigatorio>
              <textarea rows={6} maxLength={LIMITE_CORPO} placeholder="Escreva a mensagem do e-mail." value={corpo} onChange={(e) => setCorpo(e.target.value)} />
            </Campo>
            {faltam.length > 0 && (
              <label className="campo-check-linha">
                <input type="checkbox" checked={mesmoAssim} onChange={(e) => setMesmoAssim(e.target.checked)} /> Enviar mesmo assim (falta lançamento)
              </label>
            )}
            <Mensagem tipo="erro">{erro}</Mensagem>
            <Mensagem tipo="aviso">{aviso}</Mensagem>
            <div className="barra-acoes">
              <button className="botao destaque" type="submit" disabled={enviando || ocupadoMotor}>
                {enviando ? 'Pedindo…' : st?.status === 'enviado' ? 'Compilar e enviar de novo' : 'Compilar planilha e enviar por e-mail'}
              </button>
            </div>
          </form>
        </>
      )}
    </section>
  );
}
