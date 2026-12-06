import { useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Download, Lock, Paperclip, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import type { GuidanceMessageRow } from "@/lib/ebimbingan-database";
import { filePayload } from "@/lib/file-payload";
import { getGuidanceSignedUrl, sendGuidanceMessage } from "@/lib/ebimbingan.functions";

function fmtTime(value: string) {
  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Asia/Makassar",
  }).format(new Date(value));
}

export function EbimbinganChat({
  projectId,
  stageNumber,
  roomId,
  currentUserId,
  messages,
  locked,
  lockReason,
  canSend,
  onSynced,
}: {
  projectId: string;
  stageNumber: 1 | 2;
  roomId: string | null;
  currentUserId: string;
  messages: readonly GuidanceMessageRow[];
  locked: boolean;
  lockReason?: string | undefined;
  canSend: boolean;
  onSynced: () => Promise<void>;
}) {
  const sendMessage = useServerFn(sendGuidanceMessage);
  const getSignedUrl = useServerFn(getGuidanceSignedUrl);

  const [liveMessages, setLiveMessages] = useState<GuidanceMessageRow[]>([...messages]);
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setLiveMessages([...messages]);
  }, [messages]);

  const sortedMessages = useMemo(
    () =>
      [...liveMessages]
        .filter((m) => !roomId || m.room_id === roomId)
        .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()),
    [liveMessages, roomId],
  );

  useEffect(() => {
    if (!roomId || locked) return;
    const channel = supabase
      .channel(`ebimbingan-room-${roomId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "guidance_messages",
          filter: `room_id=eq.${roomId}`,
        },
        (payload) => {
          const incoming = payload.new as GuidanceMessageRow;
          if (!incoming?.id) return;
          setLiveMessages((prev) =>
            prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming],
          );
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [locked, roomId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [sortedMessages.length]);

  async function handleSend(event: React.FormEvent) {
    event.preventDefault();
    if (!text.trim() && !file) return;
    setBusy(true);
    setErrorMsg("");
    try {
      let attachment: { file_name: string; mime_type: string; file_base64: string } | undefined;
      if (file) {
        const payload = await filePayload(file, file.name);
        attachment = {
          file_name: payload.filename,
          mime_type: payload.mime,
          file_base64: payload.base64,
        };
      }
      const res = await sendMessage({
        data: {
          project_id: projectId,
          stage_number: stageNumber,
          body: text.trim(),
          attachment,
        },
      });
      setLiveMessages((prev) =>
        prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message],
      );
      setText("");
      setFile(null);
      await onSynced();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Pesan belum dapat dikirim.");
    } finally {
      setBusy(false);
    }
  }

  async function downloadAttachment(path: string, name: string) {
    try {
      const res = await getSignedUrl({ data: { project_id: projectId, file_path: path } });
      const a = document.createElement("a");
      a.href = res.url;
      a.download = name;
      a.rel = "noopener";
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Lampiran gagal diunduh.");
    }
  }

  if (locked) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 rounded-xl border bg-muted/30 p-8 text-center">
        <Lock className="size-7 text-muted-foreground" />
        <p className="text-sm font-semibold">Ruang Chat Tahap {stageNumber} Terkunci</p>
        <p className="max-w-md text-xs text-muted-foreground">
          {lockReason ??
            "Ruang chat dan konsultasi Tahap 2 akan terbuka otomatis setelah Pembimbing 1 memvalidasi Tahap 1."}
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col rounded-xl border bg-card">
      <div className="flex items-center justify-between border-b px-4 py-2.5">
        <div>
          <h4 className="text-sm font-bold">Ruang Konsultasi Tahap {stageNumber}</h4>
          <p className="text-xs text-muted-foreground">
            {stageNumber === 1
              ? "Komunikasi mahasiswa dengan Pembimbing 1 (riwayat tersimpan permanen)"
              : "Komunikasi mahasiswa dengan Pembimbing 2 (riwayat tersimpan permanen)"}
          </p>
        </div>
        <span className="text-xs text-muted-foreground">{sortedMessages.length} pesan</span>
      </div>

      <div className="max-h-96 min-h-56 space-y-2.5 overflow-y-auto bg-muted/15 p-4">
        {sortedMessages.length === 0 ? (
          <p className="py-10 text-center text-xs text-muted-foreground">
            Belum ada pesan pada Tahap {stageNumber}. Mulai diskusi bimbingan di bawah ini.
          </p>
        ) : (
          sortedMessages.map((msg) => {
            const mine = msg.sender_id === currentUserId;
            return (
              <div key={msg.id} className={`flex flex-col ${mine ? "items-end" : "items-start"}`}>
                <div
                  className={`max-w-[82%] rounded-xl border px-3 py-2 text-xs shadow-xs ${
                    mine ? "border-primary/30 bg-primary/10" : "bg-card"
                  }`}
                >
                  <div className="mb-1 flex items-center gap-2 text-[10px] font-semibold text-muted-foreground">
                    <span>{msg.sender_name}</span>
                    <span>•</span>
                    <span>{msg.sender_role_label}</span>
                  </div>
                  {msg.body && <p className="whitespace-pre-wrap text-foreground">{msg.body}</p>}
                  {msg.attachment_path && (
                    <button
                      type="button"
                      onClick={() =>
                        void downloadAttachment(
                          msg.attachment_path as string,
                          msg.attachment_name || "lampiran",
                        )
                      }
                      className="mt-1.5 inline-flex items-center gap-1 rounded border bg-background px-2 py-1 text-[11px] font-medium text-primary hover:bg-muted"
                    >
                      <Download className="size-3" />
                      {msg.attachment_name || "Unduh lampiran"}
                    </button>
                  )}
                  <p className="mt-1 text-right text-[10px] text-muted-foreground">
                    {fmtTime(msg.created_at)}
                  </p>
                </div>
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      {errorMsg && (
        <p role="alert" className="border-t bg-destructive/5 px-4 py-2 text-xs text-destructive">
          {errorMsg}
        </p>
      )}

      {canSend ? (
        <form onSubmit={(e) => void handleSend(e)} className="space-y-2 border-t p-3">
          <Textarea
            rows={2}
            placeholder={`Tulis pesan bimbingan Tahap ${stageNumber}…`}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground hover:text-primary">
              <Paperclip className="size-3.5" />
              <span>{file ? file.name : "Lampirkan PDF/DOCX (opsional)"}</span>
              <input
                type="file"
                accept=".pdf,.doc,.docx"
                className="sr-only"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
            </label>
            <Button type="submit" size="sm" disabled={busy} className="portal-gradient">
              <Send className="size-3.5" />
              Kirim Pesan
            </Button>
          </div>
        </form>
      ) : (
        <div className="border-t bg-muted/20 px-4 py-2 text-xs text-muted-foreground">
          Mode baca: hanya mahasiswa dan pembimbing aktif tahap {stageNumber} yang dapat mengirim
          pesan.
        </div>
      )}
    </div>
  );
}
