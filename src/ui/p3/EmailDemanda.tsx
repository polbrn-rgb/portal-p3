import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { assinaturaDe, observarAssinaturas, observarEmails, observarModelosEmail, ultimosEnderecos } from '../../data/emails';
import { obterPendente } from '../../data/pendentes';
import { hojeISO } from '../../domain/datas';
import {
  assinaturaChefe,
  EMAIL_FUNCIONAL,
  montarHtmlEmail,
  numeroMensagem,
  tituloDoTipo,
  validarEmail,
  type Assinatura,
  type ConteudoEmail,
  type DadosEmail,
  type EmailEnviado,
  type EmailExtra,
  type ErrosEmail,
} from '../../domain/email';
import {
  aplicarModelo,
  enderecoDoRemetente,
  gmailIdDaPendente,
  modelosDoModo,
  MODOS_EMAIL,
  numeroProvisorio,
  paraDaResposta,
  preencherDoModelo,
  type TextoEmail,
  ROTULO_MODO,
  type ModeloEmail,
  type ModoEmail,
} from '../../domain/modeloEmail';
import { erroDosAnexos } from '../../domain/anexoEmail';
import { type Pendente } from '../../domain/pendente';
import { emailEscolta, soOficioEscolhido, type CiaEscolta } from '../../domain/escolta';
import { AnexosEmail } from './AnexosEmail';
import { desenharAssinatura } from '../../lib/assinatura';
import { db } from '../../lib/firebase';
import { meuRE, responsavelDoRE } from '../../lib/quemSou';
import { useAoVivo } from '../../lib/useAoVivo';
import { Campo } from '../Campo';
import { EditorTexto } from './EditorTexto';
import { HistoricoEmails } from './AtalhoEmail';
import { EscolherContato, useContatosEmail } from './EscolherContato';
import { EscolherDestinatario } from './EscolherDestinatario';

// E-mail pelo Numerador: responder / encaminhar o e-mail que chegou ou escrever um novo, com texto pronto (modelo).
// Fica fechado até a P/3 escolher; ao salvar a demanda, o e-mail vai para a fila do motor com o nº dela.

/** O e-mail que a P/3 está montando (o formulário da demanda guarda e envia ao salvar). */
export type RascunhoEmail = {
  modo: ModoEmail;
  modeloId: string;
  /** Texto do modelo escolhido (com {demanda}, {numero}…): o usuário só vê o texto já pronto. */
  fonte: TextoEmail | null;
  /** O que o portal pôs nos campos da última vez (para saber se a pessoa editou à mão). */
  preenchido: TextoEmail;
  dados: DadosEmail;
  /** Anexos escolhidos (só sobem para o banco ao salvar; o motor apaga depois de enviar). */
  arquivos: File[];
  imagens: { chefe: string; transmissor: string };
  /** Falta assinatura no Administrador ('' = tudo certo). */
  faltaAssinatura: string;
  original?: ConteudoEmail['original'];
  gmailId?: string;
  /** E-mail de escolta: remetente, título, assunto e linha do anexo próprios. */
  extra?: EmailExtra;
};

/** Antes de salvar: erros dos campos e o aviso geral ('' = pode enviar). */
export function conferirRascunho(r: RascunhoEmail): { erros: ErrosEmail; anexos: string; geral: string } {
  const erros = validarEmail({ ...r.dados, assunto: r.dados.assunto || '-' });
  const anexos = erroDosAnexos(r.arquivos);
  const semImagem = !r.faltaAssinatura && (!r.imagens.chefe || !r.imagens.transmissor) ? 'Aguarde: desenhando as assinaturas…' : '';
  return { erros, anexos, geral: r.faltaAssinatura || semImagem };
}

type DemandaEmail = { numero?: number; numeroDocumento?: string; dataEntrada: string; tipoSaida: string; saida: string; numeroOrigem: string; responsavel: string };

