const GATEWAY_URL = "https://connector-gateway.lovable.dev/telegram";

function headers() {
  const lovable = process.env["LOVABLE_API_KEY"];
  const tg = process.env["TELEGRAM_API_KEY"];
  if (!lovable) throw new Error("LOVABLE_API_KEY is not configured");
  if (!tg) throw new Error("TELEGRAM_API_KEY is not configured");
  return { Authorization: `Bearer ${lovable}`, "X-Connection-Api-Key": tg };
}

export async function tg<T = unknown>(method: string, body: object): Promise<T> {
  const res = await fetch(`${GATEWAY_URL}/${method}`, {
    method: "POST",
    headers: { ...headers(), "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Telegram ${method} failed [${res.status}]: ${text}`);
  const json = JSON.parse(text) as { ok: boolean; result: T; description?: string };
  if (!json.ok) throw new Error(`Telegram ${method}: ${json.description}`);
  return json.result;
}

export async function getBotUsername(): Promise<string | null> {
  try {
    const me = await tg<{ username?: string }>("getMe", {});
    return me.username ?? null;
  } catch (e) {
    console.error(e);
    return null;
  }
}

const MAX_BYTES = 15 * 1024 * 1024;

export async function downloadFile(fileId: string): Promise<Uint8Array> {
  const f = await tg<{ file_path?: string; file_size?: number }>("getFile", { file_id: fileId });
  if (!f.file_path) throw new Error("file has no path");
  if ((f.file_size ?? 0) > MAX_BYTES) throw new Error("too large");
  const res = await fetch(`${GATEWAY_URL}/file/${f.file_path}`, { headers: headers() });
  if (!res.ok || !res.body) throw new Error(`download failed [${res.status}]`);
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > MAX_BYTES) { await reader.cancel(); throw new Error("too large"); }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}

export function toBase64(bytes: Uint8Array) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export async function webhookSecret() {
  const key = process.env["TELEGRAM_API_KEY"] ?? "";
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`telegram-webhook:${key}`));
  return btoa(String.fromCharCode(...new Uint8Array(hash))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function sendDocument(chatId: number, file: { name: string; mime: string; bytes: Uint8Array }, caption?: string) {
  const form = new FormData();
  form.append("chat_id", String(chatId));
  if (caption) form.append("caption", caption);
  form.append("document", new Blob([new Uint8Array(file.bytes)], { type: file.mime }), file.name);
  const res = await fetch(`${GATEWAY_URL}/sendDocument`, { method: "POST", headers: headers(), body: form });
  if (!res.ok) throw new Error(`Telegram sendDocument failed [${res.status}]: ${await res.text()}`);
}
