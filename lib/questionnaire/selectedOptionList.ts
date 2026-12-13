export function formatSelectedOptionList(fragments: readonly string[]): string {
  const items = fragments.map((fragment) => fragment.trim()).filter(Boolean);
  if (items.length < 2) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} und ${items[items.length - 1]}`;
}