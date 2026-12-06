import { MoreHorizontal, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export type ActionItem = {
  label: string;
  icon: LucideIcon;
  onSelect: () => void;
  destructive?: boolean;
  disabled?: boolean;
  hidden?: boolean;
};

/** One "Aksi" button that groups every row action into a dropdown. Destructive items go last, after a separator. */
export function ActionMenu({
  label,
  items,
  disabled,
}: {
  label: string;
  items: ActionItem[];
  disabled?: boolean;
}) {
  const visible = items.filter((item) => !item.hidden);
  const normal = visible.filter((item) => !item.destructive);
  const danger = visible.filter((item) => item.destructive);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={Boolean(disabled)}
          aria-label={`Aksi untuk ${label}`}
          className="shrink-0 rounded-full"
        >
          <MoreHorizontal aria-hidden="true" /> Aksi
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuLabel className="truncate text-xs text-muted-foreground">
          {label}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {normal.map(({ label: itemLabel, icon: Icon, onSelect, disabled: itemDisabled }) => (
          <DropdownMenuItem key={itemLabel} disabled={Boolean(itemDisabled)} onSelect={onSelect}>
            <Icon aria-hidden="true" className="text-campus-gold" /> {itemLabel}
          </DropdownMenuItem>
        ))}
        {danger.length > 0 && normal.length > 0 && <DropdownMenuSeparator />}
        {danger.map(({ label: itemLabel, icon: Icon, onSelect, disabled: itemDisabled }) => (
          <DropdownMenuItem
            key={itemLabel}
            disabled={Boolean(itemDisabled)}
            onSelect={onSelect}
            className="text-destructive focus:bg-destructive/10 focus:text-destructive"
          >
            <Icon aria-hidden="true" /> {itemLabel}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Copies text to the clipboard, falling back to a hidden textarea where the Clipboard API is blocked. */
export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  }
}
