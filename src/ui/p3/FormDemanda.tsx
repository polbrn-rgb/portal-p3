import { type FormEvent, useEffect, useRef, useState } from 'react';
import {
  alterarStatus,
  atualizarDemanda,
  ConflitoEdicao,
  criarDemandaNumerada,
  obterDemanda,
  observarUltimaCia,
  PendenteJaResolvida,
} from '../../data/demandas';
import { obterPendente } from '../../data/pendentes';
import { edicaoPrecisaAutomacao, precisaAutomacao } from '../../domain/automacao';
import { hojeISO } from '../../domain/datas';
import {
  dadosDe,
  demandaVazia,
  normalizarDemanda,
  ROTULO_CAMPO,
  validarDemanda,
  type DadosDemanda,
  type Demanda,
  type ErrosDemanda,
  LIMITE_QUEM_ORDENOU,
  ORIGEM_ORDEM_VERBAL,
} from '../../domain/demanda';
import { RESPOSTAS, URL_PLANILHA_EVENTO } from '../../domain/listas';
import { opcoesDoCampo } from '../../domain/listasConfig';
import { demandaDaPendente, detalheDaPendente, oficiosDaPendente, ORIGEM_DO_TIPO, quandoChegou, type Pendente } from '../../domain/pendente';
import { ROTULO_SITUACAO, situacaoDaDemanda } from '../../domain/situacao';
import { ORDEM_DESTINOS, siglaDoDestino, UNIDADES, type DestinoId } from '../../domain/unidades';
import { db } from '../../lib/firebase';
import { cutucarMotor } from '../../lib/motor';
import { irPara } from '../../lib/navegacao';
import { useListas } from '../../lib/useListas';
import { RespostasCias } from './RespostasCias';
import { AgendaDaDemanda } from './Agenda';
import { StatusAutomacao } from './StatusAutomacao';
import { CampoPastaServidor, estadoPastaInicial, type EstadoPasta } from './PastaServidor';
import { pedirPastaServidor } from '../../data/pastasServidor';
import { temPastaServidor, validarPedido, type ErrosPasta } from '../../domain/pastaServidor';
import { BaixarPdf } from '../BaixarPdf';
import { ConteudoPendente } from './ListaPendentes';
import { useMeuResponsavel } from '../../lib/quemSou';
import { enviarEmailDemanda } from '../../data/emails';
import type { ErrosEmail } from '../../domain/email';
import { conferirRascunho, EmailDemanda, type RascunhoEmail } from './EmailDemanda';
import { Campo } from '../Campo';
import { ciaDaEscolta, escoltaVazia, montarEscolta, validarEscolta, type DadosEscolta, type ErrosEscolta } from '../../domain/escolta';
import { useAoVivo } from '../../lib/useAoVivo';
import { CamposEscolta } from './CamposEscolta';

export function NovaDemanda() {
  return <FormDemanda />;
}

/** "Criar demanda" a partir de uma pendente: formulário de demanda nova já preenchido. */
export function DestinarPendente({ id }: { id: string }) {
  const [pendente, setPendente] = useState<Pendente | null | undefined>(undefined);
  const [rodada, setRodada] = useState(0);
  useEffect(() => {
    obterPendente(db, id).then(setPendente, () => setPendente(null));
  }, [id, rodada]);

  if (pendente === undefined) return <p className="carregando">Carregando…</p>;
  if (pendente === null || pendente.status !== 'pendente') {
    return (
      <section className="painel">
        <p className="mensagem erro" role="alert">
          {pendente?.numeroDemanda
            ? `Esta pendente já virou a demanda nº ${pendente.numeroDemanda}.`
            : 'Esta pendente não está mais na lista.'}
        </p>
        <a href="#/pendentes">Voltar para Demandas Pendentes</a>
      </section>
    );
  }
  // Escolta com vários ofícios: depois de cada demanda, recarrega a pendente para o próximo ofício.
  return (
    <FormDemanda
      key={`${pendente.id}-${rodada}`}
      pendente={pendente}
      aoProximoOficio={() => {
        setPendente(undefined);
        setRodada((r) => r + 1);
      }}
    />
  );
}

