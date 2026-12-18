import { useEffect, useRef, useState, type ReactNode } from 'react';
import { observarConfigMapa, pedirNumerosNaPlanilha, salvarModeloMapa, type ConfigMapa } from '../../data/mapaForca';
import { formatarData, hojeISO } from '../../domain/datas';
import {
  chaveMapa,
  CIAS_SICOORDOP,
  dadosDoDia,
  diasComErro,
  diasDoPeriodo,
  erroDoPeriodo,
  erroEnvioNumeros,
  GPS_SICOORDOP,
  GRUPOS_MAPA,
  mapaVazio,
  OPERACOES_SICOORDOP,
  numerosDoLog,
  pedeObsCop,
  textoDoLancamento,
  validarMapa,
  type DadosMapa,
  type ErrosMapa,
} from '../../domain/mapaForca';
import { linkFavoritoMapaForca } from '../../lib/favoritoMapaForca';
import { db } from '../../lib/firebase';
import { normalizarLinkPlanilha } from '../../domain/planilhas';
import { useAoVivo } from '../../lib/useAoVivo';
import { Campo } from '../Campo';
import { Mensagem } from '../Mensagem';

// Operações → Mapa Força: preenche uma vez, escolhe até que dia e marca os dias diferentes.
// "Copiar lançamento" leva tudo para o favorito "Lançar Mapa Força", que lança dia por dia no SICOORDOP.

export function MapaForca() {
  const config = useAoVivo<ConfigMapa>((ok, erro) => observarConfigMapa(db, ok, erro), [], 'Não foi possível carregar os padrões salvos.');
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
    const salvo = d.operacao !== padrao.operacao ? config.valor?.modelos[d.operacao] : undefined;
    setPadrao(salvo ? { ...mapaVazio(), ...salvo, operacao: d.operacao } : d);
  }

  async function copiar() {
    setAviso('');
    const errosPeriodo = erroDoPeriodo(de, ate);
    const comErro = diasComErro(lancamento);
    if (errosPeriodo || comErro.length) {
      return setErro(errosPeriodo ||
          `Corrija os dados de ${comErro.map((d) => formatarData(d).slice(0, 5)).join(', ')}: ${Object.values(validarMapa(dadosDoDia(lancamento, comErro[0]))).join(' ')}`);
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
          topo={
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
        <FormMapa titulo="Padrão (todos os dias)" valor={padrao} aoMudar={mudarPadrao} />
      )}

      <Mensagem tipo="erro">{erro || config.erro}</Mensagem>
      <Mensagem tipo="aviso">{aviso}</Mensagem>
      <div className="barra-acoes">
        <button className="botao destaque" type="button" onClick={copiar}>
          📋 Copiar lançamento ({dias.length} {dias.length === 1 ? 'dia' : 'dias'})
        </button>
      </div>
      <Favorito />
      <Numeros operacao={padrao.operacao} config={config.valor} />
    </section>
  );
}

/** Instruções e o link do favorito (o React não deixa pôr "javascript:" no href: vai pela referência). */
function Favorito() {
  const link = useRef<HTMLAnchorElement>(null);
  useEffect(() => link.current?.setAttribute('href', linkFavoritoMapaForca()), []);
  return (
    <details className="cartao grupo">
      <summary>Como lançar no SICOORDOP (no computador da intranet)</summary>
      <ol className="ajuda-pendentes">
        <li>
          Só na primeira vez: arraste este botão para a barra de favoritos do navegador:{' '}
          <a ref={link} className="botao secundario" onClick={(e) => e.preventDefault()}>
            🚓 Lançar Mapa Força
          </a>
        </li>
        <li>Aqui: preencha, escolha os dias e toque em <b>Copiar lançamento</b>.</li>
        <li>No SICOORDOP (logado): abra <b>Mapa Força → Inserção</b> e clique no favorito.</li>
        <li>Cole o lançamento (Ctrl+V) e clique em <b>Lançar</b>. Depois do primeiro dia ele pergunta se continua; no fim mostra o nº de cada mapa.</li>
        <li>No fim o resultado fica selecionado na caixa: copie (Ctrl+C) e cole abaixo, em <b>Números na planilha de resultado</b>.</li>
      </ol>
    </details>
  );
}

