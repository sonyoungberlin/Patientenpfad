"use client";

import { useState } from "react";
import type { MedicalAnatomyDiagram, MedicalScalarField } from "@/lib/medicalDocumentation/types";

type DiagramRegion = {
  id: string;
  label: string;
  shortLabel: string;
  x: number;
  y: number;
  side?: "left" | "right";
  shape?: "circle" | "rect";
};

const SIDE_LABELS = {
  left: "Patientenseite links (im Schema rechts)",
  right: "Patientenseite rechts (im Schema links)",
};

function patientSide(side: "left" | "right"): "left" | "right" {
  return side === "left" ? "right" : "left";
}

function regionsFor(
  diagram: MedicalAnatomyDiagram,
  view: "ventral" | "dorsal",
  optionIds: ReadonlySet<string>,
): DiagramRegion[] {
  const region = (
    id: string,
    label: string,
    shortLabel: string,
    x: number,
    y: number,
    side?: "left" | "right",
    shape?: "circle" | "rect",
  ): DiagramRegion | null => optionIds.has(id) ? { id, label, shortLabel, x, y, side, shape } : null;
  let candidates: Array<DiagramRegion | null>;

  if (diagram === "body") {
    candidates = view === "ventral"
      ? [
          region("head", "Kopf", "Kopf", 180, 34),
          region("face", "Gesicht", "Gesicht", 180, 58),
          region("neck", "Hals / Nacken", "Hals", 180, 80),
          region("shoulder", "Schulter", "Schulter", 116, 94, "left"),
          region("shoulder", "Schulter", "Schulter", 244, 94, "right"),
          region("chest", "Thorax", "Thorax", 180, 124),
          region("abdomen", "Abdomen", "Abdomen", 180, 166),
          region("pelvis", "Becken", "Becken", 180, 204),
          region("arm", "Arm", "Arm", 87, 152, "left"),
          region("arm", "Arm", "Arm", 273, 152, "right"),
          region("elbow", "Ellenbogen", "Ellenbogen", 74, 190, "left"),
          region("elbow", "Ellenbogen", "Ellenbogen", 286, 190, "right"),
          region("wrist-hand", "Handgelenk / Hand", "Hand", 60, 232, "left"),
          region("wrist-hand", "Handgelenk / Hand", "Hand", 300, 232, "right"),
          region("hip", "Hüfte", "Hüfte", 151, 226, "left"),
          region("hip", "Hüfte", "Hüfte", 209, 226, "right"),
          region("thigh", "Oberschenkel", "Oberschenkel", 153, 258, "left"),
          region("thigh", "Oberschenkel", "Oberschenkel", 207, 258, "right"),
          region("knee", "Knie", "Knie", 153, 300, "left"),
          region("knee", "Knie", "Knie", 207, 300, "right"),
          region("lower-leg", "Unterschenkel", "Unterschenkel", 153, 342, "left"),
          region("lower-leg", "Unterschenkel", "Unterschenkel", 207, 342, "right"),
          region("ankle-foot", "Sprunggelenk / Fuß", "Fuß", 153, 380, "left"),
          region("ankle-foot", "Sprunggelenk / Fuß", "Fuß", 207, 380, "right"),
        ]
      : [
          region("head", "Kopf", "Kopf", 180, 34),
          region("neck", "Hals / Nacken", "Nacken", 180, 80),
          region("shoulder", "Schulter", "Schulter", 116, 94, "left"),
          region("shoulder", "Schulter", "Schulter", 244, 94, "right"),
          region("back", "Rücken", "Rücken", 180, 150),
          region("arm", "Arm", "Arm", 87, 152, "left"),
          region("arm", "Arm", "Arm", 273, 152, "right"),
          region("elbow", "Ellenbogen", "Ellenbogen", 74, 190, "left"),
          region("elbow", "Ellenbogen", "Ellenbogen", 286, 190, "right"),
          region("wrist-hand", "Handgelenk / Hand", "Hand", 60, 232, "left"),
          region("wrist-hand", "Handgelenk / Hand", "Hand", 300, 232, "right"),
          region("hip", "Hüfte", "Hüfte", 151, 226, "left"),
          region("hip", "Hüfte", "Hüfte", 209, 226, "right"),
          region("thigh", "Oberschenkel", "Oberschenkel", 153, 258, "left"),
          region("thigh", "Oberschenkel", "Oberschenkel", 207, 258, "right"),
          region("knee", "Knie", "Knie", 153, 300, "left"),
          region("knee", "Knie", "Knie", 207, 300, "right"),
          region("lower-leg", "Unterschenkel", "Unterschenkel", 153, 342, "left"),
          region("lower-leg", "Unterschenkel", "Unterschenkel", 207, 342, "right"),
          region("ankle-foot", "Sprunggelenk / Fuß", "Fuß", 153, 380, "left"),
          region("ankle-foot", "Sprunggelenk / Fuß", "Fuß", 207, 380, "right"),
        ];
  } else if (diagram === "head") {
    candidates = [
      region("scalp", "Kopfhaut", "Kopfhaut", 180, 36),
      region("forehead", "Stirn", "Stirn", 180, 70),
      region("eye", "Augenregion", "Auge", 150, 88, "left"),
      region("eye", "Augenregion", "Auge", 210, 88, "right"),
      region("nose", "Nase", "Nase", 180, 112),
      region("cheek", "Wange", "Wange", 140, 124, "left"),
      region("cheek", "Wange", "Wange", 220, 124, "right"),
      region("mouth", "Mundregion", "Mund", 180, 145),
      region("jaw", "Kiefer", "Kiefer", 180, 166),
      region("ear", "Ohrregion", "Ohr", 119, 108, "left"),
      region("ear", "Ohrregion", "Ohr", 241, 108, "right"),
      region("neck", "Hals", "Hals", 180, 204),
    ];
  } else if (diagram === "thorax") {
    candidates = [
      region("anterior-upper", "ventrales Oberfeld", "v. Oberfeld", 143, 88, "left", "rect"),
      region("anterior-upper", "ventrales Oberfeld", "v. Oberfeld", 217, 88, "right", "rect"),
      region("anterior-lower", "ventrales Unterfeld", "v. Unterfeld", 143, 136, "left", "rect"),
      region("anterior-lower", "ventrales Unterfeld", "v. Unterfeld", 217, 136, "right", "rect"),
      region("lateral", "seitlicher Thorax", "lateral", 104, 119, "left", "rect"),
      region("lateral", "seitlicher Thorax", "lateral", 256, 119, "right", "rect"),
      region("posterior-upper", "dorsales Oberfeld", "d. Oberfeld", 143, 88, "left", "rect"),
      region("posterior-upper", "dorsales Oberfeld", "d. Oberfeld", 217, 88, "right", "rect"),
      region("posterior-lower", "dorsales Unterfeld", "d. Unterfeld", 143, 136, "left", "rect"),
      region("posterior-lower", "dorsales Unterfeld", "d. Unterfeld", 217, 136, "right", "rect"),
    ].filter((candidate) => {
      if (!candidate) return false;
      return view === "ventral"
        ? candidate.id.startsWith("anterior") || candidate.id === "lateral"
        : candidate.id.startsWith("posterior") || candidate.id === "lateral";
    });
  } else if (diagram === "spine") {
    candidates = [
      region("midline", "Dornfortsatzreihe", "Mittellinie", 180, 56, undefined, "rect"),
      region("paravertebral", "paravertebraler Bereich", "paravertebral", 147, 108, "left", "rect"),
      region("paravertebral", "paravertebraler Bereich", "paravertebral", 213, 108, "right", "rect"),
      region("sacroiliac", "Iliosakralregion", "ISG", 147, 188, "left", "rect"),
      region("sacroiliac", "Iliosakralregion", "ISG", 213, 188, "right", "rect"),
    ];
  } else if (diagram === "upper-limb") {
    candidates = [
      ...[
        ["anterior", "ventrale Schulter", "Schulter", 105, 54],
        ["lateral", "laterale Schulter", "Schulter", 105, 54],
        ["posterior", "dorsale Schulter", "Schulter", 105, 54],
        ["ac-joint", "Akromioklavikulargelenk", "AC-Gelenk", 105, 54],
        ["bicipital-groove", "Bizepssehnenrinne", "Rinne", 105, 54],
        ["medial-epicondyle", "medialer Epicondylus", "Ellenbogen", 78, 140],
        ["lateral-epicondyle", "lateraler Epicondylus", "Ellenbogen", 78, 140],
        ["olecranon", "Olecranon", "Olecranon", 78, 140],
        ["joint-line", "Gelenkspalt", "Gelenkspalt", 78, 140],
        ["radial-wrist", "radiales Handgelenk", "Handgelenk", 60, 216],
        ["ulnar-wrist", "ulnares Handgelenk", "Handgelenk", 60, 216],
        ["palm", "Palmarseite der Hand", "Hand", 60, 250],
        ["dorsum", "Handrücken", "Handrücken", 60, 250],
        ["fingers", "Finger", "Finger", 60, 275],
      ].flatMap(([id, label, short, x, y]) => [
        region(String(id), String(label), String(short), Number(x), Number(y), "left"),
        region(String(id), String(label), String(short), 360 - Number(x), Number(y), "right"),
      ]),
    ];
  } else if (diagram === "lower-limb") {
    candidates = [
      ...[
        ["groin", "Leistenregion", "Leiste", 153, 78],
        ["greater-trochanter", "Trochanterregion", "Trochanter", 153, 94],
        ["lateral-hip", "laterale Hüfte", "Hüfte", 153, 94],
        ["gluteal", "Glutealregion", "Gluteal", 153, 94],
        ["posterior", "dorsale Hüfte", "Hüfte", 153, 94],
        ["medial-joint-line", "medialer Gelenkspalt", "Gelenkspalt", 153, 202],
        ["lateral-joint-line", "lateraler Gelenkspalt", "Gelenkspalt", 153, 202],
        ["patella", "Patellaregion", "Patella", 153, 202],
        ["popliteal", "Kniekehle", "Kniekehle", 153, 202],
        ["anterior", "ventrales Knie", "Knie", 153, 202],
        ["medial-malleolus", "medialer Malleolus", "Malleolus", 153, 277],
        ["lateral-malleolus", "lateraler Malleolus", "Malleolus", 153, 277],
        ["ankle-joint", "oberes Sprunggelenk", "OSG", 153, 277],
        ["dorsum-foot", "Fußrücken", "Fußrücken", 153, 305],
        ["plantar-foot", "Fußsohle", "Fußsohle", 153, 305],
        ["toes", "Zehen", "Zehen", 153, 330],
      ].flatMap(([id, label, short, x, y]) => [
        region(String(id), String(label), String(short), Number(x), Number(y), "left"),
        region(String(id), String(label), String(short), 360 - Number(x), Number(y), "right"),
      ]),
    ];
  } else if (diagram === "pulses") {
    candidates = [
      ...[
        ["carotid", "A. carotis", 148, 68],
        ["brachial", "A. brachialis", 91, 128],
        ["radial", "A. radialis", 63, 206],
        ["femoral", "A. femoralis", 153, 202],
        ["popliteal", "A. poplitea", 153, 268],
        ["posterior-tibial", "A. tibialis posterior", 150, 322],
        ["dorsalis-pedis", "A. dorsalis pedis", 150, 352],
      ].flatMap(([id, label, x, y]) => [
        region(String(id), String(label), String(label), Number(x), Number(y), "left"),
        region(String(id), String(label), String(label), 360 - Number(x), Number(y), "right"),
      ]),
    ];
  } else {
    candidates = [
      ...[
        ["face", "Gesicht", "Gesicht", 180, 64],
        ["arm", "Arm", "Arm", 92, 136],
        ["hand", "Hand", "Hand", 65, 212],
        ["trunk", "Rumpf", "Rumpf", 180, 155],
        ["leg", "Bein", "Bein", 153, 260],
        ["foot", "Fuß", "Fuß", 153, 348],
      ].flatMap(([id, label, short, x, y]) => [
        region(String(id), String(label), String(short), Number(x), Number(y), "left"),
        region(String(id), String(label), String(short), 360 - Number(x), Number(y), "right"),
      ]),
    ];
  }
  return candidates.filter((candidate): candidate is DiagramRegion => candidate !== null);
}