function OrigemPendente({ pendente: p }: { pendente: Pendente }) {
  const detalhe = detalheDaPendente(p);
  return (
    <section className="cartao grupo origem-pendente" aria-label="Pendente de origem">
      <span className="item-topo">
        <span className={`selo selo-tipo-${p.tipo}`}>{ORIGEM_DO_TIPO[p.tipo]}</span>
        <span className="pendente-data">{quandoChegou(p)}</span>
      </span>
      <strong className="pendente-assunto">{p.assunto}</strong>
      {detalhe && <span className="pendente-detalhe">{detalhe}</span>}
      <ConteudoPendente pendente={p} />
    </section>
  );
}

export function EditarDemanda({ id }: { id: string }) {
  const [demanda, setDemanda] = useState<Demanda | null | undefined>(undefined);
  useEffect(() => {
    obterDemanda(db, id).then(setDemanda, () => setDemanda(null));
  }, [id]);

  if (demanda === undefined) return <p className="carregando">Carregando…</p>;
  if (demanda === null) {
    return (
      <section className="painel">
        <p className="mensagem erro" role="alert">
          Demanda nº {id} não encontrada.
        </p>
        <a href="#/demandas">Voltar para o Numerador</a>
      </section>
    );
  }
  if (demanda.status === 'excluido') {
    return (
      <section className="painel">
        <p className="mensagem erro" role="alert">
          A demanda nº {id} foi excluída.
        </p>
        <a href="#/demandas">Voltar para o Numerador</a>
      </section>
    );
  }
  return <FormDemanda key={demanda.id} existente={demanda} />;
}

const CHAVE_RESPONSAVEL = 'portalp3.responsavel';

// Como no painel do numerador: a demanda nova já vem com o último responsável usado neste aparelho.
function novaComResponsavel(): DadosDemanda {
  const nova = demandaVazia(hojeISO());
  try {
    const salvo = localStorage.getItem(CHAVE_RESPONSAVEL);
    // A lista de responsáveis é mantida pelo Administrador: o formulário só mostra o salvo se ele estiver ativo.
    if (salvo) nova.responsavel = salvo as DadosDemanda['responsavel'];
  } catch {
    /* sem armazenamento */
  }
  return nova;
}

function Registrada({
  numero,
  numeroDocumento,
  aoNova,
  dePendente,
  oficiosRestantes = 0,
  aoProximoOficio,
  aviso,
}: {
  numero: number;
  numeroDocumento?: string;
  aoNova: () => void;
  dePendente: boolean;
  oficiosRestantes?: number;
  aoProximoOficio?: () => void;
  aviso?: string;
}) {
  const [copiado, setCopiado] = useState(false);
  async function copiar() {
    try {
      await navigator.clipboard.writeText(numeroDocumento || String(numero));
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2500);
    } catch {
      /* navegador sem permissão de copiar */
    }
  }
  return (
    <section className="painel">
      <div className="cartao registrada" role="status">
        <p>Demanda registrada</p>
        <strong className="numero-gerado">{numeroDocumento || `Nº ${numero}`}</strong>
        {numeroDocumento && <span className="dica">Nº interno {numero}</span>}
        {aviso && <p className={aviso.startsWith('✉️') ? 'mensagem aviso' : 'mensagem erro'}>{aviso}</p>}
        <div className="acoes-linha">
          <button className="botao secundario" type="button" onClick={copiar}>
            {copiado ? 'Copiado!' : 'Copiar número'}
          </button>
          {oficiosRestantes > 0 && aoProximoOficio && (
            <button className="botao destaque" type="button" onClick={aoProximoOficio}>
              Próximo ofício ({oficiosRestantes} {oficiosRestantes === 1 ? 'restante' : 'restantes'})
            </button>
          )}
          {dePendente ? (
            <a className={oficiosRestantes > 0 ? 'botao secundario' : 'botao destaque'} href="#/pendentes">
              Próxima pendente
            </a>
          ) : (
            <button className="botao destaque" type="button" onClick={aoNova}>
              Lançar outra
            </button>
          )}
        </div>
        <a href="#/demandas">Ver lista</a>
      </div>
    </section>
  );
}

