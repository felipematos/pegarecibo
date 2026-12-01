import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import type { Session } from "@supabase/supabase-js";
import { toast } from "sonner";
import { Download, Eye, FileUp, Pencil, Send, Loader2, LogOut, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable/index";
import { claimTelegram, extractReceipt, getTelegramLink } from "@/lib/receipts.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { Database } from "@/integrations/supabase/types";

type Receipt = Database["public"]["Tables"]["receipts"]["Row"];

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
  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get("tg");
    if (code) {
      localStorage.setItem("pending_tg", code);
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, []);
  if (session === undefined) return <div className="min-h-screen" />;
  return session ? <Dashboard email={session.user.email ?? ""} /> : <Auth />;
}

function Auth() {
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  async function google() {
    const r = await lovable.auth.signInWithOAuth("google", { redirect_uri: window.location.origin });
    if (r.error) toast.error("Não foi possível entrar com Google.");
  }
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
        <Button type="button" variant="outline" className="w-full gap-2.5 border-[#747775] bg-white text-[#1F1F1F] hover:bg-[#F2F2F2]" onClick={google}>
          <svg aria-hidden="true" width="18" height="18" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"/><path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"/></svg>
          Continuar com Google
        </Button>
        <div className="flex items-center gap-3 text-xs text-muted-foreground"><span className="h-px flex-1 bg-border" />ou<span className="h-px flex-1 bg-border" /></div>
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
  const claimFn = useServerFn(claimTelegram);
  useEffect(() => {
    const code = localStorage.getItem("pending_tg");
    if (!code) return;
    localStorage.removeItem("pending_tg");
    claimFn({ data: { code } })
      .then((r) => (r.ok ? toast.success("Telegram ligado à sua conta!") : toast.error("Link do Telegram expirado. Mande uma mensagem ao bot para receber outro.")))
      .catch(() => toast.error("Não foi possível ligar o Telegram."));
  }, [claimFn]);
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
      const { data: u } = await supabase.auth.getUser();
      let filePath: string | undefined;
      if (u.user) {
        const ext = file.name.split(".").pop() || "bin";
        const path = `${u.user.id}/${crypto.randomUUID()}.${ext}`;
        const { error } = await supabase.storage.from("receipts").upload(path, file, { contentType: file.type });
        if (!error) filePath = path;
      }
      return extract({ data: { fileName: file.name, images, fileType: file.type, ...(filePath ? { filePath } : {}) } });
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["receipts"] }),
    onError: (e, file) => toast.error(`${file.name}: ${e instanceof Error ? e.message : "erro ao ler"}`),
    onSettled: () => setPending((p) => p - 1),
  });

  const remove = useMutation({
    mutationFn: async (r: Receipt) => {
      const { error } = await supabase.from("receipts").delete().eq("id", r.id);
      if (error) throw error;
      if (r.file_path) await supabase.storage.from("receipts").remove([r.file_path]);
    },
    onSuccess: () => { setDeleting(null); toast.success("Recibo excluído."); qc.invalidateQueries({ queryKey: ["receipts"] }); },
    onError: () => toast.error("Não foi possível excluir."),
  });
  const [editing, setEditing] = useState<Receipt | null>(null);
  const [deleting, setDeleting] = useState<Receipt | null>(null);

  async function viewOriginal(r: Receipt) {
    if (!r.file_path) { toast.error("O arquivo original deste recibo não foi guardado."); return; }
    const w = window.open("", "_blank");
    const { data, error } = await supabase.storage.from("receipts").createSignedUrl(r.file_path, 600);
    if (error || !data) { w?.close(); toast.error("Não foi possível abrir o arquivo."); return; }
    if (w) w.location.href = data.signedUrl; else window.location.href = data.signedUrl;
  }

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
      Projeto: r.project ?? "",
      "Centro de custo": r.cost_center ?? "",
      "Forma de pagamento": r.payment_method ?? "",
      Moeda: r.currency ?? "",
      Total: r.total == null ? "" : Number(r.total),
      "Total (R$)": r.total_brl != null ? Number(r.total_brl) : (r.currency ?? "BRL") === "BRL" && r.total != null ? Number(r.total) : "",
      "Câmbio": r.fx_rate == null ? "" : Number(r.fx_rate),
      Itens: ((r.items as Item[]) ?? []).map((i) => `${i.quantity ?? 1}x ${i.description} (${i.amount ?? ""})`).join("; "),
      Arquivo: r.file_name ?? "",
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Recibos");
    XLSX.writeFile(wb, "recibos.xlsx");
  }

  const data = receipts.data ?? [];
  const total = data.reduce((s, r) => s + Number(r.total_brl ?? ((r.currency ?? "BRL") === "BRL" ? r.total ?? 0 : 0)), 0);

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
              {["Data", "Estabelecimento", "Categoria", "Projeto / C. custo", "Pagamento", "Itens", "Moeda", "Total", "Total (R$)", ""].map((h) => (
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
                <td className="px-3 py-2">
                  <div>{r.project ?? "—"}</div>
                  {r.cost_center && <div className="text-xs text-muted-foreground">{r.cost_center}</div>}
                </td>
                <td className="px-3 py-2">{r.payment_method ?? "—"}</td>
                <td className="px-3 py-2 text-muted-foreground">{((r.items as Item[]) ?? []).length}</td>
                <td className="px-3 py-2">{r.currency ?? "BRL"}</td>
                <td className="px-3 py-2 whitespace-nowrap font-medium">
                  {brl(r.total == null ? null : Number(r.total), r.currency ?? "BRL")}
                </td>
                <td className="px-3 py-2 whitespace-nowrap font-medium">
                  {r.total_brl != null ? (
                    <>
                      {brl(Number(r.total_brl))}
                      <div className="text-xs font-normal text-muted-foreground">câmbio {Number(r.fx_rate).toLocaleString("pt-BR", { maximumFractionDigits: 6 })}</div>
                    </>
                  ) : (r.currency ?? "BRL") === "BRL" ? brl(r.total == null ? null : Number(r.total)) : "—"}
                </td>
                <td className="px-3 py-2">
                  <div className="flex justify-end gap-1">
                    <Button variant="ghost" size="icon" aria-label="Ver original" title="Ver original" onClick={() => viewOriginal(r)} disabled={!r.file_path}>
                      <Eye className="size-4" />
                    </Button>
                    <Button variant="ghost" size="icon" aria-label="Editar" title="Editar" onClick={() => setEditing(r)}>
                      <Pencil className="size-4" />
                    </Button>
                    <Button variant="ghost" size="icon" aria-label="Excluir" title="Excluir" onClick={() => setDeleting(r)}>
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
            {!data.length && (
              <tr><td colSpan={10} className="px-3 py-10 text-center text-muted-foreground">
                {receipts.isLoading ? "Carregando…" : "Nenhum recibo ainda."}
              </td></tr>
            )}
          </tbody>
        </table>
      </div>

      {editing && <EditDialog receipt={editing} onClose={() => setEditing(null)} />}
      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir recibo?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleting?.merchant ?? "Este recibo"} e o arquivo original serão apagados. Não dá para desfazer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={(e) => { e.preventDefault(); if (deleting) remove.mutate(deleting); }} disabled={remove.isPending}>
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  );
}

