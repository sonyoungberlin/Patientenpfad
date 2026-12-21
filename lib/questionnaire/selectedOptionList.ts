export function formatSelectedOptionList(fragments: readonly string[], conjunction: "and" | "or" = "and"): string {
  const items = fragments.map((fragment) => fragment.trim()).filter(Boolean);
  if (items.length < 2) return items[0] ?? "";
  const connector = conjunction === "or" ? "oder" : "und";
  return `${items.slice(0, -1).join(", ")} ${connector} ${items[items.length - 1]}`;
}

export type ConditionalFieldList = {
  kind: "conditionalFieldList";
  fieldId?: never;
  prefix?: string;
  suffix?: string;
  conjunction?: "and" | "or";
  asParagraph?: boolean;
  emptyFallback?: string;
  entries: Array<{
    fieldId: string;
    optionValue: string;
    text: string;
    fallback?: boolean;
    detailsMode?: "append" | "replace";
    details?: Array<{
      fieldId: string;
      optionValue?: string;
      text?: string;
      prefix?: string;
      suffix?: string;
    }>;
  }>;
};

export type SelectedOptionListOutput = {
  prefix?: string;
  suffix?: string;
  emptyFallback?: string;
};

export function mapConditionalFieldList(
  list: ConditionalFieldList,
  fieldId: (id: string) => string,
  optionValue: (id: string, value: string) => string = (_id, value) => value,
): ConditionalFieldList {
  return {
    ...list,
    entries: list.entries.map((entry) => ({
      ...entry,
      fieldId: fieldId(entry.fieldId),
      optionValue: optionValue(entry.fieldId, entry.optionValue),
      ...(entry.details ? { details: entry.details.map((detail) => ({
        ...detail,
        fieldId: fieldId(detail.fieldId),
        ...(detail.optionValue !== undefined ? { optionValue: optionValue(detail.fieldId, detail.optionValue) } : {}),
      })) } : {}),
    })),
  };
}

export function resolveConditionalFieldList(
  list: ConditionalFieldList,
  values: (fieldId: string) => readonly string[],
  answer: (fieldId: string) => string | undefined,
  allowEmptyFallback = false,
): { text: string; fields: Set<string>; optionKeys: Set<string> } {
  const fields = new Set<string>();
  const optionKeys = new Set<string>();
  const fragments: string[] = [];
  const matches = list.entries.filter((entry) => values(entry.fieldId).includes(entry.optionValue));
  const hasRegularMatch = matches.some((entry) => !entry.fallback);
  for (const entry of matches) {
    if (hasRegularMatch && entry.fallback) continue;
    fields.add(entry.fieldId);
    optionKeys.add(JSON.stringify([entry.fieldId, entry.optionValue]));
    let fragment = entry.text;
    const detailFragments: string[] = [];
    const detailAffixes: Array<{ prefix: string; suffix: string }> = [];
    for (const detail of entry.details ?? []) {
      const text = detail.optionValue === undefined
        ? answer(detail.fieldId)
        : values(detail.fieldId).includes(detail.optionValue) ? detail.text : undefined;
      if (!text?.trim()) continue;
      fields.add(detail.fieldId);
      for (const value of detail.optionValue === undefined ? values(detail.fieldId) : [detail.optionValue]) {
        optionKeys.add(JSON.stringify([detail.fieldId, value]));
      }
      detailFragments.push(text.trim());
      detailAffixes.push({ prefix: detail.prefix ?? "", suffix: detail.suffix ?? "" });
    }
    if (entry.detailsMode === "replace" && detailFragments.length) {
      const replacement = formatSelectedOptionList(detailFragments, list.conjunction);
      const [firstAffix] = detailAffixes;
      fragment = firstAffix && detailAffixes.every(({ prefix, suffix }) => (
        prefix === firstAffix.prefix && suffix === firstAffix.suffix
      ))
        ? `${firstAffix.prefix}${replacement}${firstAffix.suffix}`
        : formatSelectedOptionList(detailFragments.map((text, index) => {
          const affix = detailAffixes[index]!;
          return `${affix.prefix}${text}${affix.suffix}`;
        }), list.conjunction);
    } else {
      fragment += detailFragments.map((text, index) => {
        const affix = detailAffixes[index]!;
        return `${affix.prefix}${text}${affix.suffix}`;
      }).join("");
    }
    fragments.push(fragment);
  }
  const text = formatSelectedOptionList(fragments, list.conjunction);
  if (!text && allowEmptyFallback && list.emptyFallback) {
    for (const entry of list.entries) {
      fields.add(entry.fieldId);
      for (const value of values(entry.fieldId)) {
        optionKeys.add(JSON.stringify([entry.fieldId, value]));
      }
    }
  }
  return {
    text: text
      ? `${list.prefix ?? ""}${text}${list.suffix ?? ""}`
      : allowEmptyFallback ? list.emptyFallback ?? "" : "",
    fields,
    optionKeys,
  };
}