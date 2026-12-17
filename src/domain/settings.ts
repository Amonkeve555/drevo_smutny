import { z } from "zod";
import {
  createDemoState,
  createEmptyState,
  type DemoState,
} from "@/demo/schema";
// JSONB may reorder object keys; reviewed content must not depend on transport key order.
function canonicalJson(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalJson);
  if (value !== null && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([key, item]) => [key, canonicalJson(item)]),
    );
  return value;
}
/** Compare the reviewed demo snapshot, never an authorization token for external actions. */
export async function settingsSnapshotHash(state: DemoState) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(JSON.stringify(canonicalJson(state))),
  );
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}
export const settingsCommandSchema = z
  .object({
    kind: z.literal("demo-reset"),
    acknowledged: z.literal(true),
    expected: z.string().regex(/^[a-f0-9]{64}$/),
  })
  .strict();
export type SettingsCommand = z.infer<typeof settingsCommandSchema>;
export async function applySettingsCommand(
  state: DemoState,
  input: SettingsCommand,
): Promise<DemoState> {
  const command = settingsCommandSchema.parse(input);
  if ((await settingsSnapshotHash(state)) !== command.expected)
    throw new Error(
      "Ukázková data se změnila. Zavřete potvrzení a zkontrolujte aktuální stav.",
    );
  return state.products?.length === 0 && state.stock.length === 0
    ? createEmptyState()
    : createDemoState();
}
export const integrations = [
  {
    id: "mail",
    name: "Vlastní e-mailová schránka",
    category: "E-maily",
    description: "Seznam, Gmail, firemní hosting a další schránky přes IMAP.",
    detail:
      "Vlastník firmy připojí existující schránku pomocí hesla pro aplikace. Aplikace poštu jen čte, nic nemaže ani neodesílá.",
    href: "/settings/mail",
    label: "Nastavit schránky",
  },
  {
    id: "mapy",
    name: "Mapy.com",
    category: "Rozvozy",
    description: "Výpočet kilometrů trasy rozvozu.",
    detail:
      "V Rozvozech spočítá kilometry ze Sivic přes zastávky a otevře trasu v Mapy.com. Pořadí zastávek určujete ručně, výsledek před uložením zkontrolujete. Klíč MAPY_API_KEY nastavuje správce na serveru.",
    href: "/deliveries",
    label: "Otevřít ruční plánování",
  },
  {
    id: "shoptet",
    name: "Shoptet",
    category: "Objednávky",
    description: "Budoucí propojení s e-shopem.",
    detail:
      "Objednávky, produkty ani zákazníky z e-shopu zatím nenačítáme. Před propojením bude potřeba dohodnout rozsah synchronizace.",
    href: "/cases",
    label: "Otevřít ukázkové zakázky",
  },
  {
    id: "sb-complete",
    name: "SB Complete",
    category: "Sklad",
    description: "Budoucí návaznost na skladový systém.",
    detail:
      "Podporovaný způsob propojení je potřeba ověřit s dodavatelem systému. Zásoby v aplikaci jsou fiktivní a se skladem se nesynchronizují.",
    href: "/inventory",
    label: "Otevřít ukázkový sklad",
  },
  {
    id: "ai",
    name: "AI asistent",
    category: "Asistent",
    description: "Návrhy textů a odpovědi nad ukázkou.",
    detail:
      "Používáme ukázková pravidla. Volitelné připojení OpenRouter nebo kompatibilní služby spravuje správce na serveru. Asistent nic sám neschvaluje ani neposílá.",
    href: "/settings/ai",
    label: "Zobrazit stav AI připojení",
  },
] as const;
