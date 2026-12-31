"use client";

import { useId, useRef, useState } from "react";

export type CheckpointPickerOption = {
  id: string;
  title: string;
  labels: string[];
};

export default function SearchableCheckpointPicker({
  options,
  onSelect,
}: {
  options: CheckpointPickerOption[];
  onSelect: (id: string) => void;
}) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const normalizedQuery = query.trim().toLocaleLowerCase("de");
  const matches = normalizedQuery
    ? options
      .filter((option) => `${option.title}\n${option.labels.join("\n")}`.toLocaleLowerCase("de").includes(normalizedQuery))
      .sort((a, b) => a.title.localeCompare(b.title, "de"))
    : [];

  function select(id: string) {
    onSelect(id);
    setQuery("");
    inputRef.current?.focus();
  }

  return (
    <div style={{ display: "grid", gap: "0.35rem", flex: 1, minWidth: 0 }}>
      <label htmlFor={inputId} className="text-small text-muted">Checkpoint hinzufügen</label>
      <input
        ref={inputRef}
        id={inputId}
        type="search"
        aria-label="Checkpoint nach Titel oder Label suchen"
        autoComplete="off"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Titel oder Label eingeben"
        style={{
          fontFamily: "inherit",
          fontSize: "inherit",
          width: "100%",
          border: "1px solid var(--border)",
          borderRadius: "var(--radius)",
          background: "var(--background)",
          color: "var(--foreground)",
          padding: "0.4rem 0.55rem",
        }}
      />
      {normalizedQuery && (
        <ul
          aria-label="Checkpoint-Suchergebnisse"
          aria-live="polite"
          style={{
            listStyle: "none",
            margin: 0,
            padding: 0,
            maxHeight: "16rem",
            overflowY: "auto",
            border: "1px solid var(--border)",
            borderRadius: "var(--radius)",
          }}
        >
          {matches.length ? matches.map((option) => (
            <li key={option.id}>
              <button
                type="button"
                data-checkpoint-option={option.id}
                onClick={() => select(option.id)}
                style={{
                  display: "block",
                  width: "100%",
                  padding: "0.45rem 0.55rem",
                  border: 0,
                  borderBottom: "1px solid var(--border)",
                  background: "var(--background)",
                  color: "var(--foreground)",
                  textAlign: "left",
                  font: "inherit",
                  cursor: "pointer",
                }}
              >
                {option.title}
              </button>
            </li>
          )) : (
            <li className="text-small text-muted" style={{ padding: "0.45rem 0.55rem" }}>
              Keine passenden Checkpoints.
            </li>
          )}
        </ul>
      )}
    </div>
  );
}