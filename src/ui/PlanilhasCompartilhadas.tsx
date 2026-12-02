import { useState, type FormEvent } from 'react';
import { adicionarPlanilha, editarPlanilha, mudarDestinos, observarDoDono, observarRecebidas, removerPlanilha } from '../data/planilhas';
import {
  alternarSalaDaCia,
  DESTINOS_DA_P3,
  destinosDaP3,
  filtrarPlanilhas,
  LIMITE_NOME_PLANILHA,
  rotulosDestinos,
  salaDaCia,
  validarPlanilha,
  type DestinoPlanilha,
  type ErrosPlanilha,
  type Planilha,
} from '../domain/planilhas';
import type { UnidadeId } from '../domain/unidades';
import { db } from '../lib/firebase';
import { quemSou } from '../lib/quemSou';
import { useAoVivo, type AoVivo } from '../lib/useAoVivo';
import { Campo } from './Campo';
import { Mensagem } from './Mensagem';

/**
 * Quem está vendo a aba:
 * p3: cadastra e compartilha com as Cias/FT e a Sala do batalhão.
 * cia: cadastra as dela, vê as que a P/3 compartilhou e repassa qualquer uma para a Sala de Operações da Cia.
 * sala / salaCia: só abre as que receberam.
 */
export type PerfilPlanilhas =
  | { tipo: 'p3' }
  | { tipo: 'cia'; unidade: UnidadeId; sigla: string }
  | { tipo: 'sala' }
  | { tipo: 'salaCia'; unidade: UnidadeId };

const ERRO_LISTA = 'Não foi possível carregar as planilhas.';

export function PlanilhasCompartilhadas({ perfil }: { perfil: PerfilPlanilhas }) {
  if (perfil.tipo === 'sala') return <SoLeitura destino="sala" />;
  if (perfil.tipo === 'salaCia') return <SoLeitura destino={salaDaCia(perfil.unidade)} />;
  if (perfil.tipo === 'p3') return <DaP3 />;
  return <DaCia unidade={perfil.unidade} sigla={perfil.sigla} />;
}

function Cabecalho({ onAdicionar }: { onAdicionar?: () => void }) {
  return (
    <div className="painel-cabecalho">
      <h2>Planilhas Compartilhadas</h2>
      {onAdicionar && (
        <button className="botao destaque" type="button" onClick={onAdicionar}>
          ＋ Adicionar planilha
        </button>
      )}
    </div>
  );
}

function Busca({ valor, mudar }: { valor: string; mudar: (v: string) => void }) {
  return (
    <input className="busca" type="search" placeholder="Buscar planilha pelo nome" aria-label="Buscar planilha pelo nome" value={valor} onChange={(e) => mudar(e.target.value)} />
  );
}

function SoLeitura({ destino }: { destino: DestinoPlanilha }) {
  const lista = useAoVivo<Planilha[]>((ok, erro) => observarRecebidas(db, destino, ok, erro), [destino], ERRO_LISTA);
  const [busca, setBusca] = useState('');
  return (
    <section className="painel planilhas" aria-label="Planilhas Compartilhadas">
      <Cabecalho />
      <Busca valor={busca} mudar={setBusca} />
      <Lista estado={lista} busca={busca} vazio="Nenhuma planilha compartilhada com vocês ainda." />
    </section>
  );
}

function DaP3() {
  const minhas = useAoVivo<Planilha[]>((ok, erro) => observarDoDono(db, 'p3', ok, erro), [], ERRO_LISTA);
  const [adicionando, setAdicionando] = useState(false);
  const [busca, setBusca] = useState('');
  const [aviso, setAviso] = useState('');
  return (
    <section className="painel planilhas" aria-label="Planilhas Compartilhadas">
      <Cabecalho onAdicionar={adicionando ? undefined : () => { setAdicionando(true); setAviso(''); }} />
      <p className="dica">
        As planilhas ficam aqui com o nome que vocês escolherem, sem mostrar o link. Marque com quem cada uma é compartilhada. A
        pessoa ainda precisa ter acesso à planilha no Google Drive.
      </p>
      {adicionando && (
        <FormPlanilha
          dono="p3"
          aoFechar={(msg) => {
            setAdicionando(false);
            setAviso(msg ?? '');
          }}
        />
      )}
      <Mensagem tipo="aviso">{aviso}</Mensagem>
      <Busca valor={busca} mudar={setBusca} />
      <Lista estado={minhas} busca={busca} vazio="Nenhuma planilha cadastrada. Toque em “Adicionar planilha”." dono="p3" />
    </section>
  );
}

