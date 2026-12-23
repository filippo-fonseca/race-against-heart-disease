"use client";

import { useEffect, useRef } from "react";

/** On a phone the 22 weeks don't fit, so start the row at the open week. */
export function ScrollToWeek({ week }: { week: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const row = ref.current?.closest("nav");
    const link = row?.querySelector<HTMLElement>("a[aria-current]");
    if (row && link) row.scrollLeft = link.offsetLeft - (row.clientWidth - link.offsetWidth) / 2;
  }, [week]);
  return <span ref={ref} hidden />;
}
