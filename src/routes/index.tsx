import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import type { Session } from "@supabase/supabase-js";
import { toast } from "sonner";
import { Download, FileUp, Send, Loader2, LogOut, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { extractReceipt, getTelegramLink } from "@/lib/receipts.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Recibos — leitura automática para planilha" },
      { name: "description", content: "Envie fotos ou PDFs de recibos e receba tudo organizado numa planilha exportável para Excel." },
      { property: "og:title", content: "Recibos — leitura automática para planilha" },
      { property: "og:description", content: "Envie fotos ou PDFs de recibos e exporte para Excel." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Index,
});

function Index() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    return () => data.subscription.unsubscribe();
  }, []);
  if (session === undefined) return <div className="min-h-screen" />;
  return session ? <Dashboard email={session.user.email ?? ""} /> : <Auth />;
}

function Auth() {
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const { error } =
      mode === "in"
        ? await supabase.auth.signInWithPassword({ email, password })
        : await supabase.auth.signUp({ email, password, options: { emailRedirectTo: window.location.origin } });
    setBusy(false);
    if (error) toast.error(error.message);
    else if (mode === "up") toast.success("Conta criada! Confirme pelo link enviado ao seu e-mail.");
  }
  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4">
      <form onSubmit={submit} className="w-full max-w-sm space-y-4 rounded-xl border bg-card p-6 shadow-sm">
        <div>
          <h1 className="text-2xl font-semibold">Recibos</h1>
          <p className="text-sm text-muted-foreground">Seus recibos lidos e organizados em planilha.</p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="email">E-mail</Label>
          <Input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="password">Senha</Label>
          <Input id="password" type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        <Button type="submit" className="w-full" disabled={busy}>
          {mode === "in" ? "Entrar" : "Criar conta"}
        </Button>
        <button type="button" className="w-full text-sm text-muted-foreground underline" onClick={() => setMode(mode === "in" ? "up" : "in")}>
          {mode === "in" ? "Não tem conta? Criar conta" : "Já tem conta? Entrar"}
        </button>
      </form>
    </main>
  );
}

type Item = { description: string; quantity: number | null; amount: number | null };
const brl = (n: number | null, c = "BRL") =>
  n == null ? "—" : n.toLocaleString("pt-BR", { style: "currency", currency: c || "BRL" });
const fmtDate = (d: string | null) => (d ? d.split("-").reverse().join("/") : "—");