function DaCia({ unidade, sigla }: { unidade: UnidadeId; sigla: string }) {
  const minhas = useAoVivo<Planilha[]>((ok, erro) => observarDoDono(db, unidade, ok, erro), [unidade], ERRO_LISTA);
  const recebidas = useAoVivo<Planilha[]>((ok, erro) => observarRecebidas(db, unidade, ok, erro), [unidade], ERRO_LISTA);
  const [adicionando, setAdicionando] = useState(false);
  const [busca, setBusca] = useState('');
  const [aviso, setAviso] = useState('');
  return (
    <section className="painel planilhas" aria-label="Planilhas Compartilhadas">
      <Cabecalho onAdicionar={adicionando ? undefined : () => { setAdicionando(true); setAviso(''); }} />
      <p className="dica">
        Aqui ficam as planilhas que a P/3 compartilhou com a {sigla} e as que a {sigla} cadastrou. Marque “Sala de Operações vê” para
        mostrar uma planilha à Sala de Operações da {sigla}.
      </p>
      {adicionando && (
        <FormPlanilha
          dono={unidade}
          aoFechar={(msg) => {
            setAdicionando(false);
            setAviso(msg ?? '');
          }}
        />
      )}
      <Mensagem tipo="aviso">{aviso}</Mensagem>
      <Busca valor={busca} mudar={setBusca} />
      <h3 className="titulo-planilhas">Recebidas da P/3</h3>
      <Lista estado={recebidas} busca={busca} vazio="A P/3 ainda não compartilhou planilhas com vocês." salaDa={unidade} />
      <h3 className="titulo-planilhas">Da {sigla}</h3>
      <Lista estado={minhas} busca={busca} vazio="Nenhuma planilha cadastrada pela Cia." dono={unidade} salaDa={unidade} />
    </section>
  );
}

/** dono: quem vê a lista é o dono (edita, remove e compartilha). salaDa: a Cia pode mostrar à Sala dela. */
function Lista(p: { estado: AoVivo<Planilha[]>; busca: string; vazio: string; dono?: 'p3' | UnidadeId; salaDa?: UnidadeId }) {
  if (p.estado.carregando && !p.estado.valor) return <p className="carregando">Carregando…</p>;
  if (p.estado.erro) return <p className="mensagem erro">{p.estado.erro}</p>;
  const todas = p.estado.valor ?? [];
  const lista = filtrarPlanilhas(todas, p.busca);
  if (!todas.length) return <p className="vazio">{p.vazio}</p>;
  if (!lista.length) return <p className="vazio">Nenhuma planilha com esse nome.</p>;
  return (
    <ul className="lista lista-planilhas">
      {lista.map((pl) => (
        <li key={pl.id}>
          <CartaoPlanilha planilha={pl} dono={p.dono} salaDa={p.salaDa} />
        </li>
      ))}
    </ul>
  );
}

function abrir(url: string) {
  window.open(url, '_blank', 'noopener,noreferrer');
}