function FormDemanda({ existente, pendente, aoProximoOficio }: { existente?: Demanda; pendente?: Pendente; aoProximoOficio?: () => void }) {
  const [original, setOriginal] = useState<DadosDemanda>(() =>
    existente ? dadosDe(existente) : pendente ? demandaDaPendente(pendente, novaComResponsavel()) : novaComResponsavel(),
  );
  const [dados, setDados] = useState<DadosDemanda>(original);
  const listas = useListas();
  // Item retirado pelo Administrador: continua aparecendo só na demanda antiga que já o usa.
  const atual = (valor: string) => (existente ? valor : '');
  useEffect(() => {
    if (existente) return;
    setDados((d) =>
      d.responsavel && !opcoesDoCampo(listas, 'responsaveis').includes(d.responsavel) ? { ...d, responsavel: '' } : d,
    );
  }, [listas, existente]);
  // Login individual: a demanda nova já vem com o Responsável de quem está logado (pode trocar).
  const meuResponsavel = useMeuResponsavel();
  const aplicouMeu = useRef(false);
  useEffect(() => {
    if (existente || aplicouMeu.current || !meuResponsavel) return;
    if (!opcoesDoCampo(listas, 'responsaveis').includes(meuResponsavel)) return;
    aplicouMeu.current = true;
    setDados((d) => ({ ...d, responsavel: meuResponsavel as DadosDemanda['responsavel'] }));
  }, [meuResponsavel, listas, existente]);
  const [destinosAbertos, setDestinosAbertos] = useState(false);
  const [registrada, setRegistrada] = useState<{ numero: number; numeroDocumento?: string; aviso?: string; oficiosRestantes?: number } | null>(null);
  // E-mail montado junto (sai ao salvar, com o nº da demanda).
  const [rascunho, setRascunho] = useState<RascunhoEmail | null>(null);
  const [errosEmail, setErrosEmail] = useState<ErrosEmail>({});
  const [erros, setErros] = useState<ErrosDemanda>({});
  const [salvando, setSalvando] = useState(false);
  const [erroGeral, setErroGeral] = useState('');
  const [conflito, setConflito] = useState(false);
  // Categoria Escoltas (só na demanda nova): linha da planilha "Escolta de Preso" e o rodízio das Cias.
  const [escolta, setEscolta] = useState<DadosEscolta>(escoltaVazia);
  const [errosEscolta, setErrosEscolta] = useState<ErrosEscolta>({});
  const [oficioPdf, setOficioPdf] = useState<File | null>(null);
  // Pasta no servidor local (Operações e Pedidos de Policiamento): pedida ao salvar.
  const [pasta, setPasta] = useState<EstadoPasta>(() => {
    const ps = existente?.pastaServidor;
    const inicial = estadoPastaInicial(dados.categoria, dados.saida);
    // Pedido com erro volta preenchido para tentar de novo.
    return ps?.status === 'erro' ? { quer: true, pedido: ps, editouPasta: true, editouSubpasta: true } : inicial;
  });
  const [errosPasta, setErrosPasta] = useState<ErrosPasta>({});
  const [pastasExistentes, setPastasExistentes] = useState<string[]>([]);
  // E-mail de escolta com mais de um ofício: qual deles vira esta demanda (começa pelo primeiro sem demanda).
  const oficios = pendente ? oficiosDaPendente(pendente) : [];
  const [oficio, setOficio] = useState<number | undefined>(() => oficios.find((o) => !o.usado)?.posicao);
  const comEscolta = !existente && dados.categoria === 'Escoltas';
  const ultimaCia = useAoVivo<string>((ok, erro) => (comEscolta ? observarUltimaCia(db, ok, erro) : () => undefined), [comEscolta]).valor;
  const ciaEscolta = ultimaCia === undefined ? undefined : ciaDaEscolta(escolta, ultimaCia);

  function mudar<K extends keyof DadosDemanda>(campo: K, valor: DadosDemanda[K]) {
    setDados((d) => ({ ...d, [campo]: valor }));
  }

  function alternarDestino(id: DestinoId) {
    setDados((d) => ({
      ...d,
      destinos: d.destinos.includes(id) ? d.destinos.filter((x) => x !== id) : [...d.destinos, id],
    }));
  }

  async function salvar(evento: FormEvent) {
    evento.preventDefault();
    // A Cia da escolta entra sozinha nos destinos.
    const limpo = normalizarDemanda(comEscolta && ciaEscolta ? { ...dados, destinos: [...dados.destinos, ciaEscolta] } : dados);
    const encontrados = validarDemanda(limpo, listas);
    const escoltaErros = comEscolta ? validarEscolta(escolta) : {};
    setErros(encontrados);
    setErrosEscolta(escoltaErros);
    setErroGeral('');
    const email = rascunho ? conferirRascunho(rascunho) : null;
    setErrosEmail(email?.erros ?? {});
    const emailComProblema = Boolean(email && (Object.keys(email.erros).length > 0 || email.anexos || email.geral));
    const comPasta = pasta.quer && temPastaServidor(limpo.categoria) && existente?.pastaServidor?.status !== 'criada' && existente?.pastaServidor?.status !== 'pendente';
    const pastaErros = comPasta ? validarPedido(pasta.pedido, pastasExistentes) : {};
    setErrosPasta(pastaErros);
    if (comEscolta && !ciaEscolta) return setErroGeral('Aguarde: carregando o rodízio das escoltas…');
    if (Object.keys(encontrados).length > 0 || Object.keys(escoltaErros).length > 0 || Object.keys(pastaErros).length > 0 || emailComProblema) {
      setErroGeral(email?.geral && Object.keys(encontrados).length === 0 ? email.geral : 'Confira os campos destacados.');
      return;
    }
    setSalvando(true);
    try {
      localStorage.setItem(CHAVE_RESPONSAVEL, limpo.responsavel);
    } catch {
      /* sem armazenamento */
    }
    try {
      if (existente) {
        const campos = await atualizarDemanda(db, existente.id, original, limpo);
        if (edicaoPrecisaAutomacao(campos)) cutucarMotor();
        if (comPasta) await pedirPastaServidor(db, existente.id, pasta.pedido);
        if (rascunho) {
          // A demanda já foi salva: se o e-mail falhar, fica na tela para tentar de novo (sem salvar de novo).
          setOriginal(limpo);
          if (!(await colocarEmailNaFila(rascunho, { ...limpo, numero: existente.numero, numeroDocumento: existente.numeroDocumento }))) {
            setErroGeral('A demanda foi salva, mas o e-mail não entrou na fila. Confira a internet e toque em Salvar de novo.');
            setSalvando(false);
            return;
          }
        }
        irPara('#/demandas');
      } else {
        const gerado = await criarDemandaNumerada(db, limpo, pendente?.id, comEscolta ? montarEscolta(escolta, ultimaCia) : undefined, comEscolta ? oficio : undefined);
        if (precisaAutomacao(limpo) || comEscolta) cutucarMotor();
        let aviso: string | undefined;
        if (comPasta) {
          try {
            await pedirPastaServidor(db, String(gerado.numero), pasta.pedido);
          } catch {
            aviso = 'A pasta no servidor não foi pedida (confira a internet). Abra a demanda na lista e salve de novo.';
          }
        }
        if (rascunho) {
          const avisoEmail = (await colocarEmailNaFila(rascunho, { ...limpo, ...gerado }))
            ? '✉️ E-mail na fila: sai pelo Gmail da P/3 em até 10 minutos.'
            : 'O e-mail não entrou na fila (confira a internet). Abra a demanda na lista e envie de novo.';
          aviso = aviso ? `${avisoEmail} ${aviso}` : avisoEmail;
        }
        setRegistrada({ ...gerado, aviso });
        setSalvando(false);
      }
    } catch (e) {
      if (e instanceof ConflitoEdicao) {
        const campos = e.campos.map((c) => ROTULO_CAMPO[c]).join(', ');
        setErroGeral(`Outra pessoa alterou ${campos} desta demanda enquanto você editava. Nada foi salvo.`);
        setConflito(true);
      } else if (e instanceof PendenteJaResolvida) {
        setErroGeral(`Outra pessoa já resolveu esta pendente${e.numeroDemanda ? ` (demanda nº ${e.numeroDemanda})` : ''}. Nada foi salvo.`);
      } else {
        setErroGeral('Não foi possível salvar. Verifique a conexão e tente de novo.');
      }
      setSalvando(false);
    }
  }

  /** true = o e-mail entrou na fila do motor. */
  async function colocarEmailNaFila(r: RascunhoEmail, d: DadosDemanda & { numero: number; numeroDocumento?: string }): Promise<boolean> {
    try {
      await enviarEmailDemanda(db, {
        demanda: { numero: d.numero, numeroDocumento: d.numeroDocumento, dataEntrada: d.dataEntrada, tipoSaida: d.tipoSaida, saida: d.saida, numeroOrigem: d.numeroOrigem },
        modo: r.modo,
        email: r.dados,
        original: r.original,
        gmailId: r.gmailId,
        imagens: r.imagens,
        arquivos: r.arquivos,
        extra: r.extra,
      });
      cutucarMotor();
      setRascunho(null);
      return true;
    } catch {
      return false;
    }
  }

  async function mudarStatus() {
    if (!existente) return;
    setSalvando(true);
    setErroGeral('');
    try {
      await alterarStatus(db, existente.id, existente.status === 'concluido' ? 'em_aberto' : 'concluido');
      irPara('#/demandas');
    } catch {
      setErroGeral('Não foi possível alterar o status.');
      setSalvando(false);
    }
  }

  if (registrada !== null) {
    return (
      <Registrada
        numero={registrada.numero}
        numeroDocumento={registrada.numeroDocumento}
        dePendente={Boolean(pendente)}
        oficiosRestantes={registrada.oficiosRestantes}
        aoProximoOficio={aoProximoOficio}
        aviso={registrada.aviso}
        aoNova={() => {
          setDados(novaComResponsavel());
          setErros({});
          setEscolta(escoltaVazia());
          setOficioPdf(null);
          setRascunho(null);
          setRegistrada(null);
        }}
      />
    );
  }

  const ehSEI = dados.origem === 'SEI';
  const todas = dados.destinos.includes('TODAS');
  const resumoDestinos = ORDEM_DESTINOS.filter((id) => dados.destinos.includes(id))
    .map((id) => (id === 'TODAS' ? `TODAS (as ${UNIDADES.length} Cias)` : siglaDoDestino(id)))
    .join(', ');

  return (
    <form className="painel formulario-demanda" onSubmit={salvar} noValidate>
      <div className="painel-cabecalho">
        <h2>{existente ? `Demanda nº ${existente.numero}` : 'Nova demanda'}</h2>
        {existente && (
          <span className={`selo selo-${situacaoDaDemanda(existente, hojeISO())}`}>
            {ROTULO_SITUACAO[situacaoDaDemanda(existente, hojeISO())]}
          </span>
        )}
      </div>

      {pendente && <OrigemPendente pendente={pendente} />}
      {existente?.arquivoId && (
        <p className="cartao grupo">
          <BaixarPdf id={existente.arquivoId} nome={existente.arquivoNome || 'documento.pdf'} />
        </p>
      )}

      <fieldset className="cartao grupo grupo-entrada">
        <legend>Entrada</legend>
        <div className="grade">
          <Campo rotulo="Data de entrada" erro={erros.dataEntrada} obrigatorio>
            <input type="date" value={dados.dataEntrada} onChange={(e) => mudar('dataEntrada', e.target.value)} />
          </Campo>
          <Campo rotulo="Origem" erro={erros.origem}>
            <select value={dados.origem} onChange={(e) => mudar('origem', e.target.value as DadosDemanda['origem'])}>
              <option value="">Selecione…</option>
              {opcoesDoCampo(listas, 'origens', atual(original.origem)).map((o) => (
                <option key={o}>{o}</option>
              ))}
            </select>
          </Campo>
          {dados.origem === ORIGEM_ORDEM_VERBAL ? (
            <Campo rotulo="Quem deu a ordem" erro={erros.quemOrdenou} obrigatorio>
              <input
                value={dados.quemOrdenou}
                maxLength={LIMITE_QUEM_ORDENOU}
                placeholder="Ex.: Cap PM Fulano"
                onChange={(e) => mudar('quemOrdenou', e.target.value)}
              />
            </Campo>
          ) : (
            <Campo rotulo={ehSEI ? 'Nº do processo SEI' : 'Nº da origem'} erro={erros.numeroOrigem} obrigatorio={ehSEI}>
              <input
                value={dados.numeroOrigem}
                inputMode={ehSEI ? 'numeric' : 'text'}
                onChange={(e) => mudar('numeroOrigem', e.target.value)}
              />
            </Campo>
          )}
        </div>
      </fieldset>

      <fieldset className="cartao grupo grupo-saida">
        <legend>Saída</legend>
        <Campo rotulo="Demanda (resumo)" erro={erros.saida} obrigatorio>
          <textarea rows={2} value={dados.saida} onChange={(e) => mudar('saida', e.target.value)} />
        </Campo>
        <div className="grade">
          <Campo rotulo="Tipo de saída" erro={erros.tipoSaida} obrigatorio>
            <select value={dados.tipoSaida} onChange={(e) => mudar('tipoSaida', e.target.value as DadosDemanda['tipoSaida'])}>
              {opcoesDoCampo(listas, 'tiposSaida', atual(original.tipoSaida)).map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </Campo>
          <Campo rotulo="Meio de saída" erro={erros.meioSaida}>
            <select value={dados.meioSaida} onChange={(e) => mudar('meioSaida', e.target.value as DadosDemanda['meioSaida'])}>
              {opcoesDoCampo(listas, 'meiosSaida', atual(original.meioSaida)).map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </Campo>
          <Campo rotulo="Nº de saída SEI" erro={erros.numeroSaida}>
            <input value={dados.numeroSaida} onChange={(e) => mudar('numeroSaida', e.target.value)} />
          </Campo>
          <Campo rotulo="Categoria" erro={erros.categoria} obrigatorio>
            <select value={dados.categoria} onChange={(e) => mudar('categoria', e.target.value as DadosDemanda['categoria'])}>
              {opcoesDoCampo(listas, 'categorias', atual(original.categoria)).map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </Campo>
          <Campo rotulo="Responsável" erro={erros.responsavel}>
            <select
              value={dados.responsavel}
              onChange={(e) => mudar('responsavel', e.target.value as DadosDemanda['responsavel'])}
            >
              <option value="">—</option>
              {opcoesDoCampo(listas, 'responsaveis', atual(original.responsavel)).map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          </Campo>
          <Campo rotulo="Resposta?" erro={erros.resposta} obrigatorio>
            <select value={dados.resposta} onChange={(e) => mudar('resposta', e.target.value as DadosDemanda['resposta'])}>
              {RESPOSTAS.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
          </Campo>
        </div>
      </fieldset>

      <fieldset className="cartao grupo grupo-destinos">
        <legend>Destinos</legend>
        {/* Fechado mostra só os escolhidos; toca para abrir a lista e marcar. */}
        <button
          type="button"
          className="seletor-destinos"
          aria-expanded={destinosAbertos}
          aria-controls="opcoes-destinos"
          aria-label={`Escolher destinos (${resumoDestinos || 'nenhum'})`}
          onClick={() => setDestinosAbertos((a) => !a)}
        >
          <span className={resumoDestinos ? 'resumo-destinos' : 'resumo-destinos vazio-destinos'}>{resumoDestinos || 'Nenhum destino — escolher'}</span>
          <span className="seta-destinos" aria-hidden="true">
            {destinosAbertos ? '▲' : '▼'}
          </span>
        </button>
        <div id="opcoes-destinos" className="opcoes" hidden={!destinosAbertos}>
          {ORDEM_DESTINOS.map((id) => {
            const coberta = todas && UNIDADES.some((u) => u.id === id);
            return (
              <label key={id} className={`opcao${coberta ? ' coberta' : ''}`}>
                <input
                  type="checkbox"
                  checked={dados.destinos.includes(id) || coberta}
                  disabled={coberta}
                  onChange={() => alternarDestino(id)}
                />
                {siglaDoDestino(id)}
              </label>
            );
          })}
        </div>
      </fieldset>

      <fieldset className="cartao grupo grupo-prazos">
        <legend>Prazos</legend>
        <div className="grade">
          <Campo rotulo="Prazo CPA" erro={erros.prazoCPA}>
            <input type="date" value={dados.prazoCPA} onChange={(e) => mudar('prazoCPA', e.target.value)} />
          </Campo>
          <Campo rotulo="Prazo Cia" erro={erros.prazoCia}>
            <input type="date" value={dados.prazoCia} onChange={(e) => mudar('prazoCia', e.target.value)} />
          </Campo>
          <Campo rotulo="Início Btl" erro={erros.inicioBtl} obrigatorio={dados.adicionarCFP}>
            <input type="date" value={dados.inicioBtl} onChange={(e) => mudar('inicioBtl', e.target.value)} />
          </Campo>
          <Campo rotulo="Término Btl" erro={erros.terminoBtl} obrigatorio={dados.adicionarCFP}>
            <input type="date" value={dados.terminoBtl} onChange={(e) => mudar('terminoBtl', e.target.value)} />
          </Campo>
        </div>
        <div className="opcoes">
          <label className="opcao">
            <input type="checkbox" checked={dados.adicionarCFP} onChange={(e) => mudar('adicionarCFP', e.target.checked)} />
            Adicionar e gerar pasta CFP
          </label>
        </div>
      </fieldset>

      <fieldset className="cartao grupo grupo-complemento">
        <legend>Complemento</legend>
        <Campo rotulo="Observação" erro={erros.observacao}>
          <textarea rows={2} value={dados.observacao} onChange={(e) => mudar('observacao', e.target.value)} />
        </Campo>
        <div className="opcoes">
          <label className="opcao">
            <input type="checkbox" checked={dados.linkEvento} onChange={(e) => mudar('linkEvento', e.target.checked)} />
            Possui link de evento / formulário
          </label>
          {dados.linkEvento && (
            <a className="botao secundario" href={URL_PLANILHA_EVENTO} target="_blank" rel="noreferrer">
              Abrir planilha do evento
            </a>
          )}
        </div>
      </fieldset>

      {comEscolta && (
        <CamposEscolta
          valor={escolta}
          erros={errosEscolta}
          cia={ciaEscolta}
          arquivoId={oficio !== undefined ? oficios.find((o) => o.posicao === oficio)?.arquivoId : pendente?.arquivo?.id}
          oficios={oficios.length > 1 ? oficios : undefined}
          oficioEscolhido={oficio}
          aoEscolherOficio={setOficio}
          aoMudar={(parte) => setEscolta((e) => ({ ...e, ...parte }))}
          aoEscolherPdf={setOficioPdf}
        />
      )}

      <CampoPastaServidor
        categoria={dados.categoria}
        saida={dados.saida}
        dataEntrada={dados.dataEntrada}
        demandaId={existente?.id}
        numero={existente?.numero}
        valor={pasta}
        aoMudar={setPasta}
        erros={errosPasta}
        aoCarregarExistentes={setPastasExistentes}
      />

      <EmailDemanda
        escolta={comEscolta && ciaEscolta ? { cia: ciaEscolta, oficio: escolta.oficio, pdf: oficioPdf } : undefined}
        demanda={{ ...dados, numero: existente?.numero, numeroDocumento: existente?.numeroDocumento }}
        pendente={pendente}
        pendenteId={existente?.pendenteId}
        responsaveis={opcoesDoCampo(listas, 'responsaveis')}
        rascunho={rascunho}
        aoMudar={setRascunho}
        erros={errosEmail}
      />

      {existente && <StatusAutomacao demandaId={existente.id} />}
      {existente && <RespostasCias demandaId={existente.id} />}
      {existente && <AgendaDaDemanda demandaId={existente.id} />}

      {erroGeral && (
        <p className="mensagem erro" role="alert">
          {erroGeral}
          {conflito && (
            <>
              {' '}
              <button className="botao-link" type="button" onClick={() => window.location.reload()}>
                Ver a versão atual
              </button>
            </>
          )}
        </p>
      )}

      <div className="barra-acoes">
        <a className="botao secundario" href={pendente ? '#/pendentes' : '#/demandas'}>
          Voltar
        </a>
        {existente && (
          <button className="botao secundario" type="button" disabled={salvando} onClick={mudarStatus}>
            {existente.status === 'concluido' ? 'Reabrir' : 'Concluir'}
          </button>
        )}
        <button className="botao destaque" type="submit" disabled={salvando}>
          {salvando ? 'Salvando…' : rascunho ? 'Salvar e enviar e-mail' : 'Salvar'}
        </button>
      </div>
    </form>
  );
}
