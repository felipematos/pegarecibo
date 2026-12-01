// Converts a foreign-currency total to BRL using the rate of the receipt date.
// 1) ECB rates (Frankfurter) for the date; 2) fawazahmed0 currency-api for the date (covers more currencies, from 2024-03);
// 3) latest currency-api rate as a last resort.
async function json<T>(url: string): Promise<T | null> {
  try {
    const r = await fetch(url);
    return r.ok ? ((await r.json()) as T) : null;
  } catch {
    return null;
  }
}

export async function fxRate(currency: string, date: string | null): Promise<number | null> {
  const cur = currency.toUpperCase();
  const today = new Date().toISOString().slice(0, 10);
  const day = date && date <= today ? date : null;
  const f = await json<{ rates?: { BRL?: number } }>(`https://api.frankfurter.dev/v1/${day ?? "latest"}?from=${encodeURIComponent(cur)}&to=BRL`);
  if (f?.rates?.BRL) return f.rates.BRL;
  const lc = encodeURIComponent(cur.toLowerCase());
  for (const tag of day ? [day, "latest"] : ["latest"]) {
    const c = await json<Record<string, Record<string, number>>>(
      `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@${tag}/v1/currencies/${lc}.min.json`,
    );
    const rate = c?.[cur.toLowerCase()]?.["brl"];
    if (rate) return rate;
  }
  return null;
}

export async function toBrl(total: number | null, currency: string | null, date: string | null) {
  const cur = (currency || "BRL").toUpperCase();
  if (total == null || cur === "BRL") return { total_brl: null, fx_rate: null };
  const rate = await fxRate(cur, date);
  if (!rate) return { total_brl: null, fx_rate: null };
  return { total_brl: Math.round(total * rate * 100) / 100, fx_rate: Math.round(rate * 1e6) / 1e6 };
}
