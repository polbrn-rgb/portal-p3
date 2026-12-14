import { useState, type ReactNode } from 'react';
import { observarModelosMapa, salvarModeloMapa, type ModelosMapa } from '../../data/mapaForca';
import { formatarData, hojeISO } from '../../domain/datas';
import {
  diasComErro,
  diasDoPeriodo,
  erroDoPeriodo,
  GRUPOS_MAPA,
  mapaVazio,
  textoDoLancamento,
  validarMapa,
  type DadosMapa,
  type ErrosMapa,
} from '../../domain/mapaForca';
import { db } from '../../lib/firebase';
import { useAoVivo } from '../../lib/useAoVivo';
import { Campo } from '../Campo';
import { Mensagem } from '../Mensagem';

// Operações → Mapa Força: preenche uma vez, escolhe até que dia e marca os dias diferentes.
// "Copiar lançamento" leva tudo para o favorito "Lançar Mapa Força", que lança dia por dia no SICOORDOP.

export function MapaForca() {
  const modelos = useAoVivo<ModelosMapa>((ok, erro) => observarModelosMapa(db, ok, erro), [], 'Não foi possível carregar os padrões salvos.');
  const [de, setDe] = useState(hojeISO());
  const [ate, setAte] = useState(hojeISO());
  const [padrao, setPadrao] = useState<DadosMapa>(mapaVazio);
  const [diferentes, setDiferentes] = useState<Record<string, DadosMapa>>({});
  const [dia, setDia] = useState('');
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState('');

  const dias = diasDoPeriodo(de, ate);
  const doDia = dia && dias.includes(dia) ? dia : '';
  const lancamento = { de, ate, padrao, diferentes: Object.fromEntries(Object.entries(diferentes).filter(([d]) => dias.includes(d))) };
  const nDiferentes = Object.keys(lancamento.diferentes).length;

  function mudarPadrao(d: DadosMapa) {
    // Operação com padrão salvo: já vem com os números, horário e locais da última vez.
    const salvo = d.operacao !== padrao.operacao ? modelos.valor?.[d.operacao.trim().toUpperCase()] : undefined;
    setPadrao(salvo ? { ...salvo, operacao: d.operacao } : d);
  }

  async function copiar() {
    setAviso('');
    const errosPeriodo = erroDoPeriodo(de, ate);
    const comErro = diasComErro(lancamento);
    if (errosPeriodo || comErro.length) {
      return setErro(errosPeriodo || `Corrija os dados de: ${comErro.map((d) => formatarData(d).slice(0, 5)).join(', ')}.`);
    }
    setErro('');
    try {
      await navigator.clipboard.writeText(textoDoLancamento(lancamento));
      setAviso(`Lançamento de ${dias.length} ${dias.length === 1 ? 'dia' : 'dias'} copiado. No SICOORDOP, abra Mapa Força → Inserção e clique no favorito "Lançar Mapa Força".`);
    } catch {
      return setErro('Não foi possível copiar. Tente de novo.');
    }
    salvarModeloMapa(db, padrao).catch(() => setAviso((a) => `${a} (O padrão da operação não foi salvo.)`));
  }

  return (
    <section className="painel">
      <div className="painel-cabecalho">
        <h2>Mapa Força</h2>
      </div>
      <p className="ajuda-pendentes">Preencha uma vez, escolha até que dia lançar e marque só os dias que forem diferentes.</p>

      <fieldset className="cartao grupo">
        <legend>Período</legend>
        <div className="grade">
          <Campo rotulo="De" obrigatorio>
            <input type="date" value={de} onChange={(e) => setDe(e.target.value)} />
          </Campo>
          <Campo rotulo="Até" obrigatorio>
            <input type="date" value={ate} min={de} onChange={(e) => setAte(e.target.value)} />
          </Campo>
        </div>
        <p className="ajuda-pendentes">
          {erroDoPeriodo(de, ate) || `${dias.length} ${dias.length === 1 ? 'dia' : 'dias'}${nDiferentes ? `, ${nDiferentes} diferente${nDiferentes > 1 ? 's' : ''}` : ''}. Toque num dia para mudar só ele.`}
        </p>
        <div className="chips-cias" role="group" aria-label="Dias do período">
          {dias.map((d) => (
            <button
              key={d}
              type="button"
              aria-pressed={d === doDia}
              className={`chip-cia ${d === doDia ? 'chip-enviado' : lancamento.diferentes[d] ? 'chip-gravado' : ''}`}
              onClick={() => setDia(d === doDia ? '' : d)}
            >
              {formatarData(d).slice(0, 5)}
              {lancamento.diferentes[d] ? ' ✏️' : ''}
            </button>
          ))}
        </div>
      </fieldset>

      {doDia ? (
        <FormMapa
          titulo={`Dia ${formatarData(doDia)}`}
          valor={diferentes[doDia] ?? padrao}
          aoMudar={(d) => setDiferentes((x) => ({ ...x, [doDia]: d }))}
          rodape={
            diferentes[doDia] ? (
              <button className="botao secundario" type="button" onClick={() => setDiferentes(({ [doDia]: _, ...resto }) => resto)}>
                Voltar ao padrão
              </button>
            ) : (
              <p className="ajuda-pendentes">Este dia segue o padrão. Mude qualquer campo para ele ficar diferente.</p>
            )
          }
        />
      ) : (
        <FormMapa titulo="Padrão (todos os dias)" valor={padrao} aoMudar={mudarPadrao} operacoes={Object.keys(modelos.valor ?? {})} />
      )}

      <Mensagem tipo="erro">{erro || modelos.erro}</Mensagem>
      <Mensagem tipo="aviso">{aviso}</Mensagem>
      <div className="barra-acoes">
        <button className="botao destaque" type="button" onClick={copiar}>
          📋 Copiar lançamento ({dias.length} {dias.length === 1 ? 'dia' : 'dias'})
        </button>
      </div>
    </section>
  );
}

