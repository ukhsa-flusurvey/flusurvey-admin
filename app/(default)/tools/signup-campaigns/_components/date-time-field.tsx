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
      {/* The clear button sits inside the date field's right end, over the trigger (a button
          can't hold another), and shows only with a date. */}
      <div className="relative min-w-0 grow sm:w-48 sm:grow-0">
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <Button
              id={props.id}
              type="button"
              variant="outline"
              disabled={props.disabled}
              aria-invalid={props.invalid}
              className={cn(
                "w-full justify-start pe-9 font-normal",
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
        {date && !props.disabled && (
          <button
            type="button"
            aria-label={`Clear ${props.placeholder.replace(/^No /, "")}`}
            className="absolute end-1.5 top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded text-muted-foreground hover:bg-slate-100 hover:text-foreground"
            onClick={() => props.onChange({ date: "", time: "" })}
          >
            <XIcon className="size-4" />
          </button>
        )}
      </div>
      <Input
        type="time"
        aria-label={`${props.placeholder}: time`}
        className="w-[6.5rem] shrink-0 sm:w-28"
        value={time}
        disabled={props.disabled || !date}
        onChange={(e) => props.onChange({ date, time: e.target.value })}
      />
    </div>
  );
}