function CartaoPlanilha({ planilha, dono, salaDa }: { planilha: Planilha; dono?: 'p3' | UnidadeId; salaDa?: UnidadeId }) {
  const [modo, setModo] = useState<'' | 'editar' | 'compartilhar' | 'remover'>('');
  const [erro, setErro] = useState('');
  const [ocupado, setOcupado] = useState(false);
  // Marca na hora (internet lenta no celular) e volta ao que está gravado se der erro.
  const [salaMarcada, setSalaMarcada] = useState<boolean | null>(null);
  const daP3 = dono === 'p3';
  const salaVe = salaMarcada ?? (salaDa ? planilha.destinos.includes(salaDaCia(salaDa)) : false);
  // A P/3 vê com quem compartilhou; a Cia vê só a Sala dela (os outros destinos não são da conta dela).
  const selos = daP3 ? rotulosDestinos(planilha.destinos) : [];

  async function fazer(acao: () => Promise<void>) {
    setErro('');
    setOcupado(true);
    try {
      await acao();
      setModo('');
    } catch {
      setErro('Não foi possível salvar. Verifique a conexão e tente de novo.');
    } finally {
      setOcupado(false);
      setSalaMarcada(null);
    }
  }

  if (modo === 'editar') return <FormPlanilha dono={planilha.dono} existente={planilha} aoFechar={() => setModo('')} />;

  return (
    <article className="cartao-planilha" aria-label={planilha.nome}>
      <div className="planilha-topo">
        <span className="planilha-icone" aria-hidden="true">
          📊
        </span>
        <strong className="planilha-nome">{planilha.nome}</strong>
      </div>
      {daP3 && (
        <ul className="chips-cias" aria-label="Compartilhada com">
          {selos.length ? selos.map((s) => <li key={s} className="chip-cia chip-enviado">{s}</li>) : <li className="chip-cia">Só a P/3</li>}
        </ul>
      )}
      {salaDa && (
        <label className="opcao planilha-sala">
          <input
            type="checkbox"
            checked={salaVe}
            disabled={ocupado}
            onChange={(e) => {
              const ligar = e.target.checked;
              setSalaMarcada(ligar);
              void fazer(() => mudarDestinos(db, planilha.id, alternarSalaDaCia(planilha.destinos, salaDa, ligar)));
            }}
          />
          Sala de Operações vê
        </label>
      )}

      {modo === 'compartilhar' && <EscolherDestinos planilha={planilha} ocupado={ocupado} salvar={(d) => fazer(() => mudarDestinos(db, planilha.id, d))} cancelar={() => setModo('')} />}

      {modo === 'remover' ? (
        <div className="confirmar-remover">
          <p>Remover “{planilha.nome}” do portal? A planilha continua no Google Drive.</p>
          <div className="acoes-linha">
            <button className="botao secundario" type="button" onClick={() => setModo('')}>
              Cancelar
            </button>
            <button className="botao perigo" type="button" disabled={ocupado} onClick={() => void fazer(() => removerPlanilha(db, planilha.id))}>
              Sim, remover
            </button>
          </div>
        </div>
      ) : (
        modo !== 'compartilhar' && (
          <div className="planilha-acoes">
            <button className="botao destaque" type="button" onClick={() => abrir(planilha.url)}>
              Abrir planilha ↗
            </button>
            {daP3 && (
              <button className="botao secundario" type="button" onClick={() => setModo('compartilhar')}>
                Compartilhar
              </button>
            )}
            {dono && (
              <>
                <button className="botao secundario" type="button" onClick={() => setModo('editar')}>
                  Editar
                </button>
                <button className="botao secundario" type="button" onClick={() => setModo('remover')}>
                  Remover
                </button>
              </>
            )}
          </div>
        )
      )}
      <Mensagem tipo="erro">{erro}</Mensagem>
    </article>
  );
}

function CaixasDestinos({ marcados, mudar }: { marcados: DestinoPlanilha[]; mudar: (l: DestinoPlanilha[]) => void }) {
  return (
    <div className="opcoes">
      {DESTINOS_DA_P3.map((d) => (
        <label key={d.id} className="opcao">
          <input
            type="checkbox"
            checked={marcados.includes(d.id)}
            onChange={(e) => mudar(e.target.checked ? [...marcados, d.id] : marcados.filter((x) => x !== d.id))}
          />
          {d.rotulo}
        </label>
      ))}
    </div>
  );
}

