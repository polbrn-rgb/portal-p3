// Anexos dos e-mails do portal (Numerador e atalhos): ficam no banco só até o motor enviar e depois são apagados.
// A lista de tipos é a mesma das regras do banco (firestore.rules, coleção arquivos): o teste confere.

/** Extensão -> tipo gravado no banco (e usado pelo Gmail para o anexo). */
export const TIPOS_ANEXO_EMAIL: Readonly<Record<string, string>> = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  odt: 'application/vnd.oasis.opendocument.text',
  ods: 'application/vnd.oasis.opendocument.spreadsheet',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  txt: 'text/plain',
};

/** Para o campo de arquivo ("accept"): só mostra no seletor o que pode ir. */
export const ACCEPT_ANEXO_EMAIL = Object.keys(TIPOS_ANEXO_EMAIL)
  .map((e) => `.${e}`)
  .join(',');

export const MAX_ANEXO_EMAIL = 10 * 1024 * 1024;
/** O Gmail aceita 25 MB por e-mail já codificado (o anexo cresce ~1/3): 18 MB de arquivos é o que cabe com folga. */
export const MAX_TOTAL_ANEXOS_EMAIL = 18 * 1024 * 1024;
export const MAX_QTD_ANEXOS_EMAIL = 10;

type Arq = { name: string; size: number };

/** Tipo do arquivo pela extensão ('' = não aceito). */
export function tipoDoAnexo(nome: string): string {
  const ext = /\.([a-z0-9]+)$/i.exec(nome.trim())?.[1]?.toLowerCase() ?? '';
  return TIPOS_ANEXO_EMAIL[ext] ?? '';
}

export function tamanhoLegivel(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
}

/** Confere a lista inteira ('' = pode enviar). */
export function erroDosAnexos(arquivos: readonly Arq[]): string {
  if (arquivos.length > MAX_QTD_ANEXOS_EMAIL) return `No máximo ${MAX_QTD_ANEXOS_EMAIL} anexos por e-mail.`;
  const errado = arquivos.find((a) => !tipoDoAnexo(a.name));
  if (errado) return `${errado.name}: tipo não aceito. Vale PDF, Word, Excel, PowerPoint, LibreOffice, JPG, PNG ou TXT.`;
  const vazio = arquivos.find((a) => a.size === 0);
  if (vazio) return `${vazio.name} está vazio.`;
  const grande = arquivos.find((a) => a.size > MAX_ANEXO_EMAIL);
  if (grande) return `${grande.name} tem ${tamanhoLegivel(grande.size)}: cada anexo pode ter no máximo 10 MB.`;
  const total = arquivos.reduce((s, a) => s + a.size, 0);
  if (total > MAX_TOTAL_ANEXOS_EMAIL) return `Os anexos somam ${tamanhoLegivel(total)}: o e-mail aceita no máximo 18 MB.`;
  return '';
}

/** Junta os novos à lista sem repetir o mesmo arquivo (nome + tamanho). */
export function juntarAnexos<T extends Arq>(atual: readonly T[], novos: readonly T[]): T[] {
  const lista = [...atual];
  for (const n of novos) {
    if (!lista.some((a) => a.name === n.name && a.size === n.size)) lista.push(n);
  }
  return lista;
}
