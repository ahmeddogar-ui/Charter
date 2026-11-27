import { Alert, AlertDescription } from "@/components/ui/alert";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { OctagonAlertIcon } from "@/icons";
import { apiFetch } from "@/lib/api";
import type { BookedSlot, Room } from "@/lib/request-types";
import { useQuery } from "@tanstack/react-query";
import { useFormState, useWatch, type UseFormReturn } from "react-hook-form";
import type { RequestFormValues } from "./request-schema";

const ROOM_SELECT_ID = "request-room";
const TIME_FORMAT = new Intl.DateTimeFormat(undefined, {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const SELECT_CLASS =
  "h-11 w-full rounded-[10px] border border-gray-300 bg-white px-4 text-sm text-gray-800 shadow-theme-xs outline-hidden focus:border-brand-300 focus:ring-3 focus:ring-brand-500/20 aria-invalid:border-red-500 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90";

export function BookingFields({
  form,
}: {
  form: UseFormReturn<RequestFormValues>;
}) {
  const { control, register } = form;
  const { errors } = useFormState({ control });
  const rooms = useQuery({
    queryKey: ["rooms"],
    queryFn: () => apiFetch<Room[]>("/rooms"),
  });

  return (
    <div className="space-y-5">
      {rooms.error && (
        <Alert variant="destructive" className="p-4">
          <OctagonAlertIcon className="size-5" />
          <AlertDescription>
            Could not load rooms: {rooms.error.message}
          </AlertDescription>
        </Alert>
      )}

      <Field data-invalid={Boolean(errors.room_id)}>
        <FieldLabel htmlFor={ROOM_SELECT_ID} className="mb-1.5 block">
          Room <span className="text-red-500">*</span>
        </FieldLabel>
        <select
          {...register("room_id")}
          id={ROOM_SELECT_ID}
          className={SELECT_CLASS}
          aria-invalid={errors.room_id ? "true" : undefined}
        >
          <option value="">Choose a room</option>
          {rooms.data?.map((room) => (
            <option key={room.id} value={room.id}>
              {room.name} — {room.building} ({room.capacity})
            </option>
          ))}
        </select>
        <FieldError errors={[errors.room_id]} />
      </Field>

      <Field data-invalid={Boolean(errors.date)}>
        <FieldLabel className="mb-1.5 block">
          Date <span className="text-red-500">*</span>
        </FieldLabel>
        <Input
          {...register("date")}
          type="date"
          aria-invalid={errors.date ? "true" : undefined}
        />
        <FieldError errors={[errors.date]} />
      </Field>

      <RoomDaySchedule form={form} />

      <div className="grid gap-5 sm:grid-cols-2">
        <Field data-invalid={Boolean(errors.start_time)}>
          <FieldLabel className="mb-1.5 block">
            Start time <span className="text-red-500">*</span>
          </FieldLabel>
          <Input
            {...register("start_time")}
            type="time"
            aria-invalid={errors.start_time ? "true" : undefined}
          />
          <FieldError errors={[errors.start_time]} />
        </Field>

        <Field data-invalid={Boolean(errors.end_time)}>
          <FieldLabel className="mb-1.5 block">
            End time <span className="text-red-500">*</span>
          </FieldLabel>
          <Input
            {...register("end_time")}
            type="time"
            aria-invalid={errors.end_time ? "true" : undefined}
          />
          <FieldError errors={[errors.end_time]} />
        </Field>
      </div>
    </div>
  );
}

/** The chosen room's taken times on the chosen (local) day, so a lead sees
 * what is free before submitting. The server still refuses a clash. */
function RoomDaySchedule({ form }: { form: UseFormReturn<RequestFormValues> }) {
  const [roomId, date] = useWatch({
    control: form.control,
    name: ["room_id", "date"],
  });
  const schedule = useQuery({
    queryKey: ["rooms", roomId, "bookings"],
    queryFn: () => apiFetch<BookedSlot[]>(`/rooms/${roomId}/bookings`),
    enabled: Boolean(roomId),
  });
  if (!roomId || !date || !schedule.data) return null;

  const dayStart = new Date(`${date}T00:00`);
  const dayEnd = new Date(dayStart);
  dayEnd.setDate(dayEnd.getDate() + 1);
  const taken = schedule.data
    .map((slot) => ({
      start: new Date(slot.starts_at),
      end: new Date(slot.ends_at),
    }))
    .filter(({ start, end }) => start < dayEnd && end > dayStart);

  return (
    <p className="text-sm text-gray-500 dark:text-gray-400" aria-live="polite">
      {taken.length === 0
        ? "Nothing booked in this room that day yet."
        : `Already booked that day: ${taken
            .map(
              ({ start, end }) =>
                `${TIME_FORMAT.format(start)}–${TIME_FORMAT.format(end)}`,
            )
            .join(", ")}`}
    </p>
  );
}
