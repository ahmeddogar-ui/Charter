import { cn } from "@/utils";

const APP_NAME = "Charter";
// The Charter mark (docs/brand/charter-mark.svg): two nested arches in one
// colour, taken from the text colour so it can be brand blue or white.
const MARK_PATH =
  "M0 26V16A16 16 0 0 1 32 16V26H28V16A12 12 0 0 0 4 16V26Z M7 26V16A9 9 0 0 1 25 16V26H21V16A5 5 0 0 0 11 16V26Z";

interface AppLogoProps {
  showName?: boolean;
  className?: string;
  markClassName?: string;
  nameClassName?: string;
}

export function AppLogo({
  showName = true,
  className,
  markClassName,
  nameClassName,
}: AppLogoProps) {
  return (
    <span className={cn("flex items-center gap-2.5", className)}>
      <svg
        viewBox="0 0 32 26"
        aria-hidden="true"
        className={cn("h-7 w-auto shrink-0 text-brand-500", markClassName)}
      >
        <path fill="currentColor" d={MARK_PATH} />
      </svg>
      {showName && (
        <span
          className={cn(
            "text-2xl font-bold tracking-tight text-gray-900 dark:text-white",
            nameClassName,
          )}
        >
          {APP_NAME}
        </span>
      )}
    </span>
  );
}
