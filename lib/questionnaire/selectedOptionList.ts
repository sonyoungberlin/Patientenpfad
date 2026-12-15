export function formatSelectedOptionList(fragments: readonly string[], conjunction: "and" | "or" = "and"): string {
  const items = fragments.map((fragment) => fragment.trim()).filter(Boolean);
  if (items.length < 2) return items[0] ?? "";
  const connector = conjunction === "or" ? "oder" : "und";
  return `${items.slice(0, -1).join(", ")} ${connector} ${items[items.length - 1]}`;
}