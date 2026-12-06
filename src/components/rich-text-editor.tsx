import { promptInput } from "@/components/confirm-dialog";
import { useRef, useState, type ReactNode } from "react";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { TextStyleKit } from "@tiptap/extension-text-style";
import TextAlign from "@tiptap/extension-text-align";
import Image from "@tiptap/extension-image";
import Youtube from "@tiptap/extension-youtube";
import Highlight from "@tiptap/extension-highlight";
import { TableKit } from "@tiptap/extension-table";
import { Placeholder } from "@tiptap/extensions";
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Code2,
  Columns3,
  Eraser,
  Highlighter,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListOrdered,
  LoaderCircle,
  Minus,
  Quote,
  Redo2,
  Rows3,
  Strikethrough,
  Table2,
  Trash2,
  Underline as UnderlineIcon,
  Undo2,
  Unlink,
  Youtube as YoutubeIcon,
} from "lucide-react";
import { uploadContentImage } from "@/lib/content-media";

const fonts = [
  { label: "Roboto", value: "Roboto, sans-serif" },
  { label: "Arial", value: "Arial, sans-serif" },
  { label: "Georgia", value: "Georgia, serif" },
  { label: "Times New Roman", value: '"Times New Roman", serif' },
  { label: "Verdana", value: "Verdana, sans-serif" },
  { label: "Courier New", value: '"Courier New", monospace' },
];
const sizes = ["12px", "14px", "16px", "18px", "20px", "24px", "28px", "32px", "40px"];

function ToolButton({
  label,
  active,
  disabled,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={`flex size-8 items-center justify-center rounded-md transition-colors disabled:opacity-40 ${
        active ? "bg-primary text-primary-foreground" : "text-foreground hover:bg-campus-gold/20"
      }`}
    >
      {children}
    </button>
  );
}

function Divider() {
  return <span aria-hidden="true" className="mx-1 h-6 w-px bg-border" />;
}

const selectClass = "h-8 rounded-md border bg-background px-2 text-sm text-foreground";

