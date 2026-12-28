import { formatClockTime, type TaskTiming } from "@/lib/practiceOrganization/validation";

export default function OrganizationTaskTimingFields({ timing, onChange, disabled }: {
  timing?: TaskTiming; onChange: (timing?: TaskTiming) => void; disabled?: boolean;
}) {
  const clock = (value: string) => {
    const [hours, minutes] = value.split(":").map(Number);
    return hours * 60 + minutes;
  };
  return <>
    <label>Zeitbindung <select value={timing?.mode ?? ""} disabled={disabled} onChange={(event) => {
      switch (event.target.value) {
        case "point": onChange({ mode: "point", minute: 480, minimum: 1 }); break;
        case "period": onChange({ mode: "period", start: 480, end: 540, minimum: 1 }); break;
        case "flexible": onChange({ mode: "flexible", start: null, end: null }); break;
        default: onChange();
      }
    }}>
      <option value="">Keine eigene Vorgabe</option>
      <option value="point">Zeitpunkt</option>
      <option value="period">Zeitraum</option>
      <option value="flexible">Flexibel</option>
    </select></label>
    {timing?.mode === "point" && <label>Uhrzeit <input type="time" required disabled={disabled} value={formatClockTime(timing.minute)} onChange={(event) => { if (event.target.value) onChange({ ...timing, minute: clock(event.target.value) }); }} /></label>}
    {timing?.mode === "flexible" && <label><input type="checkbox" disabled={disabled} checked={timing.start !== null} onChange={(event) => onChange({ mode: "flexible", start: event.target.checked ? 480 : null, end: event.target.checked ? 540 : null })} /> Erledigungsrahmen festlegen</label>}
    {timing && timing.mode !== "point" && timing.start !== null && <>
      <label>Von <input type="time" required disabled={disabled} value={formatClockTime(timing.start)} onChange={(event) => { if (event.target.value) onChange({ ...timing, start: clock(event.target.value) }); }} /></label>
      <label>Bis <input type="time" required disabled={disabled} value={formatClockTime(timing.end)} onChange={(event) => { if (event.target.value) onChange({ ...timing, end: clock(event.target.value) }); }} /></label>
    </>}
    {timing && timing.mode !== "flexible" && <label>Mindestens gleichzeitig <input type="number" min={1} max={100} required disabled={disabled} value={timing.minimum || ""} onChange={(event) => onChange({ ...timing, minimum: Number(event.target.value) })} /></label>}
  </>;
}