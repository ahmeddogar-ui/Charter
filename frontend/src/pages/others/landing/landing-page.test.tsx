import { TOKEN_KEY } from "@/lib/api";
import { ADMIN, LEAD, buildClubPage } from "@/test/builders";
import { renderApp } from "@/test/render-app";
import { server } from "@/test/server";
import { screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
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

  it("signs a visitor in as a demo account in one click and opens the app", async () => {
    let loginBody: URLSearchParams | undefined;
    server.use(
      http.post("/api/auth/login", async ({ request }) => {
        loginBody = new URLSearchParams(await request.text());
        return HttpResponse.json({
          access_token: "demo-token",
          token_type: "bearer",
        });
      }),
      http.get("/api/auth/me", ({ request }) =>
        request.headers.get("Authorization") === "Bearer demo-token"
          ? HttpResponse.json(ADMIN)
          : new HttpResponse(null, { status: 401 }),
      ),
      http.get("/api/clubs", () => HttpResponse.json(buildClubPage([]))),
    );
    const { user } = renderApp("/");

    const demo = await screen.findByRole("region", { name: "Try the demo" });
    await user.click(
      within(demo).getByRole("button", { name: "Explore as Admin" }),
    );

    expect(
      await screen.findByRole("heading", { name: "All clubs" }),
    ).toBeInTheDocument();
    expect(loginBody?.get("username")).toBe("demo-admin@example.com");
    expect(loginBody?.get("password")).toBe("demo-password");
    expect(localStorage.getItem(TOKEN_KEY)).toBe("demo-token");
  });

  it("shows a real screen of the app to visitors who don't sign in", async () => {
    renderApp("/");

    expect(
      await screen.findByRole("img", { name: /review queue/i }),
    ).toBeInTheDocument();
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
