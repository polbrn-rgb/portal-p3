import { formatarData } from '../domain/datas';

/** Data de entrada no resumo da demanda, ao lado do número (no computador fica embaixo do número, sem o rótulo). */
export function DataEntrada({ data }: { data: string }) {
  if (!formatarData(data)) return null;
  return (
    <span className="item-entrada" title="Data de entrada">
      <span className="item-entrada-rotulo">Entrada </span>
      {formatarData(data)}
    </span>
  );
}
