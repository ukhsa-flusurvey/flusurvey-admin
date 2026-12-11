"use client";

import { format } from "date-fns";
import { CalendarIcon, XIcon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

// A UK date (yyyy-mm-dd) and time (HH:mm) as strings. The calendar works with the browser's
// local dates only to pick a day, so the time zone doesn't matter here.

const toLocalDate = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};

export interface DateTimeValue {
  date: string;
  time: string;
}

export default function DateTimeField(props: {
  id: string;
  value: DateTimeValue;
  onChange: (value: DateTimeValue) => void;
  defaultTime: string;
  placeholder: string;
  disabled?: boolean;
  invalid?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const { date, time } = props.value;
  const selected = date ? toLocalDate(date) : undefined;
  // The year dropdown otherwise ends with this year: offer the years around today and the date set.
  const today = new Date();
  const startMonth = new Date(
    Math.min(today.getFullYear() - 2, selected?.getFullYear() ?? Infinity),
    0,
  );
  const endMonth = new Date(Math.max(today.getFullYear() + 5, selected?.getFullYear() ?? 0), 11);

  return (
    <div className="flex w-full items-center gap-2 sm:w-auto">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            id={props.id}
            type="button"
            variant="outline"
            disabled={props.disabled}
            aria-invalid={props.invalid}
            className={cn(
              "min-w-0 grow justify-start font-normal sm:w-44 sm:grow-0",
              !date && "text-muted-foreground",
              props.invalid && "border-destructive",
            )}
          >
            <CalendarIcon className="size-4 me-2 shrink-0" />
            <span className="truncate">
              {selected ? format(selected, "EEE d MMM yyyy") : props.placeholder}
            </span>
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-auto p-0" align="start">
          <Calendar
            mode="single"
            selected={selected}
            defaultMonth={selected}
            captionLayout="dropdown"
            startMonth={startMonth}
            endMonth={endMonth}
            onSelect={(d) => {
              if (d)
                props.onChange({
                  date: format(d, "yyyy-MM-dd"),
                  time: time || props.defaultTime,
                });
              setOpen(false);
            }}
          />
        </PopoverContent>
      </Popover>
      <Input
        type="time"
        aria-label={`${props.placeholder}: time`}
        className="w-[6.5rem] shrink-0 sm:w-28"
        value={time}
        disabled={props.disabled || !date}
        onChange={(e) => props.onChange({ date, time: e.target.value })}
      />
      {/* Always takes its place, so setting or clearing a date doesn't move the fields. */}
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className={cn("shrink-0", (!date || props.disabled) && "invisible")}
        aria-label="Clear"
        aria-hidden={!date || props.disabled}
        tabIndex={!date || props.disabled ? -1 : undefined}
        disabled={!date || props.disabled}
        onClick={() => props.onChange({ date: "", time: "" })}
      >
        <XIcon className="size-4" />
      </Button>
    </div>
  );
}
