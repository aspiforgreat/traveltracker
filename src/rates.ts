/** Daily exchange rates, kept on the device so they also work offline. */
const DAY = 86_400_000;
type Rates = Record<string, number>;

export async function loadRates(base: string): Promise<Rates | null> {
  const key = `travel.rates.${base}`;
  let saved: { at: number; rates: Rates } | null = null;
  try { saved = JSON.parse(localStorage.getItem(key) ?? "null"); } catch { /* fetch again */ }
  if (saved?.rates && Date.now() - saved.at < DAY) return saved.rates;
  try {
    const res = await fetch(`https://open.er-api.com/v6/latest/${base}`);
    const body = await res.json();
    if (!res.ok || body.result !== "success") throw new Error("no rates");
    try { localStorage.setItem(key, JSON.stringify({ at: Date.now(), rates: body.rates })); } catch { /* only a cache */ }
    return body.rates;
  } catch {
    return saved?.rates ?? null;
  }
}
