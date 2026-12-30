"use client";

import { useState, type ReactNode } from "react";

export type ProcessListRow = {
  id: string;
  title: string;
  description?: string | null;
  categories?: string[];
  content: ReactNode;
};

export default function ProcessListFilter({ rows, empty }: { rows: ProcessListRow[]; empty: string }) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const categories = [...new Set(rows.flatMap((row) => row.categories ?? []))].sort((left, right) => left.localeCompare(right, "de"));
  const search = query.trim().toLocaleLowerCase("de");
  const matches = rows.filter((row) => {
    const groups = row.categories ?? [];
    return (!category || (category === "__none__" ? groups.length === 0 : groups.includes(category))) &&
      [row.title, row.description, ...groups].some((value) => value?.toLocaleLowerCase("de").includes(search));
  });
  if (!rows.length) return <p className="text-muted">{empty}</p>;
  return <>
    <div style={{ display: "flex", flexWrap: "wrap", gap: "0.75rem", alignItems: "end" }}>
      <label>Suche <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
      {categories.length > 0 && <label>Kategorie <select value={category} onChange={(event) => setCategory(event.target.value)}>
        <option value="">Alle Kategorien</option>
        {categories.map((name) => <option key={name}>{name}</option>)}
        {rows.some((row) => !row.categories?.length) && <option value="__none__">Ohne Zuordnung</option>}
      </select></label>}
      {(query || category) && <button type="button" className="button-subtle" onClick={() => { setQuery(""); setCategory(""); }}>Filter zurücksetzen</button>}
    </div>
    {matches.length ? <ul style={{ listStyle: "none", padding: 0, display: "grid", gap: "0.75rem" }}>
      {matches.map((row) => <li key={row.id}>{row.content}</li>)}
    </ul> : <p role="status">Keine Treffer für diese Suche und Kategorie.</p>}
  </>;
}