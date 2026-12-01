import React from "react";
import MedicalDocumentationAssistant from "@/components/medicalDocumentation/MedicalDocumentationAssistant";
import { requireInternalDocumentationAccessFromCookies } from "@/lib/authz";
import MedicalDocumentationAssistantPage from "@/app/cases/internal-documentation/medical-assistant/page";
import MedicalDocumentationAssistantPreviewPage from "@/app/cases/internal-documentation/medical-assistant-preview/page";

jest.mock("@/lib/authz", () => ({
  requireInternalDocumentationAccessFromCookies: jest.fn(),
}));

jest.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`REDIRECT:${path}`);
  },
}));

const requireAccess = jest.mocked(requireInternalDocumentationAccessFromCookies);

describe("medical documentation assistant access", () => {
  beforeEach(() => requireAccess.mockReset());

  it("uses the existing internal-documentation protection before rendering", async () => {
    requireAccess.mockResolvedValue({
      current_practice: { id: "practice-1" },
    } as Awaited<ReturnType<typeof requireInternalDocumentationAccessFromCookies>>);
    const page = await MedicalDocumentationAssistantPage();
    expect(requireAccess).toHaveBeenCalledTimes(1);
    expect(page.type).toBe(MedicalDocumentationAssistant);
    expect(page.props.catalog.id).toBe("synthetic-medical-documentation-pilot");
    expect(page.props.catalog.isSynthetic).toBe(true);
  });

  it("redirects when existing practice access is missing", async () => {
    requireAccess.mockResolvedValue(null);
    await expect(MedicalDocumentationAssistantPage()).rejects.toThrow("REDIRECT:/");
  });

  it("exposes the central draft in production only after the existing access check", async () => {
    const env = jest.replaceProperty(process, "env", { ...process.env, NODE_ENV: "production" });
    requireAccess.mockResolvedValue({
      current_practice: { id: "practice-1" },
    } as Awaited<ReturnType<typeof requireInternalDocumentationAccessFromCookies>>);
    try {
      const page = await MedicalDocumentationAssistantPreviewPage();
      expect(requireAccess).toHaveBeenCalledTimes(1);
      expect(page.type).toBe(MedicalDocumentationAssistant);
      expect(page.props.catalog.id).toBe("central-medical-documentation");
      expect(page.props.catalog.isSynthetic).toBe(false);
      expect(page.props.developmentPreview).toBe(true);
    } finally {
      env.restore();
    }
  });

  it("redirects from the draft preview in production when existing practice access is missing", async () => {
    const env = jest.replaceProperty(process, "env", { ...process.env, NODE_ENV: "production" });
    try {
      requireAccess.mockResolvedValue(null);
      await expect(MedicalDocumentationAssistantPreviewPage()).rejects.toThrow("REDIRECT:/");
      expect(requireAccess).toHaveBeenCalledTimes(1);
    } finally {
      env.restore();
    }
  });
});