function Toolbar({ editor, onError }: { editor: Editor; onError: (message: string) => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      heading: [1, 2, 3, 4].find((level) => e.isActive("heading", { level })) ?? 0,
      font: (e.getAttributes("textStyle")["fontFamily"] as string | undefined) ?? "",
      size: (e.getAttributes("textStyle")["fontSize"] as string | undefined) ?? "",
      color: (e.getAttributes("textStyle")["color"] as string | undefined) ?? "#1f2937",
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      underline: e.isActive("underline"),
      strike: e.isActive("strike"),
      highlight: e.isActive("highlight"),
      link: e.isActive("link"),
      bullet: e.isActive("bulletList"),
      ordered: e.isActive("orderedList"),
      quote: e.isActive("blockquote"),
      code: e.isActive("codeBlock"),
      table: e.isActive("table"),
      align:
        (["left", "center", "right", "justify"] as const).find((a) =>
          e.isActive({ textAlign: a }),
        ) ?? "left",
      canUndo: e.can().undo(),
      canRedo: e.can().redo(),
    }),
  });
  const chain = () => editor.chain().focus();

  async function insertImage(file: File) {
    setUploading(true);
    try {
      const url = await uploadContentImage(file, "inline");
      chain()
        .setImage({ src: url, alt: file.name.replace(/\.[^.]+$/, "") })
        .run();
    } catch (error) {
      onError(error instanceof Error ? error.message : "Gambar belum dapat diunggah.");
    } finally {
      setUploading(false);
    }
  }

  async function setLink() {
    const previous = (editor.getAttributes("link")["href"] as string | undefined) ?? "https://";
    const url = await promptInput("Alamat tautan", {
      description: "Awali dengan https://, mailto:, atau tel:. Kosongkan untuk menghapus tautan.",
      defaultValue: previous,
    });
    if (url === null) return;
    if (!url.trim()) return void chain().extendMarkRange("link").unsetLink().run();
    if (!/^(https:\/\/|mailto:|tel:)/.test(url.trim()))
      return onError("Tautan harus diawali https://, mailto:, atau tel:.");
    chain().extendMarkRange("link").setLink({ href: url.trim(), target: "_blank" }).run();
  }

  async function addVideo() {
    const url = await promptInput("Sisipkan video YouTube", {
      placeholder: "https://www.youtube.com/watch?v=…",
    });
    if (!url) return;
    if (!/youtu(\.be|be\.com)\//.test(url))
      return onError("Saat ini video yang didukung adalah tautan YouTube.");
    chain().setYoutubeVideo({ src: url.trim() }).run();
  }

  return (
    <div className="sticky top-[65px] z-20 flex flex-wrap items-center gap-1 rounded-t-xl border-b bg-muted/80 p-2 backdrop-blur">
      <ToolButton label="Urungkan" disabled={!state.canUndo} onClick={() => chain().undo().run()}>
        <Undo2 className="size-4" />
      </ToolButton>
      <ToolButton label="Ulangi" disabled={!state.canRedo} onClick={() => chain().redo().run()}>
        <Redo2 className="size-4" />
      </ToolButton>
      <Divider />
      <select
        aria-label="Gaya paragraf"
        className={selectClass}
        value={state.heading}
        onChange={(e) => {
          const level = Number(e.target.value) as 0 | 1 | 2 | 3 | 4;
          if (level === 0) chain().setParagraph().run();
          else chain().setHeading({ level }).run();
        }}
      >
        <option value={0}>Paragraf</option>
        <option value={1}>Judul 1</option>
        <option value={2}>Judul 2</option>
        <option value={3}>Judul 3</option>
        <option value={4}>Judul 4</option>
      </select>
      <select
        aria-label="Jenis huruf"
        className={selectClass}
        value={state.font}
        onChange={(e) => {
          if (e.target.value) chain().setFontFamily(e.target.value).run();
          else chain().unsetFontFamily().run();
        }}
      >
        <option value="">Huruf bawaan</option>
        {fonts.map((font) => (
          <option key={font.value} value={font.value}>
            {font.label}
          </option>
        ))}
      </select>
      <select
        aria-label="Ukuran huruf"
        className={selectClass}
        value={state.size}
        onChange={(e) => {
          if (e.target.value) chain().setFontSize(e.target.value).run();
          else chain().unsetFontSize().run();
        }}
      >
        <option value="">Ukuran</option>
        {sizes.map((size) => (
          <option key={size} value={size}>
            {size.replace("px", "")}
          </option>
        ))}
      </select>
      <Divider />
      <ToolButton label="Tebal" active={state.bold} onClick={() => chain().toggleBold().run()}>
        <Bold className="size-4" />
      </ToolButton>
      <ToolButton label="Miring" active={state.italic} onClick={() => chain().toggleItalic().run()}>
        <Italic className="size-4" />
      </ToolButton>
      <ToolButton
        label="Garis bawah"
        active={state.underline}
        onClick={() => chain().toggleUnderline().run()}
      >
        <UnderlineIcon className="size-4" />
      </ToolButton>
      <ToolButton label="Coret" active={state.strike} onClick={() => chain().toggleStrike().run()}>
        <Strikethrough className="size-4" />
      </ToolButton>
      <label
        title="Warna teks"
        className="flex size-8 cursor-pointer items-center justify-center rounded-md hover:bg-campus-gold/20"
      >
        <span className="sr-only">Warna teks</span>
        <input
          type="color"
          value={state.color.startsWith("#") ? state.color : "#1f2937"}
          onChange={(e) => chain().setColor(e.target.value).run()}
          className="size-5 cursor-pointer border-0 bg-transparent p-0"
        />
      </label>
      <ToolButton
        label="Stabilo"
        active={state.highlight}
        onClick={() => chain().toggleHighlight().run()}
      >
        <Highlighter className="size-4" />
      </ToolButton>
      <Divider />
      <ToolButton
        label="Rata kiri"
        active={state.align === "left"}
        onClick={() => chain().setTextAlign("left").run()}
      >
        <AlignLeft className="size-4" />
      </ToolButton>
      <ToolButton
        label="Rata tengah"
        active={state.align === "center"}
        onClick={() => chain().setTextAlign("center").run()}
      >
        <AlignCenter className="size-4" />
      </ToolButton>
      <ToolButton
        label="Rata kanan"
        active={state.align === "right"}
        onClick={() => chain().setTextAlign("right").run()}
      >
        <AlignRight className="size-4" />
      </ToolButton>
      <ToolButton
        label="Rata kiri-kanan"
        active={state.align === "justify"}
        onClick={() => chain().setTextAlign("justify").run()}
      >
        <AlignJustify className="size-4" />
      </ToolButton>
      <Divider />
      <ToolButton
        label="Daftar berpoin"
        active={state.bullet}
        onClick={() => chain().toggleBulletList().run()}
      >
        <List className="size-4" />
      </ToolButton>
      <ToolButton
        label="Daftar bernomor"
        active={state.ordered}
        onClick={() => chain().toggleOrderedList().run()}
      >
        <ListOrdered className="size-4" />
      </ToolButton>
      <ToolButton
        label="Kutipan"
        active={state.quote}
        onClick={() => chain().toggleBlockquote().run()}
      >
        <Quote className="size-4" />
      </ToolButton>
      <ToolButton
        label="Blok kode"
        active={state.code}
        onClick={() => chain().toggleCodeBlock().run()}
      >
        <Code2 className="size-4" />
      </ToolButton>
      <ToolButton label="Garis pemisah" onClick={() => chain().setHorizontalRule().run()}>
        <Minus className="size-4" />
      </ToolButton>
      <Divider />
      <ToolButton label="Sisipkan tautan" active={state.link} onClick={setLink}>
        <Link2 className="size-4" />
      </ToolButton>
      <ToolButton
        label="Hapus tautan"
        disabled={!state.link}
        onClick={() => chain().unsetLink().run()}
      >
        <Unlink className="size-4" />
      </ToolButton>
      <ToolButton
        label="Sisipkan gambar"
        disabled={uploading}
        onClick={() => fileRef.current?.click()}
      >
        {uploading ? (
          <LoaderCircle className="size-4 animate-spin" />
        ) : (
          <ImagePlus className="size-4" />
        )}
      </ToolButton>
      <input
        ref={fileRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void insertImage(file);
        }}
      />
      <ToolButton label="Sisipkan video YouTube" onClick={addVideo}>
        <YoutubeIcon className="size-4" />
      </ToolButton>
      <ToolButton
        label="Sisipkan tabel"
        onClick={() => chain().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}
      >
        <Table2 className="size-4" />
      </ToolButton>
      {state.table && (
        <>
          <ToolButton label="Tambah baris" onClick={() => chain().addRowAfter().run()}>
            <Rows3 className="size-4" />
          </ToolButton>
          <ToolButton label="Tambah kolom" onClick={() => chain().addColumnAfter().run()}>
            <Columns3 className="size-4" />
          </ToolButton>
          <ToolButton label="Hapus baris" onClick={() => chain().deleteRow().run()}>
            <span className="text-[10px] font-bold">−B</span>
          </ToolButton>
          <ToolButton label="Hapus kolom" onClick={() => chain().deleteColumn().run()}>
            <span className="text-[10px] font-bold">−K</span>
          </ToolButton>
          <ToolButton label="Hapus tabel" onClick={() => chain().deleteTable().run()}>
            <Trash2 className="size-4" />
          </ToolButton>
        </>
      )}
      <Divider />
      <ToolButton label="Hapus format" onClick={() => chain().unsetAllMarks().clearNodes().run()}>
        <Eraser className="size-4" />
      </ToolButton>
    </div>
  );
}

