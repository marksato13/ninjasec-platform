const MAX_SETTLEMENT_MINOR = 1_000_000_000;

export function parseSettlementAmount(value: string): { amountMinor: number } | { error: string } {
  const match = /^(\d{1,9})(?:[.,](\d{1,2}))?$/.exec(value);
  if (!match) return { error: "Ingresa un importe sin separadores de miles y con hasta dos decimales, por ejemplo 12,50." };

  // Convertir los dígitos directamente a céntimos evita redondear decimales.
  const [, units, fraction = ""] = match;
  const amountMinor = Number(units + fraction.padEnd(2, "0"));
  if (amountMinor === 0) return { error: "El importe mínimo es 0,01." };
  if (amountMinor > MAX_SETTLEMENT_MINOR) return { error: "El importe máximo es 10 000 000,00." };
  return { amountMinor };
}