function Silhouette({ diagram, view }: { diagram: MedicalAnatomyDiagram; view: "ventral" | "dorsal" }) {
  if (diagram === "head") {
    return <><ellipse cx="180" cy="115" rx="66" ry="94" /><path d="M151 203 L151 232 L209 232 L209 203" /></>;
  }
  if (diagram === "thorax") {
    return <><circle cx="180" cy="30" r="20" /><path d="M145 58 Q180 44 215 58 L245 72 L228 166 Q180 184 132 166 L115 72 Z" /><path d="M145 68 L215 68 M145 112 L215 112 M180 68 L180 160" /></>;
  }
  if (diagram === "upper-limb") {
    return <><path d="M180 20 C148 20 128 34 121 58 L103 105 L78 178 L65 232 L79 240 L101 201 L128 128 L145 84 L155 60 L180 67 L205 60 L215 84 L232 128 L259 201 L281 240 L295 232 L282 178 L257 105 L239 58 C232 34 212 20 180 20 Z" /><path d="M145 52 L215 52 M180 66 L180 242" /></>;
  }
  if (diagram === "lower-limb") {
    return <><path d="M111 24 Q180 10 249 24 L236 88 L222 157 L211 242 L207 333 L190 382 L173 382 L169 326 L166 251 L151 163 L125 91 Z" /><path d="M180 25 L180 85 M126 90 L234 90 M170 150 L190 150 M168 250 L192 250" /></>;
  }
  if (diagram === "spine" || diagram === "pulses" || diagram === "body" || diagram === "neuro") {
    return <><circle cx="180" cy="28" r="18" /><path d="M150 52 Q180 40 210 52 L232 68 L220 132 L208 192 L200 258 L191 270 L184 194 L176 194 L169 270 L159 258 L152 192 L140 132 L128 68 Z" /><path d="M132 68 L93 142 L67 211 M228 68 L267 142 L293 211" />{diagram === "spine" || (diagram === "body" && view === "dorsal") ? <path d="M180 54 L180 192" strokeDasharray="3 4" /> : null}</>;
  }
  return <><circle cx="180" cy="27" r="17" /><path d="M148 51 Q180 42 212 51 L226 68 L214 120 L206 180 L201 265 L191 271 L184 185 L176 185 L169 271 L159 265 L154 180 L146 120 L134 68 Z" /><path d="M136 65 L95 140 L65 219 M224 65 L265 140 L295 219" /></>;
}

