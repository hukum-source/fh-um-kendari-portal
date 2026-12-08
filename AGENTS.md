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

## Portal architecture

- Title reports reuse table columns and selected request codes/title keys; A4/F4 supports both orientations with top branding and centered footers. Why: avoid duplicates and misplaced print branding.
- PDF and Excel share bounded content-based widths; print reserves footer space and minimum short-column widths. Why: compact numbers without clipped answers.
- Title processing schedule is informational, not an automated delivery task. Why: display the stated workflow without changing submission decisions.

- Guidance settings reads follow module roles/Dean assignments; inventory file reads explicitly require the caller's unit permission. Why: avoid blanket settings access and implicit storage authorization through nested RLS alone.

- All admin submissions use per-service tabs in Layanan Mahasiswa; Form Layanan holds settings/templates. Why: one review location.

- Custom submission tables group by service slug and use current fields plus historical snapshots as columns. Why: form-specific answers and retired fields remain visible.

- Broadcast notification delivery runs in an AFTER trigger; timestamps use a separate BEFORE trigger. Why: recipient notifications reference the saved announcement and must not precede its insert.

- Keep public CMS routes and role-specific dashboard routes in TanStack Start, with Cloud tables enforcing ownership and roles through RLS; this keeps public pages crawlable and access checks server-enforced.
- Put database reads and writes in `createServerFn` handlers; load privileged clients only inside authorized handlers so credentials stay out of browser code.
- News and page bodies are HTML from the TipTap editor, sanitized server-side with `cleanBody` (src/lib/rich-text.server.ts) on save; old plain-text bodies still render via `RichContent`. Why: rich formatting without XSS.
- Private media uses /api/public/media and normalized old links; publication/ownership checks gate reads. Why: public images work without exposing drafts.
- Confirmations and short inputs use `confirmAction`/`promptInput` from src/components/confirm-dialog.tsx (host mounted in __root), never window.confirm/prompt/alert. Why: consistent portal-styled dialogs.
- Dashboard/editor writes use `useSavingServerFn` (src/hooks/use-saving-server-fn.ts), which invalidates the router after success. Why: managers seed local state from loader data, so stale loader cache made saved changes look lost after switching sections.
- Link inputs are normalized server-side with `normalizeLink` (src/lib/link-normalize.ts) before HTTPS checks. Why: links pasted without https:// made whole saves fail.
- Visitor stats: `recordPageView`/`getTrafficSummary` (src/lib/traffic.functions.ts) store only a daily SHA-256 hash of IP+UA in `page_views`; dashboard paths are not counted. Why: real-time stats without storing raw IPs.
- Letter QR codes point to public `/verifikasi-surat/$code`, which reads via the `verify_letter` RPC (issued/revoked only). Why: verification without exposing drafts.
- Exports use letterheadHtml/pageMarginCss and letterhead_print; letterhead template metadata is staff-only. Why: protect originals while preserving print output.
- Service exports are per service (no "all" export) and columns come from `serviceConfig[...].fields`. Why: owner wants tables/exports to mirror each form.
- Letter templates are .docx files in private `letter-templates`; `{{key}}` placeholders become form fields (src/lib/letter-template.ts), filled client-side with docxtemplater. Why: form adapts to whatever data a template needs.
- Translation: `translatePublicBatch` tries Google gtx, then falls back to the AI Gateway (openai/gpt-6-astra, JSON schema); the page translator covers public and dashboard text. Why: gtx is often blocked, and the owner wants the whole site translated.
- Backup/restore: Super Admin only, via `exportBackup`/`restoreBackup` (src/lib/backup.functions.ts). Tables come from `BACKUP_TABLES` (src/lib/backup.ts) in parent-first order, and restore upserts by primary key. Storage files and auth accounts are excluded. Why: a full data restore without touching login accounts.
- Sign-in is email/username/NIM/NIDN with a password only; Google and Lovable providers are disabled. Why: owner request.
- Partners: public `/mitra` lists `partners` with status active via `listPublicPartners`; staff manage them in the dashboard section "Mitra Kerja Sama" (RLS staff policies). Why: owner wants a partner table with logo, type and SK link.
- Server functions use `requireAuth` (src/lib/auth-mfa-middleware.ts), which wraps requireSupabaseAuth and rejects aal1 sessions for accounts with 2FA. Why: the TOTP gate was client-only.
- Pending service-catalog types live in a typed client adapter, not generated files. Why: compiles without schema changes.

- Tendik role assignments create missing published CMS profiles via restricted DB triggers; staff retain editing/publication control. Roles stay separate to prevent privilege escalation.
- Tendik career records are validated structured JSON on each profile; they inherit publication and staff access rules and save atomically with the profile.
- Public lecturer and tendik directories share PersonProfileCard and ProfilePortrait so portrait framing, navigation, and motion stay consistent across directory and detail views.
- Word headers/body and footers are converted separately, sanitized into letterhead settings, and rendered together for preview/print/PDF; originals stay private. Why: preserve both document ends.

- Built-in service form labels and availability are stored per service in public portal settings; deletion disables new submissions without removing historical requests or changing fixed service field keys and validation. Why: editable forms with safe history and stable reporting.
- Admin submission edits update only answers/title, leaving ownership, status, attachments, and field snapshots unchanged; custom form edits validate against the saved snapshot. Why: corrections must not alter review decisions or old form structure.

- Custom service choice answers are validated per field; checkbox arrays are JSON-encoded with legacy comma-separated reads, and documents use JSON metadata in existing answers plus private storage. Why: preserve item values including commas and enforce owned uploads with bounded file sizes without exposing permanent document URLs.
- Service results use private owner/admin storage reads; templates generate from validated answers, or Admin uploads PDF/DOCX through an authorized server function. Existing results cannot be overwritten. Why: students cannot issue results.
- Built-in submission tables use explicit service-specific column keys; actions/detail dialogs hold status and results. Why: avoid unwanted columns.
- Self-review blocked by prevent_self_review triggers + owner checks; restore keeps live columns only, skips caller-owned rows. Why: no self-approval.
- Installability uses manifest-only metadata and one shared install control; no offline app-shell worker. Why: install on desktop/mobile without caching private pages or disrupting preview.
- App icon badges use the authenticated exact unread notification count, refresh on own recipient events/read actions, and clear on sign-out; unsupported APIs fail silently. Why: accurate private counts without platform-wide badge promises.

- Guidance decisions, validations, certificate transitions, withdrawal, session deletion and revocation use authenticated transactional RPCs; activation requires the readiness RPC. Why: enforce stage order and preserve official history atomically.
- Inventory item creation keeps its authorized entry point visible when units are empty and creates the first owner unit within the same dialog using saveInventoryUnit. Why: an empty catalog must not hide the data-entry workflow.
- Scheduled guidance batches isolate each decision failure and rely on the transactional RPC for audit/notifications; progress and revision targets use the newest stage cycle. Why: one invalid decision must not block other projects or make an old completed cycle appear current.
