/**
 * Entrega um arquivo ao navegador (também no celular): único jeito de baixar do portal.
 * O link entra na página antes do clique e a URL só é liberada 1 min depois — com a URL
 * liberada cedo (ou link fora da página) o navegador pode salvar como "download", sem nome.
 */
export function entregarAoAparelho(nome: string, dados: Blob | Uint8Array | string, tipo = 'application/octet-stream'): void {
  const blob = dados instanceof Blob ? dados : new Blob([dados as BlobPart], { type: tipo });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