type Props = {
  demanda: DemandaEmail;
  /** Demanda que veio de pendente (a nova, já carregada) ou id dela (demanda existente). */
  pendente?: Pendente;
  pendenteId?: string;
  responsaveis: string[];
  rascunho: RascunhoEmail | null;
  aoMudar: Dispatch<SetStateAction<RascunhoEmail | null>>;
  erros: ErrosEmail;
  /** Categoria Escoltas: aparece o botão "E-mail de Escolta" (para a Cia da vez, com o ofício anexo). */
  escolta?: { cia: CiaEscolta; oficio: string; pdf: File | null };
};

export function EmailDemanda(p: Props) {
  const modelos = useAoVivo<ModeloEmail[]>((ok, erro) => observarModelosEmail(db, ok, erro), [], 'Não foi possível carregar os modelos de e-mail.');
  const assinaturas = useAoVivo<Assinatura[]>((ok, erro) => observarAssinaturas(db, ok, erro), [], 'Não foi possível carregar as assinaturas.');
  const enviados = useAoVivo<EmailEnviado[]>(
    (ok, erro) => (p.demanda.numero ? observarEmails(db, 'numerador', String(p.demanda.numero), ok, erro) : (ok([]), () => undefined)),
    [p.demanda.numero],
  );
  const { contatos } = useContatosEmail();
  const [pendente, setPendente] = useState<Pendente | null>(p.pendente ?? null);
  useEffect(() => {
    if (p.pendente || !p.pendenteId?.startsWith('email_')) return;
    let vivo = true;
    obterPendente(db, p.pendenteId).then(
      (x) => vivo && setPendente(x),
      () => undefined,
    );
    return () => {
      vivo = false;
    };
  }, [p.pendente, p.pendenteId]);

  // A lista de e-mails cadastrados pode chegar depois do clique em Responder: completa o Para se ainda estiver vazio.
  const remetente = pendente?.remetente;
  const aoMudar = p.aoMudar;
  useEffect(() => {
    // Só quando o "De:" não tem endereço (com endereço o Para já sai certo no clique; apagar à mão continua valendo).
    const para = enderecoDoRemetente(remetente) ? '' : paraDaResposta(remetente, contatos);
    if (para) aoMudar((a) => (a?.modo === 'responder' && !a.dados.para ? { ...a, dados: { ...a.dados, para } } : a));
  }, [contatos, remetente, aoMudar]);

  const doEmail = pendente?.tipo === 'email';
  const modos = MODOS_EMAIL.filter((m) => m === 'novo' || doEmail);
  const listaModelos = modelos.valor ?? [];

  // E-mail de escolta aberto: acompanha a Cia (FT marcada/desmarcada), o nº do ofício e o PDF do ofício escolhido.
  const esc = p.escolta;
  const pdfAnterior = useRef<File | null>(null);
  useEffect(() => {
    if (!esc) return;
    const e = emailEscolta(esc.cia, esc.oficio);
    const anterior = pdfAnterior.current;
    pdfAnterior.current = esc.pdf;
    aoMudar((a) => (a?.extra ? { ...a, fonte: { ao: e.ao, corpo: e.corpo }, extra: e.extra, ...soOficioEscolhido(a.arquivos, esc.pdf, anterior) } : a));
  }, [esc?.cia, esc?.oficio, esc?.pdf, aoMudar]);

  /** Vai só o PDF do ofício escolhido; sem ele (não deu para ler), encaminha o e-mail que chegou com os anexos. */
  function abrirEscolta(e: NonNullable<Props['escolta']>) {
    const gmailId = gmailIdDaPendente(pendente) || undefined;
    const t = emailEscolta(e.cia, e.oficio);
    p.aoMudar({
      modo: gmailId ? 'encaminhar' : 'novo',
      modeloId: 'escolta',
      fonte: { ao: t.ao, corpo: t.corpo },
      preenchido: { ao: '', corpo: '' },
      dados: { para: '', cc: EMAIL_FUNCIONAL, ao: '', assunto: '', corpo: '', transmissor: p.responsaveis.includes(p.demanda.responsavel) ? p.demanda.responsavel : '', anexarPlanilha: false },
      arquivos: [],
      imagens: { chefe: '', transmissor: '' },
      faltaAssinatura: '',
      gmailId,
      extra: t.extra,
      ...soOficioEscolhido([], e.pdf),
    });
  }

  function abrir(modo: ModoEmail) {
    const modelo = modelosDoModo(listaModelos, modo)[0];
    const original = doEmail && pendente ? { remetente: pendente.remetente, assunto: pendente.assunto, texto: pendente.texto } : undefined;
    p.aoMudar({
      modo,
      modeloId: modelo?.id ?? '',
      fonte: modelo ? { ao: modelo.ao, corpo: modelo.corpo } : null,
      preenchido: { ao: '', corpo: '' },
      dados: {
        para: modo === 'responder' ? paraDaResposta(pendente?.remetente, contatos) : '',
        cc: EMAIL_FUNCIONAL,
        ao: '',
        assunto: '',
        corpo: '',
        transmissor: p.responsaveis.includes(p.demanda.responsavel) ? p.demanda.responsavel : '',
        anexarPlanilha: false,
      },
      arquivos: [],
      imagens: { chefe: '', transmissor: '' },
      faltaAssinatura: '',
      original,
      gmailId: modo === 'encaminhar' ? gmailIdDaPendente(pendente) : undefined,
    });
    // Novo e-mail: Para/Cc da última vez.
    if (modo === 'novo') {
      void ultimosEnderecos(db, 'numerador').then(
        (u) =>
          u &&
          p.aoMudar((a) => (a?.modo === 'novo' ? { ...a, dados: { ...a.dados, para: a.dados.para || u.para, cc: u.cc || a.dados.cc } } : a)),
        () => undefined,
      );
    }
  }

  return (
    <fieldset className="cartao grupo grupo-email-demanda">
      <legend>E-mail</legend>
      {!p.rascunho ? (
        <div className="botoes-email-demanda">
          {modos.map((m) => (
            <button key={m} className="botao secundario" type="button" onClick={() => abrir(m)}>
              {m === 'responder' ? '↩️ ' : m === 'encaminhar' ? '➡️ ' : '✉️ '}
              {ROTULO_MODO[m]}
            </button>
          ))}
          {p.escolta && (
            <button className="botao secundario" type="button" onClick={() => abrirEscolta(p.escolta!)}>
              🚓 E-mail de Escolta
            </button>
          )}
        </div>
      ) : (
        <Compor
          {...p}
          rascunho={p.rascunho}
          modelos={modelosDoModo(listaModelos, p.rascunho.modo)}
          assinaturas={assinaturas.valor ?? []}
        />
      )}
      {modelos.erro && <p className="mensagem erro">{modelos.erro}</p>}
      {enviados.valor && enviados.valor.length > 0 && <HistoricoEmails lista={enviados.valor} />}
    </fieldset>
  );
}

