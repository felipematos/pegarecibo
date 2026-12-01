import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

type Row = Database["public"]["Tables"]["receipts"]["Row"];
type Item = { description: string; quantity: number | null; amount: number | null };

const schema = {
  type: "object",
  additionalProperties: false,
  required: ["reply", "export_format", "date_from", "date_to", "categories", "projects", "cost_centers", "receipt_ids"],
  properties: {
    reply: { type: "string", description: "Resposta em português para o usuário, texto simples" },
    export_format: { type: "string", enum: ["none", "xlsx", "pdf"] },
    date_from: { type: ["string", "null"], description: "YYYY-MM-DD, filtro do arquivo exportado" },
    date_to: { type: ["string", "null"] },
    categories: { type: ["array", "null"], items: { type: "string" } },
    projects: { type: ["array", "null"], items: { type: "string" } },
    cost_centers: { type: ["array", "null"], items: { type: "string" } },
    receipt_ids: { type: ["array", "null"], items: { type: "string" } },
  },
} as const;

type Plan = {
  reply: string; export_format: "none" | "xlsx" | "pdf"; date_from: string | null; date_to: string | null;
  categories: string[] | null; projects: string[] | null; cost_centers: string[] | null; receipt_ids: string[] | null;
};

const brl = (n: number | null, c = "BRL") =>
  n == null ? "" : n.toLocaleString("pt-BR", { style: "currency", currency: c || "BRL" });
const fmtDate = (d: string | null) => (d ? d.split("-").reverse().join("/") : "");

