import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { POST } from "@/app/api/work-process-archive/[kind]/[id]/route";

jest.mock("@/lib/authz", () => ({
  requireAdmin: jest.fn(),
  requirePracticeCatalogAccess: jest.fn(),
  getCurrentPracticeRole: jest.fn(),
}));
jest.mock("@/lib/prisma", () => ({ prisma: {
  $transaction: jest.fn(), $executeRaw: jest.fn(), $queryRaw: jest.fn(),
  libraryCaseProfile: { findUnique: jest.fn(), create: jest.fn(), update: jest.fn(), delete: jest.fn() },
  deletedLibraryCaseProfile: { findUnique: jest.fn(), create: jest.fn() },
  workflowSession: { findFirst: jest.fn(), update: jest.fn(), delete: jest.fn() },
  practiceCatalogEntry: { findFirst: jest.fn(), findMany: jest.fn(), update: jest.fn(), delete: jest.fn() },
} }));

const db = jest.mocked(prisma, { shallow: false });
const auth = jest.requireMock("@/lib/authz");
const draft = { processKind: "practice-workflow", snapshotVersion: 2, caseProfileId: "profile", caseProfileTitle: "Organisation", checkpoints: [] };
const archivedAt = new Date("2026-12-30T00:00:00Z");

function request(kind: string, action: string, confirm = false, id = "id") {
  return POST(new NextRequest("http://localhost/api/work-process-archive", {
    method: "POST", body: JSON.stringify({ action, confirm }),
  }), { params: Promise.resolve({ kind, id }) });
}

beforeEach(() => {
  jest.resetAllMocks();
  auth.requirePracticeCatalogAccess.mockResolvedValue({ account: { is_approved: true, current_practice: { id: "practice" } } });
  auth.getCurrentPracticeRole.mockReturnValue("OWNER");
  auth.requireAdmin.mockResolvedValue({ account: { is_admin: true, is_approved: true, current_practice: { id: "practice" } } });
  // Prisma also supports batch transactions; these tests exercise the interactive form.
  (db.$transaction as jest.Mock).mockImplementation((callback) => callback(db));
  db.$queryRaw.mockResolvedValue([]);
  db.practiceCatalogEntry.findMany.mockResolvedValue([]);
});

it("benötigt Praxisinhaberschaft und eine ausdrückliche Löschbestätigung", async () => {
  auth.getCurrentPracticeRole.mockReturnValueOnce("ADMIN");
  expect((await request("draft", "archive")).status).toBe(403);
  expect((await request("draft", "delete")).status).toBe(400);
  expect(db.$transaction).not.toHaveBeenCalled();
});

it("sperrt die zentrale Archivaktion für nicht freigeschaltete Admin-Konten", async () => {
  auth.requireAdmin.mockResolvedValueOnce({ account: { is_admin: true, is_approved: false } });
  expect((await request("template", "archive")).status).toBe(403);
  expect(db.$transaction).not.toHaveBeenCalled();
});

it("beschränkt Entwürfe auf die eigene Praxis und auf den Arbeitsprozess-Typ", async () => {
  db.workflowSession.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce({ process_snapshot: { processKind: "unrelated" } } as never);
  expect((await request("draft", "archive", false, "fremd")).status).toBe(404);
  expect(db.workflowSession.findFirst).toHaveBeenCalledWith({ where: { id: "fremd", owner_practice_id: "practice" } });
  expect((await request("draft", "archive")).status).toBe(404);
  expect(db.workflowSession.update).not.toHaveBeenCalled();
});

