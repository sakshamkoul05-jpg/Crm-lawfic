export default function Loading() {
  return (
    <div aria-label="Loading">
      <div aria-hidden className="gold-progress"><span /></div>
      <div className="skeleton h-7 w-52" />
      <div className="skeleton h-4 w-72 mt-2.5" />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-6">
        {[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-[84px]" />)}
      </div>
      <div className="skeleton h-[320px] mt-4" />
    </div>
  );
}
