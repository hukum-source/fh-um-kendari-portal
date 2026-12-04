import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { translatePage } from "./portal-translation";
type Engine = {
  translate: (s: string) => Promise<string>;
  destroy: () => void;
};
type Native = {
  create: (options: {
    sourceLanguage: string;
    targetLanguage: string;
  }) => Promise<Engine>;
};
function localWorker(): Engine {
  const w = new Worker("/translate-worker.js", { type: "module" });
  let broken = false;
  let rejectCurrent: () => void = () => {};
  w.onerror = () => {
    broken = true;
    rejectCurrent();
  };
  return {
    translate: (s) =>
      new Promise<string>((resolve, reject) => {
        if (broken) {
          reject();
          return;
        }
        rejectCurrent = () => reject();
        w.onmessage = ({ data }) =>
          data.error ? reject() : resolve(data.text);
        w.postMessage(s);
      }),
    destroy: () => {
      w.terminate();
      rejectCurrent();
    },
  };
}
const Context = createContext<ReactNode>(null);
export function LanguageSwitch() {
  return (
    <div data-language-slot="" className="shrink-0">
      {useContext(Context)}
    </div>
  );
}
export function LanguageProvider({ children }: { children: ReactNode }) {
  const [english, setEnglish] = useState(false);
  const [status, setStatus] = useState("");
  const stop = useRef<() => void>(() => {});
  function select(en: boolean, download = false) {
    stop.current();
    setEnglish(en);
    setStatus("");
    try {
      localStorage.setItem("fh-language", en ? "en" : "id");
      if (download) localStorage.setItem("fh-local-model", "yes");
    } catch {
      /* Storage is optional. */
    }
    if (!en) return;
    let live = true,
      engine: Engine | undefined;
    const fail = () => {
      if (live) setStatus("error");
    };
    let undo = translatePage(null, fail);
    stop.current = () => {
      live = false;
      undo();
      engine?.destroy();
    };
    async function start() {
      const api = (window as Window & { Translator?: Native }).Translator;
      if (api && !download) {
        setStatus("loading");
        try {
          engine = await api.create({
            sourceLanguage: "id",
            targetLanguage: "en",
          });
        } catch {
          /* Offer the optional local model. */
        }
      }
      if (!live) {
        engine?.destroy();
        return;
      }
      let allowed = download;
      try {
        allowed ||= localStorage.getItem("fh-local-model") === "yes";
      } catch {
        /* optional */
      }
      if (!engine && !allowed) {
        setStatus("offer");
        return;
      }
      if (!engine) {
        setStatus("loading");
        engine = localWorker();
        await engine.translate("Selamat datang");
      }
      if (!live) return;
      undo();
      undo = translatePage((s) => engine!.translate(s), fail);
      setStatus("");
    }
    void start().catch(fail);
  }
  useEffect(() => {
    try {
      if (localStorage.getItem("fh-language") === "en") select(true);
    } catch {
      /* default Indonesian */
    }
    return () => stop.current();
  }, []);
  const control = (
    <div
      data-translation-control=""
      translate="no"
      lang="id"
      className="inline-flex items-center rounded-full border border-current/30 bg-background p-0.5 text-xs font-semibold text-foreground"
      role="group"
      aria-label="Bahasa / Language"
    >
      {(["ID", "EN"] as const).map((code) => (
        <button
          key={code}
          type="button"
          title={code === "ID" ? "Bahasa Indonesia" : "English"}
          aria-pressed={english === (code === "EN")}
          className="min-h-7 min-w-8 rounded-full px-1.5 aria-pressed:bg-primary aria-pressed:text-primary-foreground focus-visible:outline-2"
          onClick={() => select(code === "EN")}
        >
          {code}
        </button>
      ))}
    </div>
  );
  return (
    <Context.Provider value={control}>
      {children}
      <div className="fixed bottom-4 right-4 z-50 rounded-full shadow-md [body:has([data-language-slot])_&]:hidden">
        {control}
      </div>
      {english && status && (
        <aside
          data-translation-control=""
          translate="no"
          lang="id"
          role="status"
          className="fixed bottom-16 right-4 z-[100] w-80 max-w-[calc(100vw-2rem)] rounded-xl border bg-background p-4 text-sm text-foreground shadow-lg"
        >
          {status === "loading"
            ? "Menyiapkan penerjemah di perangkat ini…"
            : status === "offer"
              ? "Sebagian menu sudah diterjemahkan. Untuk menerjemahkan isi halaman, unduh paket bahasa ke perangkat ini. Ukurannya dapat melebihi 100 MB. Disarankan memakai Wi-Fi."
              : "Sebagian teks belum dapat diterjemahkan. Periksa koneksi atau gunakan fitur terjemahan browser."}
          <div className="mt-3 flex flex-wrap gap-3 font-semibold">
            {status !== "loading" && (
              <button
                type="button"
                className="underline"
                onClick={() => select(true, true)}
              >
                {status === "offer"
                  ? "Unduh dan terjemahkan"
                  : "Coba lagi dengan paket bahasa"}
              </button>
            )}
            <button type="button" onClick={() => select(false)}>
              Kembali ke ID
            </button>
            {status !== "loading" && (
              <button type="button" onClick={() => setStatus("")}>
                Tutup
              </button>
            )}
          </div>
        </aside>
      )}
    </Context.Provider>
  );
}