it("archiviert, stellt wieder her und löscht einen unbenutzten Entwurf erst nach Archivierung", async () => {
  db.workflowSession.findFirst.mockResolvedValue({ archived_at: null, process_snapshot: draft } as never);
  expect((await request("draft", "delete", true)).status).toBe(409);
  expect((await request("draft", "archive")).status).toBe(200);
  expect(db.workflowSession.update).toHaveBeenCalledWith({ where: { id: "id" }, data: { archived_at: expect.any(Date) } });
  db.workflowSession.findFirst.mockResolvedValue({ archived_at: archivedAt, process_snapshot: draft } as never);
  expect((await request("draft", "restore")).status).toBe(200);
  expect(db.workflowSession.update).toHaveBeenLastCalledWith({ where: { id: "id" }, data: { archived_at: null } });
  expect((await request("draft", "delete", true)).status).toBe(200);
  expect(db.workflowSession.delete).toHaveBeenCalledTimes(1);
  expect(db.$executeRaw.mock.calls.slice(-2).map(([statement]) => Array.from(statement as TemplateStringsArray).join(""))).toEqual([
    "SELECT work_process_lock()", "SELECT work_process_lock(true)",
  ]);
  const [locked, advanced] = db.$executeRaw.mock.invocationCallOrder.slice(-2);
  expect(locked).toBeLessThan(db.$queryRaw.mock.invocationCallOrder[0]);
  expect(db.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(advanced);
  expect(advanced).toBeLessThan(db.workflowSession.delete.mock.invocationCallOrder[0]);
});

it("schützt Ketten, Aufgabenpakete, historische Pläne und die Versionsreihe", async () => {
  db.practiceCatalogEntry.findFirst.mockResolvedValue({ archived_at: archivedAt, catalog_case_id: "reihe", snapshot: { ...draft, completedAt: archivedAt.toISOString() } } as never);
  db.practiceCatalogEntry.findMany.mockResolvedValue([{ id: "old", title: "Aufnahme", version: 1 }] as never);
  db.$queryRaw.mockResolvedValue([
    { location: "Prozesskette", title: "Empfang", practice_id: "practice" },
    { location: "Aufgabenpaket", title: "Frühdienst", practice_id: "practice" },
    { location: "Gespeicherter Plan", title: "Vorwochenplan", practice_id: "practice" },
  ]);
  const result = await request("published", "delete", true);
  expect(result.status).toBe(409);
  expect((await result.json()).uses).toEqual([
    "Prozesskette: Empfang", "Aufgabenpaket: Frühdienst", "Gespeicherter Plan: Vorwochenplan", "Versionsreihe: Aufnahme (Fassung 1)",
  ]);
  expect(db.practiceCatalogEntry.delete).not.toHaveBeenCalled();
  expect(db.$executeRaw).toHaveBeenCalledTimes(1);
});

it("zeigt der zentralen Redaktion keine Praxistitel und hinterlegt beim Löschen eine Sperrkennung", async () => {
  db.libraryCaseProfile.findUnique.mockResolvedValue({ archived_at: archivedAt } as never);
  db.$queryRaw.mockResolvedValueOnce([{ location: "Entwurf", title: "Vertraulich", practice_id: "practice" }]);
  const blocked = await request("template", "delete", true);
  expect(blocked.status).toBe(409);
  expect((await blocked.json()).uses).toEqual(["Entwurf"]);
  expect(db.libraryCaseProfile.delete).not.toHaveBeenCalled();
  expect((await request("template", "delete", true)).status).toBe(200);
  expect(db.deletedLibraryCaseProfile.create).toHaveBeenCalledWith({ data: { id: "id" } });
  expect(db.libraryCaseProfile.delete).toHaveBeenCalledWith({ where: { id: "id" } });
});

it("legt beim Archivieren einer statischen Vorlage einen archivierten Datenbankstand an", async () => {
  db.libraryCaseProfile.findUnique.mockResolvedValue(null);
  db.deletedLibraryCaseProfile.findUnique.mockResolvedValue(null);
  expect((await request("template", "archive", false, "rezeptanfrage-ohne-arzt")).status).toBe(200);
  expect(db.libraryCaseProfile.create).toHaveBeenCalledWith({ data: expect.objectContaining({ id: "rezeptanfrage-ohne-arzt", archived_at: expect.any(Date) }) });
});