"use client";
import { Children, useEffect, useState } from "react";

export default function Tabs({ labels, children }: { labels: string[]; children: React.ReactNode }) {
  const [active, setActive] = useState(0);
  useEffect(() => {
    const i = labels.findIndex((l) => encodeURIComponent(l) === window.location.hash.slice(1));
    if (i >= 0) setActive(i);
  }, [labels]);
  const panels = Children.toArray(children);
  return (
    <div>
      <div role="tablist" className="mb-4 flex gap-1 overflow-x-auto border-b border-line">
        {labels.map((l, i) => (
          <button key={l} role="tab" aria-selected={i === active}
            onClick={() => { setActive(i); history.replaceState(null, "", `#${encodeURIComponent(l)}`); }}
            className={`-mb-px whitespace-nowrap border-b-2 px-4 py-2 text-sm ${i === active ? "border-accent text-ink" : "border-transparent text-mute hover:text-ink"}`}>
            {l}
          </button>
        ))}
      </div>
      {panels.map((p, i) => <div key={i} hidden={i !== active}>{p}</div>)}
    </div>
  );
}
