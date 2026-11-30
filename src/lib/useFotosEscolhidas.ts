import { useEffect, useRef, useState } from 'react';

export type Escolhida = { arquivo: File; url: string };

/** Fotos escolhidas no aparelho, com prévia (URL local liberada ao tirar, limpar ou sair da tela). */
export function useFotosEscolhidas() {
  const [escolhidas, setEscolhidas] = useState<Escolhida[]>([]);
  const urls = useRef<string[]>([]);
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  /** Junta as novas às já escolhidas; diz se entrou alguma. */
  function escolher(lista: FileList | null): boolean {
    if (!lista?.length) return false;
    const novas = Array.from(lista).map((arquivo) => {
      const url = URL.createObjectURL(arquivo);
      urls.current.push(url);
      return { arquivo, url };
    });
    setEscolhidas((atual) => [...atual, ...novas]);
    return true;
  }

  function tirar(url: string) {
    URL.revokeObjectURL(url);
    setEscolhidas((atual) => atual.filter((x) => x.url !== url));
  }

  function limpar() {
    escolhidas.forEach((x) => URL.revokeObjectURL(x.url));
    setEscolhidas([]);
  }

  return { escolhidas, escolher, tirar, limpar };
}
