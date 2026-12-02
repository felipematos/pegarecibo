<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Receipts app
- Receipt reading lives in src/lib/receipts.server.ts (readReceipt/saveReceipt), shared by the upload server fn and the Telegram webhook — why: one extraction pipeline.
- Browser converts PDFs to JPEGs (pdfjs) before upload; Telegram PDFs go to the model as input_file — why: no PDF renderer on Workers.
- Telegram chats map to users via telegram_links (/start <code>); webhook at /api/public/telegram/webhook verifies X-Telegram-Bot-Api-Secret-Token derived from TELEGRAM_API_KEY.
- Unlinked Telegram chats get a 24h invite link (?tg=<code>, table telegram_pending); the app stores it in localStorage across sign-in and claims it via claimTelegram — why: OAuth redirect drops query strings.
- Spreadsheet export is client-side xlsx — why: no server memory cost.
- Original receipt files live in private storage bucket "receipts" at <user_id>/<uuid>.<ext>, referenced by receipts.file_path — why: per-user folder RLS.
- Telegram text messages go to src/lib/telegram-agent.server.ts: user's receipts (max 1000) are passed to the model, which returns a reply plus optional xlsx/pdf export filters; files are built server-side (xlsx, pdf-lib) — why: simple, no tool-calling loop.

<!-- lovable-local-agent:start -->
## Lovable local-agent rules (YOLO and preview tests)

These instructions apply only to the local coding agent. Do not copy them into Lovable chat, Project knowledge, or Workspace knowledge.

Canonical settings live in `.lovable-agent/config.json` (Lovable Agent Skills v2.3.2+).

- **YOLO is on** (`deploy.yolo_mode: true`), authorized by Felipe on 02/12/2026 15:14 BRT (t91u). Submit in-scope Lovable apply/deploy prompts without asking again. `deploy.mode: auto` selects transport (browser, then MCP, then a manual prompt); it does not enable YOLO by itself.
- **Automatic tests are on:** `testing.enabled: true`, `testing.test_after_implementation: true`, and `test_after_deploy: smoke`. After implementation, run the affected Preview plans (`--changed` or `--smoke`). After a YOLO deploy, run smoke plans. If Preview/browser access is unavailable, give a manual checklist and do not block. Mark destructive, paid, or irreversible steps `[MANUAL]`.
- **Apply, test, publish** (t90u, 02/12/2026 15:13 BRT): ordinary migrations, edge functions, jobs, and other Lovable-backend actions do not need prior product-owner approval (`deploy.confirm_migrations: false`). After a hosted apply or deploy, test; if the tests pass, publish. Take a backup and check before destructive or backward-incompatible SQL. Never apply schema with `query_database`, the Cloud SQL editor, or other raw DDL — prepare files locally, then use one minimal apply prompt.
- Lovable credits are pre-authorized only for essential hosted-backend steps. YOLO does not authorize credit purchases, auto top-up, accepting Lovable drafts, or edits to Project/Workspace knowledge.
- Auto-push is a separate setting and is left off in this config. In Plano B, the executor still opens a draft PR and does not push to `main` itself.
- Never use Cursor agents or `cursor/*` models. Never commit secrets or `.lovable-agent/preview-token.local`.
<!-- lovable-local-agent:end -->
