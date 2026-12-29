import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { assinaturaDe, enviarEmailAtalho, observarAssinaturas, observarEmails, reenviarEmail, ultimosEnderecos } from '../../data/emails';
import { hojeISO } from '../../domain/datas';
import type { DadosDemanda } from '../../domain/demanda';
import {
  assinaturaChefe,
  EMAIL_FUNCIONAL,
  montarHtmlEmail,
  validarEmail,
  type AnexoEmail,
  type Assinatura,
  type AtalhoEmail as TipoAtalho,
  type DadosEmail,
  type EmailEnviado,
  type ErrosEmail,
} from '../../domain/email';
import { erroDosAnexos } from '../../domain/anexoEmail';
import { AnexosEmail } from './AnexosEmail';
import { db } from '../../lib/firebase';
import { desenharAssinatura } from '../../lib/assinatura';
import { cutucarMotor } from '../../lib/motor';
import { meuRE, responsavelDoRE } from '../../lib/quemSou';
import { useAoVivo } from '../../lib/useAoVivo';
import { useListas } from '../../lib/useListas';
import { Campo } from '../Campo';
import { EditorTexto } from './EditorTexto';
import { EscolherContato, useContatosEmail } from './EscolherContato';
import { EscolherDestinatario } from './EscolherDestinatario';

type Props = {
  atalho: TipoAtalho;
  refId: string;
  /** Textos que já vêm prontos (a P/3 pode mudar). */
  inicial: { ao: string; assunto: string; corpo: (assunto: string) => string };
  /** Linha do Numerador que dá o nº da mensagem. */
  demanda: (assunto: string, transmissor: string, hoje: string) => DadosDemanda;
  /** Planilha do Drive que pode ir junto, em Excel. */
  planilha?: { id: string; nome: string };
};

/**
 * Atalho de e-mail: monta a mensagem eletrônica no padrão da P/3, mostra a prévia e envia pelo Gmail da P/3
 * (o motor manda em até 10 minutos). Ao enviar, lança a MSG ELETRÔNICA no Numerador, que dá o número.
 */
export function AtalhoEmail({ atalho, refId, inicial, demanda, planilha }: Props) {
  const listas = useListas();
  const assinaturas = useAoVivo<Assinatura[]>((ok, erro) => observarAssinaturas(db, ok, erro), [], 'Não foi possível carregar as assinaturas.');
  const enviados = useAoVivo<EmailEnviado[]>((ok, erro) => observarEmails(db, atalho, refId, ok, erro), [atalho, refId]);
  const [aberto, setAberto] = useState(false);

  return (
    <div className="cartao grupo atalho-email">
      <div className="atalho-email-topo">
        <strong>✉️ E-mail</strong>
        {!aberto && (
          <button className="botao secundario" type="button" onClick={() => setAberto(true)}>
            Montar e-mail
          </button>
        )}
      </div>
      {aberto && (
        <FormAtalho
          atalho={atalho}
          refId={refId}
          inicial={inicial}
          demanda={demanda}
          planilha={planilha}
          responsaveis={listas.responsaveis.map((i) => i.valor)}
          assinaturas={assinaturas.valor ?? []}
          aoTerminar={() => setAberto(false)}
        />
      )}
      {enviados.valor && enviados.valor.length > 0 && <HistoricoEmails lista={enviados.valor} />}
    </div>
  );
}

