import { AppLogo } from "@/components/shared/app-logo";
import { PageMeta } from "@/components/shared/page-meta";
import { Button, buttonVariants } from "@/components/ui/button";
import { useAuth } from "@/contexts";
import { apiFetch } from "@/lib/api";
import type { LoginResponse } from "@/lib/types";
import { useMutation } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router";

const FEATURES = [
  {
    title: "Club registration",
    description:
      "Register your club, hand in its documents and have each one reviewed.",
  },
  {
    title: "Funding and room bookings",
    description:
      "Request funding or a room for an event and follow it through approval.",
  },
  {
    title: "A full activity history",
    description:
      "Every submission, decision and note is recorded, so nothing gets lost.",
  },
];

// Created by `python -m app.cli seed-demo` (app/seed.py).
const DEMO_PASSWORD = "demo-password";
const DEMO_ADMIN_EMAIL = "demo-admin@example.com";
const DEMO_ACCOUNTS = [
  {
    role: "Club lead",
    email: "demo-lead@example.com",
    does: "Registers clubs, books rooms and asks for funding.",
  },
  {
    role: "Admin",
    email: DEMO_ADMIN_EMAIL,
    does: "Reviews clubs and requests, and sees the activity log.",
  },
  {
    role: "Finance approver",
    email: "demo-finance@example.com",
    does: "Gives funding requests their second approval.",
  },
];

/** Signs straight in as a demo account, so a visitor sees the app in one
 * click instead of copying a login into the form. */
function ExploreAsButton({
  email,
  label,
  size,
  variant,
}: {
  email: string;
  label: string;
  size?: "lg";
  variant?: "outline";
}) {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const login = useMutation({
    mutationFn: () =>
      apiFetch<LoginResponse>("/auth/login", {
        method: "POST",
        body: new URLSearchParams({ username: email, password: DEMO_PASSWORD }),
      }),
    onSuccess: (response) => {
      signIn(response.access_token);
      void navigate("/");
    },
  });

  return (
    <span className="inline-flex flex-col items-center gap-1">
      <Button
        size={size}
        variant={variant}
        disabled={login.isPending}
        onClick={() => login.mutate()}
      >
        {login.isPending ? "Opening the demo..." : label}
      </Button>
      {login.error && (
        <span className="text-sm text-red-500">{login.error.message}</span>
      )}
    </span>
  );
}

export default function LandingPage() {
  const { user } = useAuth();

  return (
    <div className="min-h-screen bg-white dark:bg-gray-900">
      <PageMeta
        title="Welcome"
        description="Register and run your UTM student club"
      />

      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-6 py-5">
        <AppLogo />
      </header>

      <main className="mx-auto w-full max-w-5xl px-6">
        <section className="py-16 text-center sm:py-24">
          <p className="mb-4 text-sm font-medium tracking-wide text-brand-500 uppercase">
            Club operations for student unions
          </p>
          <h1 className="mx-auto max-w-3xl text-4xl font-semibold text-gray-800 sm:text-5xl dark:text-white/90">
            Register and run your UTM student club in one place
          </h1>
          <p className="mx-auto mt-5 max-w-xl text-lg text-gray-500 dark:text-gray-400">
            From the first form to your first event, Charter keeps your
            paperwork, approvals and history together.
          </p>

          <div className="mt-8 flex flex-wrap justify-center gap-3">
            {user ? (
              <Link to="/" className={buttonVariants({ size: "lg" })}>
                Go to your dashboard
              </Link>
            ) : (
              <>
                <ExploreAsButton
                  email={DEMO_ADMIN_EMAIL}
                  label="Explore the live demo"
                  size="lg"
                />
                <Link
                  to="/signup"
                  className={buttonVariants({ size: "lg", variant: "outline" })}
                >
                  Create an account
                </Link>
                <Link
                  to="/signin"
                  className={buttonVariants({ size: "lg", variant: "outline" })}
                >
                  Sign in
                </Link>
              </>
            )}
          </div>
          {!user && (
            <p className="mt-3 text-sm text-gray-500 dark:text-gray-400">
              No sign-up needed. The free server can take up to a minute to wake
              on the first visit.
            </p>
          )}
        </section>

        <img
          src="/images/landing/review-queue.png"
          alt="Charter's admin review queue, with clubs waiting for review"
          width={1280}
          height={800}
          className="mx-auto mb-16 w-full rounded-2xl border border-gray-200 shadow-lg dark:border-gray-800"
        />

        <section
          aria-labelledby="try-the-demo"
          className="mx-auto mb-16 max-w-3xl rounded-2xl border border-gray-200 p-6 dark:border-gray-800 dark:bg-white/3"
        >
          <h2
            id="try-the-demo"
            className="text-lg font-medium text-gray-800 dark:text-white/90"
          >
            Try the demo
          </h2>
          <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">
            Explore as any of these in one click, or sign in with the email and
            the password{" "}
            <code className="font-mono text-gray-800 dark:text-white/90">
              {DEMO_PASSWORD}
            </code>
            .
          </p>
          <ul className="mt-4 divide-y divide-gray-200 dark:divide-gray-800">
            {DEMO_ACCOUNTS.map((account) => (
              <li
                key={account.email}
                className="flex flex-col gap-1 py-3 sm:flex-row sm:items-baseline sm:gap-4"
              >
                <span className="w-36 shrink-0 font-medium text-gray-800 dark:text-white/90">
                  {account.role}
                </span>
                <code className="font-mono text-sm whitespace-nowrap text-gray-800 dark:text-white/90">
                  {account.email}
                </code>
                <span className="text-sm text-gray-500 dark:text-gray-400">
                  {account.does}
                </span>
                {!user && (
                  <span className="sm:ms-auto">
                    <ExploreAsButton
                      email={account.email}
                      label={`Explore as ${account.role}`}
                      variant="outline"
                    />
                  </span>
                )}
              </li>
            ))}
          </ul>
          <Link
            to="/signin"
            className={buttonVariants({
              variant: "outline",
              className: "mt-4",
            })}
          >
            Sign in to the demo
          </Link>
        </section>

        <section className="grid gap-6 pb-24 sm:grid-cols-3">
          {FEATURES.map((feature) => (
            <div
              key={feature.title}
              className="rounded-2xl border border-gray-200 p-6 dark:border-gray-800 dark:bg-white/3"
            >
              <h2 className="text-lg font-medium text-gray-800 dark:text-white/90">
                {feature.title}
              </h2>
              <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">
                {feature.description}
              </p>
            </div>
          ))}
        </section>
      </main>
    </div>
  );
}
