import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { getBuiltinServices } from "@/lib/builtin-services.functions";
import { configuredService, defaultBuiltinSettings } from "@/lib/builtin-service-settings";
import { serviceKeys, type ServiceKey } from "@/lib/service-config";

export function useBuiltinServices() {
  const read = useServerFn(getBuiltinServices);
  const [settings, setSettings] = useState(serviceKeys.map(defaultBuiltinSettings));
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    void read()
      .then((result) => {
        if (active) {
          setSettings(result.services);
          setReady(true);
        }
      })
      .catch(() => {
        if (active) setError("Formulir belum dapat dimuat. Muat ulang halaman.");
      });
    return () => {
      active = false;
    };
  }, [read]);
  const config = Object.fromEntries(
    settings.map((item) => [item.service, configuredService(item)]),
  ) as Record<ServiceKey, ReturnType<typeof configuredService>>;
  return { settings, config, ready, error };
}
