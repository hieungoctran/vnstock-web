// Chungkhoan247 mark: a green arrow up and a red arrow down (same shapes as src/app/icon.svg).
export const UP_ARROW = "11,3 17.5,11 13.5,11 13.5,27 8.5,27 8.5,11 4.5,11";
export const DOWN_ARROW = "21,29 27.5,21 23.5,21 23.5,5 18.5,5 18.5,21 14.5,21";

export default function Logo({ className = "h-7 w-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <rect width="32" height="32" rx="7" className="fill-panel-2" />
      <polygon points={UP_ARROW} className="fill-up" />
      <polygon points={DOWN_ARROW} className="fill-down" />
    </svg>
  );
}