/** Nºs dos mapas (resultado do favorito) -> linha 2 da planilha de resultado, embaixo da data (o motor grava). */
function Numeros(p: { operacao: string; config?: ConfigMapa }) {
  const [link, setLink] = useState<string | null>(null);
  const [texto, setTexto] = useState('');
  const [erro, setErro] = useState('');
  const salvo = p.config?.planilhas[p.operacao] ?? '';
  const envio = p.config?.envios[chaveMapa(p.operacao)];
  useEffect(() => setLink(null), [p.operacao]);

  async function enviar() {
    const planilha = normalizarLinkPlanilha(link ?? salvo);
    const numeros = numerosDoLog(texto);
    const e = p.operacao ? erroEnvioNumeros(planilha, numeros) : 'Escolha a operação no padrão.';
    setErro(e);
    if (e || !planilha) return;
    try {
      await pedirNumerosNaPlanilha(db, p.operacao, planilha, numeros);
      setTexto('');
    } catch {
      setErro('Não foi possível enviar. Tente de novo.');
    }
  }

  return (
    <fieldset className="cartao grupo">
      <legend>Números na planilha de resultado</legend>
      <p className="ajuda-pendentes">O motor põe o nº de cada mapa na linha 2, embaixo da data (linha 1), em qualquer aba. Célula já preenchida não muda.</p>
      <Campo rotulo="Planilha de resultado (link)" obrigatorio>
        <input inputMode="url" value={link ?? salvo} onChange={(e) => setLink(e.target.value)} placeholder="https://docs.google.com/spreadsheets/d/…" />
      </Campo>
      <Campo rotulo="Resultado do favorito (cole aqui)" obrigatorio>
        <textarea rows={4} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="✅ 01/12/2026: mapa nº 21628170" />
      </Campo>
      <Mensagem tipo="erro">{erro || (envio?.status === 'erro' ? envio.resultado : '')}</Mensagem>
      <Mensagem tipo="aviso">
        {envio?.status === 'pedido' ? `Enviado: ${Object.keys(envio.numeros).length} nº(s). O motor grava em até 10 minutos.` : envio?.status === 'gravado' ? envio.resultado : ''}
      </Mensagem>
      <button className="botao" type="button" disabled={envio?.status === 'pedido'} onClick={enviar}>
        📊 Enviar para a planilha
      </button>
    </fieldset>
  );
}

function FormMapa(p: { titulo: string; valor: DadosMapa; aoMudar: (d: DadosMapa) => void; topo?: ReactNode }) {
  const v = p.valor;
  const erros: ErrosMapa = validarMapa(v);
  const mudar = (parte: Partial<DadosMapa>) => p.aoMudar({ ...v, ...parte });
  const lista = (k: 'operacao' | 'cia' | 'gp', rotulo: string, opcoes: readonly (readonly [string, string])[], erro?: string) => (
    <Campo rotulo={rotulo} erro={erro} obrigatorio>
      <select value={v[k]} onChange={(e) => mudar({ [k]: e.target.value })}>
        {opcoes.map(([valor, nome]) => (
          <option key={valor} value={valor}>
            {nome}
          </option>
        ))}
      </select>
    </Campo>
  );
  return (
    <fieldset className="cartao grupo">
      <legend>{p.titulo}</legend>
      {p.topo}
      <div className="grade">
        {lista('operacao', 'Operação', [['', 'Escolha…'], ...OPERACOES_SICOORDOP.map((o) => [o, o] as const)], erros.operacao)}
        <Campo rotulo="Município" erro={erros.municipio} obrigatorio>
          <input value={v.municipio} onChange={(e) => mudar({ municipio: e.target.value })} />
        </Campo>
        {lista('cia', 'Cia', CIAS_SICOORDOP)}
        {lista('gp', 'GP/Pel', GPS_SICOORDOP)}
        <Campo rotulo="Início às" erro={erros.horario}>
          <input type="time" value={v.inicio} onChange={(e) => mudar({ inicio: e.target.value })} />
        </Campo>
        <Campo rotulo="Término às">
          <input type="time" value={v.termino} onChange={(e) => mudar({ termino: e.target.value })} />
        </Campo>
      </div>
      {GRUPOS_MAPA.map((g) => (
        <div key={g.titulo} role="group" aria-label={g.titulo}>
          <h3>{g.titulo}</h3>
          <div className="grade-postos">
            {g.itens.map(([c, rotulo]) => (
              <Campo key={c} rotulo={rotulo}>
                <input inputMode="numeric" maxLength={4} value={v.qtd[c] ?? ''} onChange={(e) => mudar({ qtd: { ...v.qtd, [c]: e.target.value } })} />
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
        <Campo rotulo="Quantidade de COP utilizada" obrigatorio erro={erros.qtdCop}>
          <input inputMode="numeric" maxLength={3} value={v.qtdCop} onChange={(e) => mudar({ qtdCop: e.target.value })} />
        </Campo>
      </div>
      {!v.cop && (
        <Campo rotulo="Motivo (sem COP)" obrigatorio erro={erros.motivoCop}>
          <textarea rows={2} maxLength={255} value={v.motivoCop} onChange={(e) => mudar({ motivoCop: e.target.value })} />
        </Campo>
      )}
      {pedeObsCop(v) && (
        <Campo rotulo="Observação (menos COP que o efetivo)" obrigatorio erro={erros.obsCop}>
          <textarea rows={2} maxLength={500} value={v.obsCop} onChange={(e) => mudar({ obsCop: e.target.value })} />
        </Campo>
      )}
      <Campo rotulo="Locais (um por linha; sem acento, Ç ou ponto)" obrigatorio erro={erros.locais}>
        <textarea rows={3} value={v.locais} placeholder="AREA DO BATALHAO" onChange={(e) => mudar({ locais: e.target.value })} />
      </Campo>
    </fieldset>
  );
}
