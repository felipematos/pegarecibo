// Converts a foreign-currency total to BRL using the ECB rate of the receipt date (Frankfurter API).
export async function toBrl(total: number | null, currency: string | null, date: string | null) {
  const cur = (currency || "BRL").toUpperCase();
  if (total == null || cur === "BRL") return { total_brl: null, fx_rate: null };
  const today = new Date().toISOString().slice(0, 10);
  const day = date && date <= today ? date : "latest";
  try {
    const res = await fetch(`https://api.frankfurter.dev/v1/${day}?from=${encodeURIComponent(cur)}&to=BRL`);
    if (!res.ok) return { total_brl: null, fx_rate: null };
    const j = (await res.json()) as { rates?: { BRL?: number } };
    const rate = j.rates?.BRL;
    if (!rate) return { total_brl: null, fx_rate: null };
    return { total_brl: Math.round(total * rate * 100) / 100, fx_rate: rate };
  } catch {
    return { total_brl: null, fx_rate: null };
  }
}
