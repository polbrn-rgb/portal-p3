import { useState, type FormEvent } from 'react';
import type { Firestore } from 'firebase/firestore';
import { alterarModelosEmail, observarModelosEmail } from '../../data/emails';
import {
  LIMITE_NOME_MODELO,
  MODOS_EMAIL,
  ROTULO_MODO,
  validarModelo,
  VARIAVEIS_MODELO,
  type ErrosModelo,
  type ModeloEmail,
  type ModoEmail,
} from '../../domain/modeloEmail';
import { useAoVivo } from '../../lib/useAoVivo';
import { Campo } from '../Campo';

/**
 * Administrador → Modelos de e-mail: os textos prontos que aparecem na caixa "Modelo" do e-mail do Numerador.
 * Cabeçalho, nº e assinaturas o portal põe sozinho; aqui vai só o "Ao" e o texto.
 */
export function AdminModelosEmail({ db }: { db: Firestore }) {
  const modelos = useAoVivo<ModeloEmail[]>((ok, erro) => observarModelosEmail(db, ok, erro), [db], 'Não foi possível carregar os modelos.');
  const [editando, setEditando] = useState<ModeloEmail | null>(null);
  const [mensagem, setMensagem] = useState('');
  const lista = modelos.valor ?? [];

  async function gravar(mudar: (atual: ModeloEmail[]) => ModeloEmail[], aviso: string): Promise<boolean> {
    try {
      await alterarModelosEmail(db, mudar);
      setMensagem(aviso);
      return true;
    } catch {
      setMensagem('Não foi possível salvar. Confira a internet e tente de novo.');
      return false;
    }
  }

  async function salvar(m: ModeloEmail) {
    const mudar = (atual: ModeloEmail[]) => (atual.some((x) => x.id === m.id) ? atual.map((x) => (x.id === m.id ? m : x)) : [...atual, m]);
    if (await gravar(mudar, 'Modelo salvo.')) setEditando(null);
  }

  async function excluir(m: ModeloEmail) {
    if (!window.confirm(`Excluir o modelo "${m.nome}"?`)) return;
    await gravar((atual) => atual.filter((x) => x.id !== m.id), 'Modelo excluído.');
  }

  return (
    <section className="painel admin-modelos-email" aria-label="Modelos de e-mail">
      <h2>Modelos de e-mail</h2>
      <p className="pendente-detalhe">
        Textos prontos do e-mail do Numerador. O cabeçalho (com o tipo de saída e o nº da demanda), o assunto (a Demanda) e as assinaturas o
        portal põe sozinho. No texto, use:
      </p>
      <ul className="variaveis-modelo">
        {VARIAVEIS_MODELO.map((v) => (
          <li key={v.chave}>
            <code>{v.chave}</code> {v.descricao}
          </li>
        ))}
      </ul>
      {modelos.erro && <p className="mensagem erro">{modelos.erro}</p>}
      {mensagem && (
        <p className={mensagem.startsWith('Não') ? 'mensagem erro' : 'mensagem aviso'} role="status">
          {mensagem}
        </p>
      )}

      {MODOS_EMAIL.map((modo) => (
        <div key={modo} className="cartao grupo">
          <div className="atalho-email-topo">
            <h3>{ROTULO_MODO[modo]}</h3>
            <button
              className="botao secundario"
              type="button"
              onClick={() => {
                setMensagem('');
                setEditando({ id: novoId(modo), nome: '', modo, ao: '', corpo: '' });
              }}
            >
              + Novo modelo
            </button>
          </div>
          {editando && editando.modo === modo && !lista.some((x) => x.id === editando.id) && (
            <FormModelo key={editando.id} inicial={editando} outros={lista} aoSalvar={salvar} aoCancelar={() => setEditando(null)} />
          )}
          <ul className="lista-modelos">
            {lista
              .filter((m) => m.modo === modo)
              .map((m) =>
                editando?.id === m.id ? (
                  <li key={m.id}>
                    <FormModelo inicial={m} outros={lista.filter((x) => x.id !== m.id)} aoSalvar={salvar} aoCancelar={() => setEditando(null)} />
                  </li>
                ) : (
                  <li key={m.id} className="item-modelo">
                    <strong>{m.nome}</strong>
                    {m.ao && <span className="pendente-detalhe">{m.ao}</span>}
                    <span className="texto-modelo">{m.corpo}</span>
                    <div className="acoes-linha">
                      <button className="botao secundario" type="button" onClick={() => setEditando(m)}>
                        Editar
                      </button>
                      <button className="botao-link" type="button" onClick={() => void excluir(m)}>
                        Excluir
                      </button>
                    </div>
                  </li>
                ),
              )}
            {lista.length > 0 && !lista.some((m) => m.modo === modo) && <li className="pendente-detalhe">Nenhum modelo.</li>}
          </ul>
        </div>
      ))}
    </section>
  );
}

function novoId(modo: ModoEmail): string {
  return `${modo}-${Date.now().toString(36)}`;
}

function FormModelo(p: { inicial: ModeloEmail; outros: ModeloEmail[]; aoSalvar: (m: ModeloEmail) => Promise<void>; aoCancelar: () => void }) {
  const [m, setM] = useState(p.inicial);
  const [erros, setErros] = useState<ErrosModelo>({});
  const [salvando, setSalvando] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const encontrados = validarModelo(m, p.outros);
    setErros(encontrados);
    if (Object.keys(encontrados).length > 0) return;
    setSalvando(true);
    await p.aoSalvar(m);
    setSalvando(false);
  }

  return (
    <form className="form-atalho-email form-modelo" onSubmit={enviar} noValidate aria-label={`Modelo ${p.inicial.nome || 'novo'}`}>
      <Campo rotulo="Nome do modelo" obrigatorio erro={erros.nome}>
        <input type="text" maxLength={LIMITE_NOME_MODELO} value={m.nome} onChange={(e) => setM({ ...m, nome: e.target.value })} />
      </Campo>
      <Campo rotulo="Ao (opcional)">
        <input type="text" value={m.ao} placeholder="Ao Sr. Cmt CPA M-11" onChange={(e) => setM({ ...m, ao: e.target.value })} />
      </Campo>
      <Campo rotulo="Texto do e-mail" obrigatorio erro={erros.corpo}>
        <textarea rows={5} value={m.corpo} onChange={(e) => setM({ ...m, corpo: e.target.value })} />
      </Campo>
      <div className="acoes-linha">
        <button className="botao destaque" type="submit" disabled={salvando}>
          {salvando ? 'Salvando…' : 'Salvar modelo'}
        </button>
        <button className="botao secundario" type="button" onClick={p.aoCancelar} disabled={salvando}>
          Cancelar
        </button>
      </div>
    </form>
  );
}