export function RichTextEditor({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
}) {
  const [error, setError] = useState<string | null>(null);
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        link: { openOnClick: false, autolink: true, protocols: ["https", "mailto", "tel"] },
      }),
      TextStyleKit,
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      Image.configure({ HTMLAttributes: { loading: "lazy" } }),
      Youtube.configure({ nocookie: true, width: 640, height: 360 }),
      Highlight,
      TableKit.configure({ table: { resizable: false } }),
      Placeholder.configure({ placeholder: placeholder ?? "Mulai menulis…" }),
    ],
    content: toEditorHtml(value),
    editorProps: {
      attributes: {
        class: "rich-content min-h-[28rem] px-5 py-4 focus:outline-hidden sm:px-8 sm:py-6",
      },
    },
    onUpdate: ({ editor: e }) => onChange(e.isEmpty ? "" : e.getHTML()),
  });

  return (
    <div className="rounded-xl border bg-card shadow-sm">
      {editor ? (
        <Toolbar editor={editor} onError={setError} />
      ) : (
        <div className="h-12 rounded-t-xl border-b bg-muted/80" />
      )}
      {error && (
        <p role="alert" className="border-b bg-destructive/10 px-4 py-2 text-sm text-destructive">
          {error}{" "}
          <button type="button" className="ml-2 underline" onClick={() => setError(null)}>
            Tutup
          </button>
        </p>
      )}
      <EditorContent editor={editor} />
    </div>
  );
}

function toEditorHtml(value: string) {
  if (!value.trim() || value.trimStart().startsWith("<")) return value;
  const escape = (text: string) =>
    text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return value
    .split(/\n{2,}/)
    .map((p) => `<p>${escape(p).replace(/\n/g, "<br>")}</p>`)
    .join("");
}
