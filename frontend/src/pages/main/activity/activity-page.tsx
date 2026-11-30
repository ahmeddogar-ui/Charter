import { PageBreadcrumb } from "@/components/shared/page-breadcrumb";
import { PageMeta } from "@/components/shared/page-meta";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router";
import { ActivityFilterBar } from "./activity-filters";
import {
  activityPageQuery,
  type ActivityFilters,
  filtersToSearchParams,
  hasActiveFilters,
  NO_FILTERS,
  readCursor,
  readFilters,
} from "./activity-query";
import { ActivityTable } from "./activity-table";

/** Everything that happened across all clubs, for admins. The filters and
 * the page's cursor live in the URL, so they survive a reload, and the back
 * button returns to newer pages. */
export default function ActivityPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = readFilters(searchParams);
  const before = readCursor(searchParams);

  const activity = useQuery(activityPageQuery(filters, before));
  const entries = activity.data?.items;
  const nextCursor = activity.data?.next_cursor ?? null;

  // A new filter, or Newest, starts again from the newest events.
  const showFilters = (next: ActivityFilters) =>
    setSearchParams(filtersToSearchParams(next));

  const showOlder = (cursor: number) => {
    const params = filtersToSearchParams(filters);
    params.set("before", String(cursor));
    setSearchParams(params);
  };

  // The log's rows name the actor and club; until one loads, show the id.
  const actorName = entries?.find(
    (entry) => String(entry.actor_id) === filters.actorId,
  )?.actor_name;
  const clubName = entries?.find(
    (entry) => String(entry.club_id) === filters.clubId,
  )?.club_name;

  const chips = [];
  if (filters.actorId) {
    chips.push({
      label: `By: ${actorName ?? `#${filters.actorId}`}`,
      onRemove: () => showFilters({ ...filters, actorId: null }),
    });
  }
  if (filters.clubId) {
    chips.push({
      label: `Club: ${clubName ?? `#${filters.clubId}`}`,
      onRemove: () => showFilters({ ...filters, clubId: null }),
    });
  }

  return (
    <div>
      <PageMeta
        title="Activity"
        description="Everything that happened across all clubs"
      />
      <PageBreadcrumb pageTitle="Activity" />

      <Card className="w-full gap-0 overflow-hidden rounded-2xl border border-gray-200 bg-white p-0 sm:p-0 dark:border-gray-800 dark:bg-white/3">
        <ActivityFilterBar
          filters={filters}
          onChange={showFilters}
          chips={chips}
          onClear={
            hasActiveFilters(filters) ? () => showFilters(NO_FILTERS) : null
          }
        />
        <ActivityTable
          entries={entries}
          isLoading={activity.isLoading || activity.isPlaceholderData}
          error={activity.error}
          onFilterActor={(actorId) =>
            showFilters({ ...filters, actorId: String(actorId) })
          }
          onFilterClub={(clubId) =>
            showFilters({ ...filters, clubId: String(clubId) })
          }
          onClearFilters={() => showFilters(NO_FILTERS)}
        />
        {(before || nextCursor) && (
          <div className="flex justify-end gap-2 border-t border-gray-100 px-6 py-4 dark:border-gray-800">
            <Button
              variant="outline"
              size="sm"
              disabled={!before}
              onClick={() => showFilters(filters)}
            >
              Newest
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={!nextCursor}
              onClick={() => nextCursor && showOlder(nextCursor)}
            >
              Older
            </Button>
          </div>
        )}
      </Card>
    </div>
  );
}
