import { LEAD } from "@/test/builders";
import { renderApp } from "@/test/render-app";
import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

describe("landing page", () => {
  it("is where a signed-out visitor to the root lands, with sign-in and sign-up links", async () => {
    renderApp("/");

    expect(
      await screen.findByRole("heading", { level: 1 }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/signin",
    );
    expect(
      screen.getByRole("link", { name: "Create an account" }),
    ).toHaveAttribute("href", "/signup");
  });

  it("lists the demo accounts with their roles and a way to sign in", async () => {
    renderApp("/");

    const demo = await screen.findByRole("region", { name: "Try the demo" });
    for (const email of [
      "demo-lead@example.com",
      "demo-admin@example.com",
      "demo-finance@example.com",
    ]) {
      expect(within(demo).getByText(email)).toBeInTheDocument();
    }
    expect(within(demo).getByText("Club lead")).toBeInTheDocument();
    expect(within(demo).getByText("Admin")).toBeInTheDocument();
    expect(within(demo).getByText("Finance approver")).toBeInTheDocument();
    expect(within(demo).getByText("demo-password")).toBeInTheDocument();
    expect(
      within(demo).getByRole("link", { name: "Sign in to the demo" }),
    ).toHaveAttribute("href", "/signin");
  });

  it("still sends a signed-out visitor to any other protected page to sign in", async () => {
    renderApp("/clubs/3");

    expect(
      await screen.findByRole("heading", { name: "Sign In" }),
    ).toBeInTheDocument();
  });

  it("offers a signed-in visitor their dashboard instead of the sign-in links", async () => {
    renderApp("/welcome", { signedInAs: LEAD });

    expect(
      await screen.findByRole("link", { name: "Go to your dashboard" }),
    ).toHaveAttribute("href", "/");
    expect(
      screen.queryByRole("link", { name: "Create an account" }),
    ).not.toBeInTheDocument();
  });
});
