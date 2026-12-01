import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { validateMedicalCatalog } from "@/lib/medicalDocumentation/validateCatalog";

const catalogDirectory = join(process.cwd(), "lib/medicalDocumentation/catalogs");

describe("medical documentation catalog contract", () => {
  it("validates every JSON catalog file in the central catalog directory", () => {
    const files = readdirSync(catalogDirectory).filter((file) => file.endsWith(".json"));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      const catalog: unknown = JSON.parse(readFileSync(join(catalogDirectory, file), "utf8"));
      const result = validateMedicalCatalog(catalog);
      if (!result.ok) throw new Error(`${file}: ${JSON.stringify(result.issues)}`);
      expect(result).toEqual({ ok: true, value: catalog });
    }
  });

  it("rejects duplicate IDs, dangling references and dependency cycles", () => {
    const source: unknown = JSON.parse(
      readFileSync(join(catalogDirectory, "synthetic-pilot-v1.json"), "utf8"),
    );
    const catalog = structuredClone(source) as {
      modules: Array<{
        fields: Array<Record<string, unknown>>;
      }>;
    };
    const fields = catalog.modules[0].fields;
    fields[1].visibleWhen = { fieldId: "unknown-field", operator: "equals", value: "x" };
    fields[1].id = fields[0].id;

    const result = validateMedicalCatalog(catalog);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.issues.some(({ message }) => message.includes("Doppelte Feld-ID"))).toBe(true);
    expect(result.issues.some(({ message }) => message.includes("Unbekannte Feldreferenz"))).toBe(true);

    const cyclic = structuredClone(source) as {
      modules: Array<{
        fields: Array<Record<string, unknown>>;
      }>;
    };
    cyclic.modules[0].fields[0].visibleWhen = {
      fieldId: "synthetic-pain-side",
      operator: "equals",
      value: "left",
    };
    const cycleResult = validateMedicalCatalog(cyclic);
    expect(cycleResult.ok).toBe(false);
    if (cycleResult.ok) return;
    expect(cycleResult.issues.some(({ message }) => message.includes("Zyklische Abhängigkeit"))).toBe(true);
  });

  it("rejects invalid option values, output placeholders and executable properties", () => {
    const source: unknown = JSON.parse(
      readFileSync(join(catalogDirectory, "synthetic-pilot-v1.json"), "utf8"),
    );
    const invalid = structuredClone(source) as {
      modules: Array<{
        fields: Array<Record<string, unknown>>;
      }>;
    };
    invalid.modules[0].fields[0].visibleWhen = {
      fieldId: "synthetic-pain-location",
      operator: "equals",
      value: "not-an-option",
    };
    invalid.modules[0].fields[0].onChange = "execute()";
    const result = validateMedicalCatalog(invalid);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.issues.some(({ path }) => path.endsWith(".onChange"))).toBe(true);
    expect(result.issues.some(({ message }) => message.includes("Unbekannter Auswahlwert"))).toBe(true);
  });

  it("detects cycles inside a repeatable row scope", () => {
    const source: unknown = JSON.parse(
      readFileSync(join(catalogDirectory, "synthetic-pilot-v1.json"), "utf8"),
    );
    const cyclic = structuredClone(source) as {
      modules: Array<{
        fields: Array<{
          id: string;
          fields?: Array<Record<string, unknown>>;
        }>;
      }>;
    };
    const group = cyclic.modules[0].fields.find(
      ({ id }) => id === "synthetic-pain-sites",
    )!;
    const location = group.fields!.find(({ id }) => id === "synthetic-site-location")!;
    location.visibleWhen = {
      fieldId: "synthetic-site-status",
      operator: "equals",
      value: "normal",
    };

    const result = validateMedicalCatalog(cyclic);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.issues.some(({ message }) => message.includes("Zyklische Abhängigkeit"))).toBe(true);
  });

  it("requires anatomical side fields to reference a select in the same repeatable group", () => {
    const source: unknown = JSON.parse(
      readFileSync(join(catalogDirectory, "central-medical-documentation-v0.2.0.json"), "utf8"),
    );
    const catalog = structuredClone(source) as {
      modules: Array<{
        id: string;
        fields: Array<{
          id: string;
          fields?: Array<Record<string, unknown>>;
        }>;
      }>;
    };
    const painSites = catalog.modules
      .find(({ id }) => id === "general-pain-history")!.fields
      .find(({ id }) => id === "pain-sites")!;
    painSites.fields!.find(({ id }) => id === "pain-location")!.anatomySideFieldId = "missing-side";

    const result = validateMedicalCatalog(catalog);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.issues.some(({ message }) =>
      message.includes("Seitenfeld muss ein Auswahlfeld derselben wiederholbaren Gruppe sein"),
    )).toBe(true);

    const topLevelCatalog = structuredClone(source) as {
      modules: Array<{
        fields: Array<Record<string, unknown>>;
      }>;
    };
    const topLevelSelect = topLevelCatalog.modules
      .flatMap(({ fields }) => fields)
      .find(({ type }) => type === "select")!;
    topLevelSelect.anatomyDiagram = "body";
    topLevelSelect.anatomySideFieldId = "unscoped-side";
    const topLevelResult = validateMedicalCatalog(topLevelCatalog);
    expect(topLevelResult.ok).toBe(false);
    if (topLevelResult.ok) return;
    expect(topLevelResult.issues.some(({ message }) =>
      message.includes("nur innerhalb einer wiederholbaren Gruppe zulässig"),
    )).toBe(true);
  });
});