function Dashboard({ email }: { email: string }) {
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const extract = useServerFn(extractReceipt);
  const [pending, setPending] = useState(0);
  const linkFn = useServerFn(getTelegramLink);
  const tgLink = useMutation({
    mutationFn: () => linkFn(),
    onSuccess: (r) => {
      if (!r.bot) { toast.error("Bot do Telegram indisponível no momento."); return; }
      window.open(`https://t.me/${r.bot}?start=${r.code}`, "_blank");
      toast.success(r.linked ? "Telegram já ligado — é só enviar recibos ao bot." : "Toque em Iniciar no Telegram para ligar sua conta.");
    },
    onError: () => toast.error("Não foi possível gerar o link do Telegram."),
  });

  const receipts = useQuery({
    queryKey: ["receipts"],
    queryFn: async () => {
      const { data, error } = await supabase.from("receipts").select("*").order("receipt_date", { ascending: false, nullsFirst: false });
      if (error) throw error;
      return data;
    },
  });

  const upload = useMutation({
    mutationFn: async (file: File) => {
      const { fileToImages } = await import("@/lib/file-to-images");
      const images = await fileToImages(file);
      return extract({ data: { fileName: file.name, images } });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["receipts"] }),
    onError: (e, file) => toast.error(`${file.name}: ${e instanceof Error ? e.message : "erro ao ler"}`),
    onSettled: () => setPending((p) => p - 1),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("receipts").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["receipts"] }),
  });

  function onFiles(files: FileList | null) {
    if (!files) return;
    for (const f of Array.from(files)) {
      setPending((p) => p + 1);
      upload.mutate(f);
    }
    if (fileRef.current) fileRef.current.value = "";
  }

  async function exportXlsx() {
    const XLSX = await import("xlsx");
    const rows = (receipts.data ?? []).map((r) => ({
      Data: fmtDate(r.receipt_date),
      Estabelecimento: r.merchant ?? "",
      "CNPJ/CPF": r.tax_id ?? "",
      Categoria: r.category ?? "",
      "Forma de pagamento": r.payment_method ?? "",
      Moeda: r.currency ?? "",
      Total: r.total == null ? "" : Number(r.total),
      Itens: ((r.items as Item[]) ?? []).map((i) => `${i.quantity ?? 1}x ${i.description} (${i.amount ?? ""})`).join("; "),
      Arquivo: r.file_name ?? "",
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Recibos");
    XLSX.writeFile(wb, "recibos.xlsx");
  }

  const data = receipts.data ?? [];
  const total = data.reduce((s, r) => s + Number(r.total ?? 0), 0);

  return (
    <main className="mx-auto max-w-6xl px-4 py-8">
      <header className="mb-6 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold">Recibos</h1>
          <p className="truncate text-sm text-muted-foreground">{email}</p>
        </div>
        <Button variant="ghost" size="sm" onClick={() => supabase.auth.signOut()}>
          <LogOut className="size-4" /> Sair
        </Button>
      </header>

      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); onFiles(e.dataTransfer.files); }}
        className="mb-6 flex flex-col items-center gap-3 rounded-xl border-2 border-dashed bg-muted/40 p-8 text-center"
      >
        <FileUp className="size-8 text-muted-foreground" />
        <p className="text-sm text-muted-foreground">Arraste fotos ou PDFs de recibos aqui</p>
        <input ref={fileRef} type="file" accept="image/*,application/pdf" multiple hidden onChange={(e) => onFiles(e.target.files)} />
        <div className="flex flex-wrap justify-center gap-2">
          <Button onClick={() => fileRef.current?.click()}>Enviar recibos</Button>
          <Button variant="outline" onClick={() => tgLink.mutate()} disabled={tgLink.isPending}>
            <Send className="size-4" /> Ligar Telegram
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">Ou mande a foto/PDF para o bot no Telegram e ela aparece aqui.</p>
        {pending > 0 && (
          <p className="flex items-center gap-2 text-sm"><Loader2 className="size-4 animate-spin" /> Lendo {pending} recibo(s)…</p>
        )}
      </div>

      <div className="mb-3 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <p className="text-sm text-muted-foreground">{data.length} recibo(s) · Total {brl(total)}</p>
        <Button variant="outline" size="sm" onClick={exportXlsx} disabled={!data.length}>
          <Download className="size-4" /> Exportar Excel
        </Button>
      </div>

      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="bg-muted/60 text-left">
            <tr>
              {["Data", "Estabelecimento", "Categoria", "Pagamento", "Itens", "Total", ""].map((h) => (
                <th key={h} className="px-3 py-2 font-medium">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.map((r) => (
              <tr key={r.id} className="border-t align-top">
                <td className="px-3 py-2 whitespace-nowrap">{fmtDate(r.receipt_date)}</td>
                <td className="px-3 py-2">
                  <div className="font-medium">{r.merchant ?? "—"}</div>
                  {r.tax_id && <div className="text-xs text-muted-foreground">{r.tax_id}</div>}
                </td>
                <td className="px-3 py-2">{r.category}</td>
                <td className="px-3 py-2">{r.payment_method ?? "—"}</td>
                <td className="px-3 py-2 text-muted-foreground">{((r.items as Item[]) ?? []).length}</td>
                <td className="px-3 py-2 whitespace-nowrap font-medium">{brl(r.total == null ? null : Number(r.total), r.currency ?? "BRL")}</td>
                <td className="px-3 py-2">
                  <Button variant="ghost" size="icon" aria-label="Apagar" onClick={() => remove.mutate(r.id)}>
                    <Trash2 className="size-4" />
                  </Button>
                </td>
              </tr>
            ))}
            {!data.length && (
              <tr><td colSpan={7} className="px-3 py-10 text-center text-muted-foreground">
                {receipts.isLoading ? "Carregando…" : "Nenhum recibo ainda."}
              </td></tr>
            )}
          </tbody>
        </table>
      </div>
    </main>
  );
}