function EditDialog({ receipt, onClose }: { receipt: Receipt; onClose: () => void }) {
  const qc = useQueryClient();
  const [f, setF] = useState({
    merchant: receipt.merchant ?? "",
    tax_id: receipt.tax_id ?? "",
    receipt_date: receipt.receipt_date ?? "",
    total: receipt.total == null ? "" : String(receipt.total),
    currency: receipt.currency ?? "BRL",
    payment_method: receipt.payment_method ?? "",
    category: receipt.category ?? "",
    project: receipt.project ?? "",
    cost_center: receipt.cost_center ?? "",
  });
  const save = useMutation({
    mutationFn: async () => {
      const total = f.total.trim() === "" ? null : Number(f.total.replace(",", "."));
      if (total != null && Number.isNaN(total)) throw new Error("Valor total inválido.");
      const { toBrl } = await import("@/lib/fx");
      const fx = await toBrl(total, f.currency, f.receipt_date || null);
      const { error } = await supabase.from("receipts").update({
        ...fx,
        merchant: f.merchant || null, tax_id: f.tax_id || null, receipt_date: f.receipt_date || null,
        total, currency: f.currency || "BRL", payment_method: f.payment_method || null, category: f.category || null,
        project: f.project.trim() || null, cost_center: f.cost_center.trim() || null,
      }).eq("id", receipt.id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Recibo atualizado."); qc.invalidateQueries({ queryKey: ["receipts"] }); onClose(); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Não foi possível salvar."),
  });
  const all = (qc.getQueryData(["receipts"]) as Receipt[] | undefined) ?? [];
  const uniq = (xs: (string | null)[]) => [...new Set(xs.filter((x): x is string => !!x))].sort();
  const options = { projects: uniq(all.map((r) => r.project)), costCenters: uniq(all.map((r) => r.cost_center)) };
  const field = (k: keyof typeof f, label: string, type = "text", list?: string) => (
    <div className="space-y-1.5">
      <Label htmlFor={`e-${k}`}>{label}</Label>
      <Input id={`e-${k}`} type={type} {...(list ? { list } : {})} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
    </div>
  );
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Editar recibo</DialogTitle></DialogHeader>
        <form id="edit-receipt" className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
          <div className="sm:col-span-2">{field("merchant", "Estabelecimento")}</div>
          {field("tax_id", "CNPJ/CPF")}
          {field("receipt_date", "Data", "date")}
          {field("total", "Total")}
          {field("currency", "Moeda")}
          {field("payment_method", "Forma de pagamento")}
          {field("category", "Categoria")}
          {field("project", "Projeto", "text", "projects")}
          {field("cost_center", "Centro de custo", "text", "cost-centers")}
          <datalist id="projects">{options.projects.map((v) => <option key={v} value={v} />)}</datalist>
          <datalist id="cost-centers">{options.costCenters.map((v) => <option key={v} value={v} />)}</datalist>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button type="submit" form="edit-receipt" disabled={save.isPending}>Salvar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
