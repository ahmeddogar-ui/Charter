import { AppLogo } from "@/components/shared/app-logo";
import { PageMeta } from "@/components/shared/page-meta";
import { buttonVariants } from "@/components/ui/button";
import { useAuth } from "@/contexts";
import { Link } from "react-router";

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
const DEMO_ACCOUNTS = [
  {
    role: "Club lead",
    email: "demo-lead@example.com",
    does: "Registers clubs, books rooms and asks for funding.",
  },
  {
    role: "Admin",
    email: "demo-admin@example.com",
    does: "Reviews clubs and requests, and sees the activity log.",
  },
  {
    role: "Finance approver",
    email: "demo-finance@example.com",
    does: "Gives funding requests their second approval.",
  },
];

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
                <Link to="/signup" className={buttonVariants({ size: "lg" })}>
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
        </section>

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
            Sign in as any of these. The password for each is{" "}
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
                <code className="font-mono text-sm text-gray-800 dark:text-white/90">
                  {account.email}
                </code>
                <span className="text-sm text-gray-500 dark:text-gray-400">
                  {account.does}
                </span>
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