function Compor(
  p: Props & { rascunho: RascunhoEmail; modelos: ModeloEmail[]; assinaturas: Assinatura[] },
) {
  const r = p.rascunho;
  const { contatos, aviso: avisoContatos } = useContatosEmail();
  // Sempre a partir do rascunho mais novo (o desenho das assinaturas chega depois).
  const mudarRascunho = (f: (atual: RascunhoEmail) => RascunhoEmail) => p.aoMudar((a) => (a ? f(a) : a));
  const mudar = <K extends keyof DadosEmail>(k: K, v: DadosEmail[K]) => mudarRascunho((a) => ({ ...a, dados: { ...a.dados, [k]: v } }));

  // Login individual: "Transmitido por" é quem está logado (travado).
  const meu = responsavelDoRE(p.assinaturas, meuRE());
  useEffect(() => {
    if (meu && r.dados.transmissor !== meu) mudar('transmissor', meu);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meu, r.dados.transmissor]);

  const chefe = assinaturaChefe(p.assinaturas);
  const transmissor = r.dados.transmissor ? assinaturaDe(p.assinaturas, r.dados.transmissor) : undefined;
  const faltaAssinatura = !chefe
    ? 'Falta a assinatura do comandante (Capitão ou substituto) (Administrador → Assinaturas de e-mail).'
    : r.dados.transmissor && !transmissor?.nomeCompleto
      ? `Falta a assinatura de ${r.dados.transmissor} (Administrador → Assinaturas de e-mail).`
      : '';
  useEffect(() => {
    if (faltaAssinatura !== r.faltaAssinatura) mudarRascunho((a) => ({ ...a, faltaAssinatura }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [faltaAssinatura, r.faltaAssinatura]);

  // As assinaturas são desenhadas no modelo padrão, com os dados de cada um.
  useEffect(() => {
    let vivo = true;
    const desenhar = (a?: { nomeCompleto: string; posto: string }) => (a?.nomeCompleto ? desenharAssinatura(a).catch(() => '') : Promise.resolve(''));
    void Promise.all([desenhar(chefe), desenhar(transmissor)]).then(([c, t]) => vivo && mudarRascunho((a) => ({ ...a, imagens: { chefe: c, transmissor: t } })));
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chefe, transmissor]);

  const d = p.demanda;
  const numero = d.numero ? numeroMensagem({ numero: d.numero, numeroDocumento: d.numeroDocumento, dataEntrada: d.dataEntrada }) : numeroProvisorio(d.dataEntrada);
  const assunto = d.saida.replace(/\s+/g, ' ').trim();
  const vars = { demanda: assunto, numero, tipo: d.tipoSaida, origem: d.numeroOrigem };
  const titulo = tituloDoTipo(d.tipoSaida);
  const previa = useMemo(
    () =>
      montarHtmlEmail(
        {
          data: hojeISO(),
          numeroMensagem: numero,
          titulo,
          ao: aplicarModelo(r.dados.ao, vars),
          assunto: assunto || '(preencha a Demanda)',
          corpo: aplicarModelo(r.dados.corpo, vars),
          ...(r.original && r.modo !== 'novo' ? { original: r.original } : {}),
          ...r.extra,
        },
        r.imagens,
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [numero, titulo, assunto, d.numeroOrigem, d.tipoSaida, r.dados.ao, r.dados.corpo, r.original, r.modo, r.imagens, r.extra],
  );

  // Abriu antes de os modelos carregarem: aplica o primeiro quando chegarem (só se nada foi escrito ainda).
  const primeiro = p.modelos[0];
  useEffect(() => {
    if (!primeiro) return;
    mudarRascunho((a) =>
      a.modeloId || a.dados.ao || a.dados.corpo
        ? a
        : { ...a, modeloId: primeiro.id, fonte: { ao: primeiro.ao, corpo: primeiro.corpo }, preenchido: { ao: '', corpo: '' } },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [primeiro]);

  // O campo mostra o texto como vai sair: o modelo com os dados da demanda (e acompanha se a demanda mudar).
  useEffect(() => {
    mudarRascunho((a) => {
      const { texto, preenchido } = preencherDoModelo({ ao: a.dados.ao, corpo: a.dados.corpo }, a.fonte, a.preenchido, vars);
      if (texto.ao === a.dados.ao && texto.corpo === a.dados.corpo && preenchido.ao === a.preenchido.ao && preenchido.corpo === a.preenchido.corpo) return a;
      return { ...a, preenchido, dados: { ...a.dados, ...texto } };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [r.fonte, vars.demanda, vars.numero, vars.tipo, vars.origem]);

  function escolherModelo(id: string) {
    const m = p.modelos.find((x) => x.id === id);
    // Trocar de modelo troca o texto; "Sem modelo" deixa o texto como está, para escrever.
    mudarRascunho((a) =>
      m
        ? { ...a, modeloId: id, fonte: { ao: m.ao, corpo: m.corpo }, preenchido: { ao: '', corpo: '' }, dados: { ...a.dados, ao: !m.ao && a.dados.ao !== a.preenchido.ao ? a.dados.ao : '', corpo: '' } }
        : { ...a, modeloId: '', fonte: null },
    );
  }

  return (
    <div className="form-atalho-email compor-email-demanda" role="group" aria-label={ROTULO_MODO[r.modo]}>
      <div className="atalho-email-topo">
        <strong>
          {r.modo === 'responder' ? '↩️ ' : r.modo === 'encaminhar' ? '➡️ ' : '✉️ '}
          {ROTULO_MODO[r.modo]}
        </strong>
        <button className="botao secundario" type="button" onClick={() => p.aoMudar(null)}>
          ✕ Não enviar e-mail
        </button>
      </div>
      {!r.extra && (
        <Campo rotulo="Modelo">
          <select value={r.modeloId} onChange={(e) => escolherModelo(e.target.value)}>
            <option value="">Sem modelo (escrever)</option>
            {p.modelos.map((m) => (
              <option key={m.id} value={m.id}>
                {m.nome}
              </option>
            ))}
          </select>
        </Campo>
      )}
      <Campo rotulo="Para" obrigatorio erro={p.erros.para}>
        <input type="text" inputMode="email" autoComplete="off" value={r.dados.para} onChange={(e) => mudar('para', e.target.value)} />
      </Campo>
      <EscolherContato campo="Para" valor={r.dados.para} contatos={contatos} aviso={avisoContatos} aoEscolher={(v) => mudar('para', v)} />
      <Campo rotulo="Cc" erro={p.erros.cc}>
        <input type="text" inputMode="email" autoComplete="off" value={r.dados.cc} onChange={(e) => mudar('cc', e.target.value)} />
      </Campo>
      <EscolherContato campo="Cc" valor={r.dados.cc} contatos={contatos} aoEscolher={(v) => mudar('cc', v)} />
      <p className="ajuda-pendentes">Escolha da lista ou escreva à mão. Mais de um endereço: separe por vírgula.</p>
      <Campo rotulo="Ao" obrigatorio erro={p.erros.ao}>
        <input type="text" value={r.dados.ao} placeholder="Ao Sr. Cmt CPA M-11" onChange={(e) => mudar('ao', e.target.value)} />
      </Campo>
      <EscolherDestinatario valor={r.dados.ao} aoEscolher={(v) => mudar('ao', v)} />
      <EditorTexto rotulo="Texto" obrigatorio erro={p.erros.corpo} valor={r.dados.corpo} aoMudar={(v) => mudar('corpo', v)} linhas={5} />
      <p className="ajuda-pendentes">
        O texto já vem com os dados da demanda e pode ser editado.{r.extra ? '' : ' O assunto é a Demanda (resumo).'}
        {!d.numero && ' O nº com ____ é preenchido ao salvar.'}
      </p>
      <Campo rotulo="Transmitido por" obrigatorio erro={p.erros.transmissor}>
        <select value={r.dados.transmissor} disabled={Boolean(meu)} onChange={(e) => mudar('transmissor', e.target.value)}>
          <option value="">Escolha…</option>
          {p.responsaveis.map((x) => (
            <option key={x} value={x}>
              {x}
            </option>
          ))}
        </select>
      </Campo>
      {r.modo === 'encaminhar' && (
        <p className="ajuda-pendentes">{r.gmailId ? 'Os anexos do e-mail original vão junto.' : 'O e-mail original não foi achado: os anexos dele não vão junto.'}</p>
      )}
      <AnexosEmail arquivos={r.arquivos} aoMudar={(arquivos) => mudarRascunho((a) => ({ ...a, arquivos }))} />
      <details className="previa-email">
        <summary>Prévia {d.numero ? '' : '(o nº sai do Numerador ao salvar)'}</summary>
        <p className="pendente-detalhe">
          Assunto: {r.extra?.titulo ?? titulo} Nº {numero} - {r.extra?.assunto ?? assunto}
        </p>
        <div className="previa-email-corpo" dangerouslySetInnerHTML={{ __html: previa }} />
      </details>
      {faltaAssinatura && <p className="mensagem aviso">{faltaAssinatura}</p>}
    </div>
  );
}
