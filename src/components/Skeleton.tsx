// Placeholder blocks shown by loading.tsx files while a page is fetched from the server.

export function Sk({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse rounded-md bg-panel-2 ${className}`} />;
}

function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`rounded-xl border border-line bg-panel p-4 ${className}`}>{children}</div>;
}

function Loading({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-2 text-sm text-mute" role="status">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-accent/30 border-t-accent" />
      {label}
    </div>
  );
}

function Rows({ n, h = "h-5" }: { n: number; h?: string }) {
  return <div className="space-y-2.5">{Array.from({ length: n }, (_, i) => <Sk key={i} className={`${h} w-full`} />)}</div>;
}

export function HomeSkeleton() {
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => <Card key={i}><Sk className="h-4 w-20" /><Sk className="mt-2 h-7 w-28" /><Sk className="mt-3 h-16 w-full" /></Card>)}
      </div>
      <Card>
        <Loading label="Đang tải bảng xếp hạng…" />
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          {Array.from({ length: 4 }, (_, i) => <div key={i} className="rounded-xl border border-line p-4"><Sk className="mb-4 h-8 w-40" /><Rows n={6} /></div>)}
        </div>
      </Card>
    </div>
  );
}

export function StockSkeleton({ code }: { code?: string }) {
  return (
    <div className="space-y-6">
      <Card>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            {code ? <div className="text-2xl font-bold">{code}</div> : <Sk className="h-8 w-24" />}
            <Sk className="mt-2 h-4 w-64" />
            <Sk className="mt-3 h-8 w-36" />
          </div>
          <div className="flex gap-3"><Sk className="h-20 w-40" /><Sk className="h-20 w-40" /></div>
        </div>
      </Card>
      <Card>
        <Loading label="Đang tải dữ liệu giá, tài chính và dòng tiền…" />
        <Sk className="mt-4 h-80 w-full" />
      </Card>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 8 }, (_, i) => <Card key={i}><Sk className="h-3 w-16" /><Sk className="mt-2 h-5 w-24" /></Card>)}
      </div>
    </div>
  );
}

export function ListSkeleton({ label }: { label: string }) {
  return (
    <Card>
      <Loading label={label} />
      <div className="mt-4"><Rows n={12} h="h-6" /></div>
    </Card>
  );
}

export function ArticleSkeleton() {
  return (
    <div className="mx-auto max-w-3xl">
      <Card>
        <Sk className="h-4 w-40" />
        <Sk className="mt-3 h-8 w-full" />
        <Sk className="mt-2 h-8 w-2/3" />
        <div className="mt-6"><Rows n={10} h="h-4" /></div>
      </Card>
    </div>
  );
}