function FormAtalho(
  p: Props & { responsaveis: string[]; assinaturas: Assinatura[]; aoTerminar: () => void },
) {
  const [dados, setDados] = useState<DadosEmail>(() => ({
    para: '',
    cc: EMAIL_FUNCIONAL,
    ao: p.inicial.ao,
    assunto: p.inicial.assunto,
    corpo: p.inicial.corpo(p.inicial.assunto),
    transmissor: '',
    anexarPlanilha: Boolean(p.planilha),
  }));
  const [erros, setErros] = useState<ErrosEmail>({});
  const { contatos, aviso: avisoContatos } = useContatosEmail();
  const [arquivos, setArquivos] = useState<File[]>([]);
  const [confirmar, setConfirmar] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erroGeral, setErroGeral] = useState('');
  const hoje = hojeISO();

  // Para/Cc da última vez que este atalho foi usado.
  useEffect(() => {
    void ultimosEnderecos(db, p.atalho).then((u) => u && setDados((d) => ({ ...d, para: d.para || u.para, cc: u.cc })));
  }, [p.atalho]);

  // Login individual: "Transmitido por" é quem está logado (travado).
  const meu = responsavelDoRE(p.assinaturas, meuRE());
  useEffect(() => {
    if (meu) setDados((d) => (d.transmissor === meu ? d : { ...d, transmissor: meu }));
  }, [meu]);

  const chefe = assinaturaChefe(p.assinaturas);
  const transmissor = dados.transmissor ? assinaturaDe(p.assinaturas, dados.transmissor) : undefined;
  const faltaAssinatura = !chefe
    ? 'Falta a assinatura do comandante (Capitão ou substituto) (Administrador → Assinaturas de e-mail).'
    : dados.transmissor && !transmissor?.nomeCompleto
      ? `Falta a assinatura de ${dados.transmissor} (Administrador → Assinaturas de e-mail).`
      : '';

  // As assinaturas são desenhadas no modelo padrão, com os dados de cada um.
  const [imagens, setImagens] = useState({ chefe: '', transmissor: '' });
  useEffect(() => {
    let vivo = true;
    const desenhar = (a?: { nomeCompleto: string; posto: string }) => (a?.nomeCompleto ? desenharAssinatura(a).catch(() => '') : Promise.resolve(''));
    void Promise.all([desenhar(chefe), desenhar(transmissor)]).then(([c, t]) => vivo && setImagens({ chefe: c, transmissor: t }));
    return () => {
      vivo = false;
    };
  }, [chefe, transmissor]);

  const previa = useMemo(
    () =>
      montarHtmlEmail(
        { data: hoje, numeroMensagem: `8BPMM-____/03/${hoje.slice(2, 4)}`, ao: dados.ao, assunto: dados.assunto, corpo: dados.corpo },
        imagens,
      ),
    [hoje, dados.ao, dados.assunto, dados.corpo, imagens],
  );

  const mudar = <K extends keyof DadosEmail>(k: K, v: DadosEmail[K]) => {
    setDados((d) => ({ ...d, [k]: v }));
    setConfirmar(false);
  };

  function conferir(e: FormEvent) {
    e.preventDefault();
    const encontrados = validarEmail(dados);
    const problemaAnexos = erroDosAnexos(arquivos);
    setErros(encontrados);
    const semImagem = !faltaAssinatura && (!imagens.chefe || !imagens.transmissor) ? 'Aguarde: desenhando as assinaturas…' : '';
    setErroGeral(faltaAssinatura || semImagem);
    if (Object.keys(encontrados).length > 0 || problemaAnexos || faltaAssinatura || semImagem) return;
    setConfirmar(true);
  }

  async function enviar() {
    setEnviando(true);
    setErroGeral('');
    try {
      const anexos: AnexoEmail[] = p.planilha && dados.anexarPlanilha ? [{ tipo: 'planilha', ...p.planilha }] : [];
      await enviarEmailAtalho(db, {
        atalho: p.atalho,
        refId: p.refId,
        email: dados,
        demanda: p.demanda(dados.assunto.trim(), dados.transmissor, hoje),
        anexos,
        imagens,
        arquivos,
      });
      cutucarMotor();
      p.aoTerminar();
    } catch {
      setErroGeral('Não foi possível enviar. Confira a internet e tente de novo.');
      setEnviando(false);
    }
  }

  return (
    <form className="form-atalho-email" onSubmit={conferir} noValidate>
      <Campo rotulo="Para" obrigatorio erro={erros.para}>
        <input type="text" inputMode="email" autoComplete="off" value={dados.para} placeholder="cpam11…@policiamilitar.sp.gov.br" onChange={(e) => mudar('para', e.target.value)} />
      </Campo>
      <EscolherContato campo="Para" valor={dados.para} contatos={contatos} aviso={avisoContatos} aoEscolher={(v) => mudar('para', v)} />
      <Campo rotulo="Cc" erro={erros.cc}>
        <input type="text" inputMode="email" autoComplete="off" value={dados.cc} onChange={(e) => mudar('cc', e.target.value)} />
      </Campo>
      <EscolherContato campo="Cc" valor={dados.cc} contatos={contatos} aoEscolher={(v) => mudar('cc', v)} />
      <p className="ajuda-pendentes">Escolha da lista ou escreva à mão. Mais de um endereço: separe por vírgula. Fica salvo para a próxima vez.</p>
      <Campo rotulo="Ao" obrigatorio erro={erros.ao}>
        <input type="text" value={dados.ao} onChange={(e) => mudar('ao', e.target.value)} />
      </Campo>
      <EscolherDestinatario valor={dados.ao} aoEscolher={(v) => mudar('ao', v)} />
      <Campo rotulo="Assunto" obrigatorio erro={erros.assunto}>
        <input type="text" value={dados.assunto} onChange={(e) => mudar('assunto', e.target.value)} />
      </Campo>
      <EditorTexto rotulo="Texto" obrigatorio erro={erros.corpo} valor={dados.corpo} aoMudar={(v) => mudar('corpo', v)} linhas={4} />
      <Campo rotulo="Transmitido por" obrigatorio erro={erros.transmissor}>
        <select value={dados.transmissor} disabled={Boolean(meu)} onChange={(e) => mudar('transmissor', e.target.value)}>
          <option value="">Escolha…</option>
          {p.responsaveis.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
      </Campo>

      <fieldset className="grupo-anexos">
        <legend>Anexos</legend>
        {p.planilha && (
          <label className="opcao">
            <input type="checkbox" checked={dados.anexarPlanilha} onChange={(e) => mudar('anexarPlanilha', e.target.checked)} />
            Planilha do EAP (Excel)
          </label>
        )}
        <AnexosEmail
          arquivos={arquivos}
          aoMudar={(lista) => {
            setArquivos(lista);
            setConfirmar(false);
          }}
        />
      </fieldset>

      <details className="previa-email" open>
        <summary>Prévia (o nº sai do Numerador ao enviar)</summary>
        <div className="previa-email-corpo" dangerouslySetInnerHTML={{ __html: previa }} />
      </details>

      {faltaAssinatura && <p className="mensagem aviso">{faltaAssinatura}</p>}
      {erroGeral && erroGeral !== faltaAssinatura && (
        <p className="mensagem erro" role="alert">
          {erroGeral}
        </p>
      )}

      {confirmar ? (
        <div className="confirmar-envio" role="alert">
          <p>
            Vai lançar a <strong>MSG ELETRÔNICA</strong> no Numerador e enviar pelo Gmail da P/3 para {dados.para.trim()}. Confirma?
          </p>
          <div className="acoes-linha">
            <button className="botao destaque" type="button" onClick={() => void enviar()} disabled={enviando}>
              {enviando ? 'Enviando…' : 'Sim, enviar'}
            </button>
            <button className="botao secundario" type="button" onClick={() => setConfirmar(false)} disabled={enviando}>
              Voltar
            </button>
          </div>
        </div>
      ) : (
        <div className="acoes-linha">
          <button className="botao destaque" type="submit">
            Enviar e-mail
          </button>
          <button className="botao secundario" type="button" onClick={p.aoTerminar}>
            Cancelar
          </button>
        </div>
      )}
    </form>
  );
}

function situacao(e: EmailEnviado): string {
  if (e.status === 'enviado') {
    const quando = e.enviadoEm ? new Date(e.enviadoEm) : null;
    return quando ? `Enviado em ${quando.toLocaleDateString('pt-BR')} às ${quando.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}` : 'Enviado';
  }
  if (e.status === 'erro') return `Erro: ${e.erro || 'desconhecido'}`;
  return 'Na fila (sai em até 10 minutos)…';
}

export function HistoricoEmails({ lista }: { lista: EmailEnviado[] }) {
  return (
    <ul className="historico-emails">
      {lista.map((e) => (
        <li key={e.id} className={`email-${e.status}`}>
          <strong>MSG {e.numeroMensagem}</strong>
          <span className="pendente-detalhe">para {e.para.join(', ')}</span>
          <span>{situacao(e)}</span>
          {e.status === 'erro' && (
            <button className="botao-link" type="button" onClick={() => void reenviarEmail(db, e.id).then(() => cutucarMotor())}>
              Tentar de novo
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}
