import type { ReactNode } from "react";

export function DocumentBrandHeader({ children }: { children: ReactNode }) {
  return (
    <header className="overflow-hidden rounded-xl border border-[#d9e5d4]">
      <img src="/branding/document-banner.jpg" alt="StudioScrubz" className="block h-auto w-full" />
      <div className="space-y-1 px-5 pb-4 text-sm text-[#143d1a]">{children}</div>
    </header>
  );
}

export function DocumentBrandFooter() {
  return (
    <footer className="mt-6 break-inside-avoid">
      <img src="/branding/document-footer.jpg" alt="No mess. No stress." className="block h-auto w-full" />
    </footer>
  );
}
