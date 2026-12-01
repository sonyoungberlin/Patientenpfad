"use client";

const REGIONS = [
  { id: "ruq", label: "rechter Oberbauch", short: "re. Oberbauch", x: 105, y: 60 },
  { id: "epigastrium", label: "Epigastrium", short: "Epigastrium", x: 155, y: 60 },
  { id: "luq", label: "linker Oberbauch", short: "li. Oberbauch", x: 205, y: 60 },
  { id: "right-flank", label: "rechte Flanke", short: "re. Flanke", x: 105, y: 108 },
  { id: "umbilical", label: "periumbilikal", short: "Nabelregion", x: 155, y: 108 },
  { id: "left-flank", label: "linke Flanke", short: "li. Flanke", x: 205, y: 108 },
  { id: "rlq", label: "rechter Unterbauch", short: "re. Unterbauch", x: 105, y: 156 },
  { id: "suprapubic", label: "suprapubisch", short: "suprapubisch", x: 155, y: 156 },
  { id: "llq", label: "linker Unterbauch", short: "li. Unterbauch", x: 205, y: 156 },
] as const;

const OTHER_REGIONS = [
  { id: "diffuse", label: "diffus" },
  { id: "other", label: "andere Region" },
] as const;

export default function AbdominalRegionSelector({
  value,
  onChange,
}: {
  value: string;
  onChange: (regionId: string) => void;
}) {
  function chooseOnKeyDown(event: React.KeyboardEvent<SVGGElement>, regionId: string) {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    onChange(regionId);
  }

  return (
    <fieldset style={{ display: "grid", gap: "0.5rem", border: 0, padding: 0, margin: 0 }}>
      <legend className="text-small">Abdomenregion über Schema auswählen</legend>
      <p className="text-muted text-small" style={{ margin: 0 }}>
        Die Auswahl wird mit dem Feld „Region“ synchronisiert. Die Seitenangaben beziehen sich auf die Patientenseite.
      </p>
      <svg
        viewBox="0 0 360 232"
        role="radiogroup"
        aria-label="Anatomisches Abdomen-Schema"
        style={{ width: "100%", maxWidth: "26rem", height: "auto" }}
      >
        <title>Ventralansicht des Abdomens mit neun Regionen</title>
        <desc>
          Schematische, eigenständig erstellte Vorderansicht. Die rechte Körperseite der untersuchten Person liegt links aus Betrachterperspektive.
        </desc>
        <path
          d="M112 20 C125 8 235 8 248 20 L267 36 L255 54 L249 75 L249 199 Q180 222 111 199 L111 75 L105 54 L93 36 Z"
          fill="none"
          stroke="var(--border)"
          strokeWidth="2"
        />
        {REGIONS.map((region) => {
          const selected = value === region.id;
          return (
            <g
              key={region.id}
              role="radio"
              aria-label={region.label}
              aria-checked={selected}
              tabIndex={0}
              onClick={() => onChange(region.id)}
              onKeyDown={(event) => chooseOnKeyDown(event, region.id)}
              style={{ cursor: "pointer" }}
            >
              <rect
                x={region.x}
                y={region.y}
                width="50"
                height="44"
                rx="4"
                fill={selected ? "#cfe5f2" : "var(--input-background)"}
                stroke={selected ? "#24617f" : "var(--border)"}
                strokeWidth={selected ? "2.5" : "1"}
              />
              <text
                x={region.x + 25}
                y={region.y + 25}
                textAnchor="middle"
                fontSize="8"
                fill="var(--foreground)"
                pointerEvents="none"
              >
                {region.short}
              </text>
            </g>
          );
        })}
      </svg>
      <div role="group" aria-label="Weitere Abdomenlokalisationen" style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem" }}>
        {OTHER_REGIONS.map((region) => (
          <button
            key={region.id}
            type="button"
            className="btn-secondary text-small"
            aria-pressed={value === region.id}
            onClick={() => onChange(region.id)}
          >
            {region.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