export async function answerQuestion(
  client: SupabaseClient<Database>, userId: string, question: string,
): Promise<{ reply: string; file?: { name: string; mime: string; bytes: Uint8Array } }> {
  const { data, error } = await client
    .from("receipts").select("*").eq("user_id", userId)
    .order("receipt_date", { ascending: false, nullsFirst: false }).limit(1000);
  if (error) throw new Error(error.message);
  const rows = data ?? [];
  const compact = rows.map((r) => ({
    id: r.id, data: r.receipt_date, estabelecimento: r.merchant, cnpj: r.tax_id, categoria: r.category, projeto: r.project, centro_custo: r.cost_center,
    pagamento: r.payment_method, total: r.total == null ? null : Number(r.total), moeda: r.currency, total_brl: r.total_brl == null ? null : Number(r.total_brl), cambio: r.fx_rate == null ? null : Number(r.fx_rate), itens: r.items,
  }));

  const { streamResponse } = await import("@lovable.dev/ai-gateway");
  const stream = await streamResponse({
    model: "openai/gpt-6-astra",
    reasoning: { effort: "low" },
    instructions:
      `Você é o assistente da planilha de recibos do usuário, respondendo pelo Telegram. Hoje é ${new Date().toISOString().slice(0, 10)}. ` +
      "Responda só com base nos recibos fornecidos; calcule somas com cuidado; valores em R$ no formato brasileiro; datas dd/mm/aaaa. " +
      "Para somas em reais de recibos em moeda estrangeira use total_brl. Seja breve, texto simples sem markdown. Se o usuário pedir a planilha/arquivo em Excel use export_format xlsx; em PDF use pdf; " +
      "preencha os filtros (datas, categorias, projetos, centros de custo, ids) só quando o pedido limitar o conteúdo, senão null. Não invente dados.",
    input: [
      { role: "user", content: [{ type: "input_text", text: `Recibos (JSON):\n${JSON.stringify(compact)}\n\nPergunta: ${question}` }] },
    ],
    text: { format: { type: "json_schema", name: "answer", schema, strict: true } },
  });
  let text = "";
  for await (const ev of stream) if (ev.type === "response.output_text.delta") text += ev.delta;
  const plan = JSON.parse(text) as Plan;
  if (plan.export_format === "none") return { reply: plan.reply };

  const cats = plan.categories?.map((c) => c.toLowerCase());
  const low = (xs: string[] | null) => xs?.map((x) => x.toLowerCase());
  const projs = low(plan.projects), ccs = low(plan.cost_centers);
  const sel = rows.filter((r) =>
    (!projs?.length || projs.includes((r.project ?? "").toLowerCase())) &&
    (!ccs?.length || ccs.includes((r.cost_center ?? "").toLowerCase())) &&
    (!plan.receipt_ids?.length || plan.receipt_ids.includes(r.id)) &&
    (!plan.date_from || (r.receipt_date ?? "") >= plan.date_from) &&
    (!plan.date_to || (r.receipt_date ?? "9999") <= plan.date_to) &&
    (!cats?.length || cats.includes((r.category ?? "").toLowerCase())),
  );
  const bytes = plan.export_format === "xlsx" ? await toXlsx(sel) : await toPdf(sel);
  return {
    reply: plan.reply,
    file: plan.export_format === "xlsx"
      ? { name: "recibos.xlsx", mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", bytes }
      : { name: "recibos.pdf", mime: "application/pdf", bytes },
  };
}

async function toXlsx(rows: Row[]) {
  const XLSX = await import("xlsx");
  const ws = XLSX.utils.json_to_sheet(rows.map((r) => ({
    Data: fmtDate(r.receipt_date), Estabelecimento: r.merchant ?? "", "CNPJ/CPF": r.tax_id ?? "",
    Categoria: r.category ?? "", Projeto: r.project ?? "", "Centro de custo": r.cost_center ?? "", "Forma de pagamento": r.payment_method ?? "", Moeda: r.currency ?? "",
    Total: r.total == null ? "" : Number(r.total),
    "Total (R$)": r.total_brl != null ? Number(r.total_brl) : (r.currency ?? "BRL") === "BRL" && r.total != null ? Number(r.total) : "",
    "Câmbio": r.fx_rate == null ? "" : Number(r.fx_rate),
    Itens: ((r.items as Item[]) ?? []).map((i) => `${i.quantity ?? 1}x ${i.description} (${i.amount ?? ""})`).join("; "),
  })));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Recibos");
  return new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" }) as ArrayBuffer);
}

async function toPdf(rows: Row[]) {
  const { PDFDocument, StandardFonts } = await import("pdf-lib");
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  // WinAnsi fonts: drop characters they can't encode
  const safe = (s: string) => s.replace(/[^\x20-\x7E\u00A0-\u00FF]/g, "");
  const cut = (s: string, w: number, f = font) => { s = safe(s); while (s && f.widthOfTextAtSize(s, 9) > w) s = s.slice(0, -1); return s; };
  const cols = [{ h: "Data", w: 60 }, { h: "Estabelecimento", w: 150 }, { h: "Categoria", w: 80 }, { h: "Projeto/CC", w: 110 }, { h: "Pagamento", w: 70 }, { h: "Total", w: 75 }];
  let page = doc.addPage([595, 842]);
  let y = 800;
  page.drawText("Recibos", { x: 40, y, size: 16, font: bold });
  y -= 28;
  const header = () => { let x = 40; for (const c of cols) { page.drawText(c.h, { x, y, size: 9, font: bold }); x += c.w; } y -= 16; };
  header();
  let total = 0;
  for (const r of rows) {
    if (y < 50) { page = doc.addPage([595, 842]); y = 800; header(); }
    const t = r.total == null ? null : Number(r.total);
    total += Number(r.total_brl ?? ((r.currency ?? "BRL") === "BRL" ? t ?? 0 : 0));
    const vals = [fmtDate(r.receipt_date), r.merchant ?? "", r.category ?? "", [r.project, r.cost_center].filter(Boolean).join(" / "), r.payment_method ?? "", brl(t, r.currency ?? "BRL")];
    let x = 40;
    vals.forEach((v, i) => { const c = cols[i]!; page.drawText(cut(v, c.w - 6), { x, y, size: 9, font }); x += c.w; });
    y -= 14;
  }
  y -= 8;
  if (y < 50) { page = doc.addPage([595, 842]); y = 800; }
  page.drawText(safe(`${rows.length} recibo(s) - Total ${brl(total)}`), { x: 40, y, size: 10, font: bold });
  return await doc.save();
}
