import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { translatePage } from "./portal-translation";
import { translatePublic } from "./translation.functions";
import { createBatchTranslator } from "./translation-client";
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
  function select(en: boolean) {
    stop.current();
    setEnglish(en);
    setStatus("");
    try {
      localStorage.setItem("fh-language", en ? "en" : "id");
      localStorage.removeItem("fh-local-model");
    } catch {
      /* optional */
    }
    if (!en) return;
    const client = createBatchTranslator((data) => translatePublic({ data }));
    const undo = translatePage(client.translate, () => setStatus("error"));
    stop.current = () => {
      client.close();
      undo();
    };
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
          title={
            code === "ID"
              ? "Bahasa Indonesia"
              : "English · Public text translated via Google"
          }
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
          lang="en"
          role="status"
          className="fixed bottom-16 right-4 z-[100] w-80 max-w-[calc(100vw-2rem)] rounded-xl border bg-background p-4 text-sm text-foreground shadow-lg"
        >
          Some text could not be translated. The original Indonesian remains
          visible.
          <div className="mt-3 flex gap-3 font-semibold">
            <button type="button" onClick={() => select(true)}>
              Retry
            </button>
            <button type="button" onClick={() => setStatus("")}>
              Close
            </button>
          </div>
        </aside>
      )}
    </Context.Provider>
  );
}