function FormMapa(p: { titulo: string; valor: DadosMapa; aoMudar: (d: DadosMapa) => void; operacoes?: string[]; rodape?: ReactNode }) {
  const v = p.valor;
  const erros: ErrosMapa = validarMapa(v);
  const mudar = (parte: Partial<DadosMapa>) => p.aoMudar({ ...v, ...parte });
  const texto = (k: 'operacao' | 'cia' | 'gp' | 'municipio', rotulo: string, erro?: string) => (
    <Campo rotulo={rotulo} erro={erro} obrigatorio={k === 'operacao' || k === 'municipio'}>
      <input value={v[k]} list={k === 'operacao' ? 'operacoes-mapa' : undefined} onChange={(e) => mudar({ [k]: e.target.value })} />
    </Campo>
  );
  return (
    <fieldset className="cartao grupo">
      <legend>{p.titulo}</legend>
      <div className="grade">
        {texto('operacao', 'Operação', v.operacao ? erros.operacao : undefined)}
        {texto('municipio', 'Município', erros.municipio)}
        {texto('cia', 'Cia')}
        {texto('gp', 'GP/Pel')}
        <Campo rotulo="Início às" erro={erros.horario}>
          <input type="time" value={v.inicio} onChange={(e) => mudar({ inicio: e.target.value })} />
        </Campo>
        <Campo rotulo="Término às">
          <input type="time" value={v.termino} onChange={(e) => mudar({ termino: e.target.value })} />
        </Campo>
      </div>
      <datalist id="operacoes-mapa">{p.operacoes?.map((o) => <option key={o} value={o} />)}</datalist>
      {GRUPOS_MAPA.map((g) => (
        <div key={g.titulo} role="group" aria-label={g.titulo}>
          <h3>{g.titulo}</h3>
          <div className="grade-postos">
            {g.itens.map((i) => (
              <Campo key={i} rotulo={i}>
                <input inputMode="numeric" value={v.qtd[i] ?? ''} onChange={(e) => mudar({ qtd: { ...v.qtd, [i]: e.target.value } })} />
              </Campo>
            ))}
          </div>
        </div>
      ))}
      <Mensagem tipo="erro">{erros.qtd}</Mensagem>
      <div className="grade">
        <Campo rotulo="Câmera Policial Portátil (COP)" obrigatorio>
          <select value={v.cop ? 'SIM' : 'NAO'} onChange={(e) => mudar({ cop: e.target.value === 'SIM' })}>
            <option value="SIM">SIM</option>
            <option value="NAO">NÃO</option>
          </select>
        </Campo>
        {v.cop && (
          <Campo rotulo="Quantidade de COP utilizada" obrigatorio erro={v.qtdCop ? erros.qtdCop : undefined}>
            <input inputMode="numeric" value={v.qtdCop} onChange={(e) => mudar({ qtdCop: e.target.value })} />
          </Campo>
        )}
      </div>
      <Campo rotulo="Locais (um por linha; sem acento, Ç ou ponto)" obrigatorio>
        <textarea rows={3} value={v.locais} placeholder="AREA DO BATALHAO" onChange={(e) => mudar({ locais: e.target.value })} />
      </Campo>
      {p.rodape}
    </fieldset>
  );
}