function EscolherDestinos(p: { planilha: Planilha; ocupado: boolean; salvar: (d: DestinoPlanilha[]) => void; cancelar: () => void }) {
  const [marcados, setMarcados] = useState<DestinoPlanilha[]>(p.planilha.destinos);
  const todos = DESTINOS_DA_P3.map((d) => d.id);
  return (
    <fieldset className="grupo-simples">
      <legend>Compartilhar com</legend>
      <button className="botao-link" type="button" onClick={() => setMarcados(marcados.length >= todos.length ? [] : todos)}>
        {marcados.filter((m) => todos.includes(m)).length >= todos.length ? 'Desmarcar todas' : 'Marcar todas'}
      </button>
      <CaixasDestinos marcados={marcados} mudar={setMarcados} />
      <div className="acoes-linha">
        <button className="botao secundario" type="button" onClick={p.cancelar}>
          Cancelar
        </button>
        <button className="botao destaque" type="button" disabled={p.ocupado} onClick={() => p.salvar(destinosDaP3(marcados, p.planilha.destinos))}>
          {p.ocupado ? 'Salvando…' : 'Salvar'}
        </button>
      </div>
    </fieldset>
  );
}

/** Adicionar (sem "existente") ou editar nome e link. */
function FormPlanilha(p: { dono: 'p3' | UnidadeId; existente?: Planilha; aoFechar: (aviso?: string) => void }) {
  const [nome, setNome] = useState(p.existente?.nome ?? '');
  const [link, setLink] = useState(p.existente?.url ?? '');
  const [destinos, setDestinos] = useState<DestinoPlanilha[]>([]);
  const [erros, setErros] = useState<ErrosPlanilha>({});
  const [erro, setErro] = useState('');
  const [salvando, setSalvando] = useState(false);
  const daCia = p.dono !== 'p3';

  async function salvar(e: FormEvent) {
    e.preventDefault();
    const v = validarPlanilha(nome, link);
    setErros(v);
    setErro('');
    if (v.nome || v.link) return;
    setSalvando(true);
    try {
      if (p.existente) {
        await editarPlanilha(db, p.existente.id, nome, link);
        p.aoFechar();
      } else {
        const d = daCia ? destinos : destinosDaP3(destinos);
        await adicionarPlanilha(db, { dono: p.dono, nome, link, destinos: d, criadoPor: quemSou() ?? (daCia ? p.dono : 'P/3') });
        p.aoFechar(`Planilha “${nome.trim()}” adicionada.`);
      }
    } catch {
      setErro('Não foi possível salvar. Verifique a conexão e tente de novo.');
      setSalvando(false);
    }
  }

  return (
    <form className="cartao-planilha form-planilha" onSubmit={salvar} noValidate>
      <h3>{p.existente ? 'Editar planilha' : 'Nova planilha'}</h3>
      <Campo rotulo="Nome da planilha" erro={erros.nome} obrigatorio>
        <input value={nome} maxLength={LIMITE_NOME_PLANILHA} autoFocus placeholder="Ex.: Controle de viaturas" onChange={(e) => setNome(e.target.value)} />
      </Campo>
      <Campo rotulo="Link da planilha" erro={erros.link} obrigatorio>
        <input
          type="url"
          inputMode="url"
          autoComplete="off"
          value={link}
          placeholder="Cole aqui o link do Google Planilhas"
          onChange={(e) => setLink(e.target.value)}
        />
      </Campo>
      {!p.existente &&
        (daCia ? (
          <label className="opcao">
            <input
              type="checkbox"
              checked={destinos.length > 0}
              onChange={(e) => setDestinos(alternarSalaDaCia([], p.dono as UnidadeId, e.target.checked))}
            />
            Compartilhar com a Sala de Operações da Cia
          </label>
        ) : (
          <fieldset className="grupo-simples">
            <legend>Compartilhar com (pode deixar para depois)</legend>
            <CaixasDestinos marcados={destinos} mudar={setDestinos} />
          </fieldset>
        ))}
      <Mensagem tipo="erro">{erro}</Mensagem>
      <div className="acoes-linha">
        <button className="botao secundario" type="button" onClick={() => p.aoFechar()}>
          Cancelar
        </button>
        <button className="botao destaque" type="submit" disabled={salvando}>
          {salvando ? 'Salvando…' : 'Salvar'}
        </button>
      </div>
    </form>
  );
}
