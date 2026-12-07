import { ACCEPT_ANEXO_EMAIL, erroDosAnexos, juntarAnexos, tamanhoLegivel } from '../../domain/anexoEmail';

/**
 * Anexos do e-mail (PDF, Word, Excel, PowerPoint, LibreOffice, imagem, TXT): escolhe um ou vários, cada um numa linha
 * com ❌ para tirar. Ficam no banco só até o motor enviar o e-mail.
 */
export function AnexosEmail(p: { arquivos: readonly File[]; aoMudar: (lista: File[]) => void }) {
  const erro = erroDosAnexos(p.arquivos);
  return (
    <div className={['anexos-email', erro ? 'com-erro' : ''].filter(Boolean).join(' ')}>
      <label className="botao-anexar">
        📎 Anexar arquivos
        <input
          type="file"
          multiple
          accept={ACCEPT_ANEXO_EMAIL}
          aria-label="Anexar arquivos ao e-mail"
          onChange={(e) => {
            const novos = Array.from(e.target.files ?? []);
            e.target.value = '';
            if (novos.length) p.aoMudar(juntarAnexos([...p.arquivos], novos));
          }}
        />
      </label>
      <p className="ajuda-pendentes">PDF, Word, Excel, PowerPoint, LibreOffice, JPG, PNG ou TXT. Até 10 MB cada e 18 MB no total. Não ficam salvos no portal: saem do banco assim que o e-mail é enviado.</p>
      {p.arquivos.length > 0 && (
        <ul className="lista-anexos" aria-label="Anexos escolhidos">
          {p.arquivos.map((a, i) => (
            <li key={`${a.name}|${a.size}`}>
              <span className="nome-anexo">{a.name}</span>
              <span className="tamanho-anexo">{tamanhoLegivel(a.size)}</span>
              <button type="button" className="tirar-anexo" aria-label={`Tirar ${a.name}`} onClick={() => p.aoMudar(p.arquivos.filter((_, j) => j !== i))}>
                ❌
              </button>
            </li>
          ))}
        </ul>
      )}
      {erro && (
        <p className="erro-campo" role="alert">
          {erro}
        </p>
      )}
    </div>
  );
}
