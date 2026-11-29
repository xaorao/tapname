"use client";

import { useEffect, useState } from "react";

/** A time shown in the reader's own time zone. Until the browser has run, it shows the time in UTC. */
export function LocalTime({ iso, long = false }: { iso: string; long?: boolean }) {
  const [text, setText] = useState(`${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`);
  useEffect(() => {
    setText(
      new Date(iso).toLocaleString(undefined, long ? { weekday: "long", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit" } : { weekday: "short", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }),
    );
  }, [iso, long]);
  return <time dateTime={iso}>{text}</time>;
}