export default function MedicalAnatomySelector({
  field,
  value,
  sideField,
  sideValue = "",
  onChange,
}: {
  field: MedicalScalarField;
  value: string;
  sideField?: MedicalScalarField;
  sideValue?: string;
  onChange: (regionId: string, sideId?: string) => void;
}) {
  const [view, setView] = useState<"ventral" | "dorsal">("ventral");
  const options = field.options ?? [];
  const availableIds = new Set(options.map(({ id }) => id));
  const regions = regionsFor(field.anatomyDiagram ?? "body", view, availableIds);

  function chooseRegion(region: DiagramRegion) {
    onChange(region.id, sideField ? (region.side ? patientSide(region.side) : "") : undefined);
  }

  return (
    <fieldset style={{ display: "grid", gap: "0.5rem", border: 0, padding: 0, margin: 0 }}>
      <legend className="text-small">Anatomische Auswahl: {field.label}</legend>
      <p className="text-muted text-small" style={{ margin: 0 }}>
        Schematische Darstellung, nicht maßstabsgetreu. Links und rechts beziehen sich auf die Patientenseite.
      </p>
      {field.anatomyDiagram === "body" || field.anatomyDiagram === "thorax" ? (
        <div role="group" aria-label="Ansicht wechseln" style={{ display: "flex", gap: "0.4rem" }}>
          {(["ventral", "dorsal"] as const).map((nextView) => (
            <button
              key={nextView}
              type="button"
              className="btn-secondary text-small"
              aria-pressed={view === nextView}
              onClick={() => setView(nextView)}
            >
              {nextView === "ventral" ? "Ventralansicht" : "Dorsalansicht"}
            </button>
          ))}
        </div>
      ) : null}
      <svg
        viewBox="0 0 360 420"
        role="radiogroup"
        aria-label={`${field.anatomyDiagram ?? "body"}-Anatomieschema für ${field.label}`}
        style={{ width: "100%", maxWidth: "25rem", height: "auto" }}
      >
        <title>Eigenständig erstelltes anatomisches Schema</title>
        <desc>{view === "ventral" ? "Vorderansicht" : "Rückansicht"} mit auswählbaren Lokalisationen.</desc>
        <g
          fill="#eff5f8"
          stroke="#476273"
          strokeWidth="2"
          strokeLinejoin="round"
          strokeLinecap="round"
        >
          <Silhouette diagram={field.anatomyDiagram ?? "body"} view={view} />
        </g>
        {regions.map((region, index) => {
          const regionSide = region.side ? patientSide(region.side) : undefined;
          const selected = value === region.id &&
            (!regionSide || sideValue === regionSide || sideValue === "bilateral");
          const rect = region.shape === "rect";
          return (
            <g
              key={`${region.id}-${region.side ?? "midline"}-${index}`}
              role="radio"
              aria-label={`${region.label}${regionSide ? `, ${SIDE_LABELS[regionSide]}` : ""}`}
              aria-checked={selected}
              tabIndex={0}
              onClick={() => chooseRegion(region)}
              onKeyDown={(event) => {
                if (event.key !== "Enter" && event.key !== " ") return;
                event.preventDefault();
                chooseRegion(region);
              }}
              style={{ cursor: "pointer" }}
            >
              {rect ? (
                <rect
                  x={region.x - 26}
                  y={region.y - 13}
                  width="52"
                  height="26"
                  rx="4"
                  fill={selected ? "#cfe5f2" : "#ffffff"}
                  stroke={selected ? "#145b7a" : "#647b8a"}
                  strokeWidth={selected ? "3" : "1.5"}
                />
              ) : (
                <circle
                  cx={region.x}
                  cy={region.y}
                  r="13"
                  fill={selected ? "#cfe5f2" : "#ffffff"}
                  stroke={selected ? "#145b7a" : "#647b8a"}
                  strokeWidth={selected ? "3" : "1.5"}
                />
              )}
              <text
                x={region.x}
                y={region.y + (rect ? 3 : 26)}
                textAnchor="middle"
                fontSize="8"
                fill="#173346"
                pointerEvents="none"
              >
                {region.shortLabel}
              </text>
            </g>
          );
        })}
      </svg>
      <p className="text-muted text-small" style={{ margin: 0 }}>
        Die konventionelle Auswahl darunter bleibt verfügbar und ist mit dem Schema synchronisiert.
      </p>
    </fieldset>
  );
}
