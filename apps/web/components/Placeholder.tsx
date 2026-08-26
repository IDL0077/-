export function Placeholder({ title, body }: { title: string; body: string }) {
  return (
    <div className="p-8">
      <div className="rounded-2xl border bg-white p-8 shadow-sm">
        <div className="text-xs font-medium text-blue-600">即将完善</div>
        <h1 className="mt-2 text-2xl font-semibold">{title}</h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-600">{body}</p>
        <p className="mt-4 text-sm text-slate-400">当前请用工作台看板和店舵 Copilot 完成分析。</p>
      </div>
    </div>
  );
}
