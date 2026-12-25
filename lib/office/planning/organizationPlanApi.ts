import { prisma } from "@/lib/prisma";
import { validDateKey, type OrganizationPlanBaselineAction } from "./organizationPlanSnapshot";

export function parseBaselineAction(value: unknown): OrganizationPlanBaselineAction | null {
  return value === undefined || value === "preserve" || value === "capture" || value === "clear"
    ? value === undefined ? "preserve" : value
    : null;
}

export function parseTitle(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 && value.trim().length <= 100 ? value.trim() : null;
}

export function parseNote(value: unknown): string | null | undefined {
  if (value === undefined || value === null || value === "") return null;
  return typeof value === "string" && value.trim().length <= 2000 ? value.trim() : undefined;
}

export function parseRange(start: unknown, end: unknown): { start: Date; end: Date } | null {
  if (!validDateKey(start) || !validDateKey(end) || end < start) return null;
  const duration = (Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000;
  return duration <= 6 ? { start: new Date(`${start}T00:00:00.000Z`), end: new Date(`${end}T00:00:00.000Z`) } : null;
}

export async function readTemplate(practiceId: string, id: string | null): Promise<{ id: string; title: string } | null> {
  if (!id) return null;
  return prisma.practiceOrganizationTemplate.findFirst({ where: { practice_id: practiceId, id, archived_at: null }, select: { id: true, title: true } });
}
