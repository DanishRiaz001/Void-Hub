import { render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { BlockedEmails } from "@/app/(desk)/leads/_components/blocked-emails";
import { getBlockedEmails } from "@/lib/leads/records";

vi.mock("@/lib/leads/records", () => ({ getBlockedEmails: vi.fn() }));

test("lists the blocked addresses with the reason, and says when there are more", async () => {
  vi.mocked(getBlockedEmails).mockResolvedValue({
    blocked: [{ email: "stop@kerb.example", reason: "asked to stop", created_at: "2020-05-03T10:00:00Z" }],
    total: 7,
  });
  render(await BlockedEmails());
  expect(screen.getByRole("listitem").textContent).toBe("stop@kerb.exampleasked to stop, 3 May 2020");
  expect(screen.getByText("Showing the newest 1 of 7.")).toBeTruthy();
});
