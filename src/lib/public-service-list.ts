import { builtinSlugs, type BuiltinSettings } from "./builtin-service-settings";

type CustomService = { slug: string; title: string; description: string; is_published: boolean };
export function activeServiceList(
  builtins: BuiltinSettings[] | undefined | null = [],
  custom: CustomService[] | undefined | null = [],
) {
  return [
    ...(builtins ?? [])
      .filter((item) => item.enabled)
      .map((item) => ({
        slug: builtinSlugs[item.service],
        label: item.label,
        description: item.description,
        icon: item.service,
      })),
    ...(custom ?? [])
      .filter((item) => item.is_published)
      .map((item) => ({
        slug: item.slug,
        label: item.title,
        description: item.description,
        icon: "custom" as const,
      })),
  ];
}
