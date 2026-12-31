import { useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, Link2, Maximize2, X } from "lucide-react";
import { joinLink, joinLinkLabel, qrModules, qrPath } from "../../lib/join-link";

/** A QR code drawn as plain SVG: nothing is fetched and no image is made. */
export function JoinQr({ link, size, label }: { link: string; size: number | string; label: string }) {
  const modules = useMemo(() => qrModules(link), [link]);
  const n = modules.length;
  return (
    <svg
      viewBox={`0 0 ${n} ${n}`}
      width={size}
      height={size}
      role="img"
      aria-label={label}
      shapeRendering="crispEdges"
      data-testid="join-qr"
    >
      {/* Always black on white, whatever the page theme: scanners need it. */}
      <rect width={n} height={n} fill="#ffffff" />
      <path d={qrPath(modules)} fill="#000000" />
    </svg>
  );
}

/** Copy the join link, with a moment of "Copied" feedback. */
export function CopyJoinLink({ code, className }: { code: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  const link = joinLink(window.location.origin, code);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // No clipboard access: the link is on screen to read or select.
    }
  };
  return (
    <button onClick={copy} className={className} data-testid="copy-join-link">
      {copied ? (
        <CheckCircle2 className="w-4 h-4 text-emerald-600" aria-hidden="true" />
      ) : (
        <Link2 className="w-4 h-4" aria-hidden="true" />
      )}
      <span aria-live="polite">{copied ? "Link copied" : "Copy join link"}</span>
    </button>
  );
}

/**
 * What a host shows while students join: a QR code that opens the join page
 * with the code already filled in, and a larger view for the projector.
 */
export function JoinCard({ code, compact = false }: { code: string; compact?: boolean }) {
  const [large, setLarge] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const openRef = useRef<HTMLButtonElement>(null);
  const link = joinLink(window.location.origin, code);
  const qrLabel = `QR code. Scanning it opens the join page with the code ${code} filled in.`;

  useEffect(() => {
    if (!large) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLarge(false);
    };
    window.addEventListener("keydown", onKey);
    const opener = openRef.current;
    return () => {
      window.removeEventListener("keydown", onKey);
      opener?.focus();
    };
  }, [large]);

  return (
    <div className={compact ? "contents" : "shrink-0 flex flex-col items-center gap-2"} data-testid="join-card">
      {!compact && (
        <>
          <div className="p-2 bg-white border border-slate-200 rounded-2xl shadow-sm">
            <JoinQr link={link} size={148} label={qrLabel} />
          </div>
          <p className="text-xs font-bold text-slate-700 uppercase tracking-widest">Scan to join</p>
        </>
      )}
      <button
        ref={openRef}
        onClick={() => setLarge(true)}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-slate-200 bg-white text-xs font-bold text-slate-600 hover:text-blue-700 hover:border-blue-200 focus:outline-none focus-visible:ring-4 focus-visible:ring-blue-300"
      >
        <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" /> {compact ? "Show join code" : "Show large"}
      </button>

      {large && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="join-large-title"
          data-testid="join-large"
          className="fixed inset-0 z-[70] bg-white flex flex-col items-center justify-center gap-5 p-6 overflow-y-auto"
        >
          <button
            ref={closeRef}
            onClick={() => setLarge(false)}
            className="absolute top-4 right-4 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-bold text-slate-700 hover:bg-slate-50 focus:outline-none focus-visible:ring-4 focus-visible:ring-blue-300"
          >
            <X className="w-4 h-4" aria-hidden="true" /> Close
          </button>
          <h2 id="join-large-title" className="text-2xl md:text-4xl font-extrabold tracking-tight text-slate-900 text-center">
            Scan to join the class
          </h2>
          <div className="w-[min(62vh,86vw)] aspect-square">
            <JoinQr link={link} size="100%" label={qrLabel} />
          </div>
          <div className="text-center space-y-1">
            <p className="text-sm md:text-base font-semibold text-slate-600">
              Or go to <span className="font-mono text-slate-900 break-all">{joinLinkLabel(window.location.origin)}</span> and enter
            </p>
            <p className="text-5xl md:text-7xl font-black font-mono tracking-tight text-blue-700">{code}</p>
          </div>
        </div>
      )}
    </div>
  );
}
