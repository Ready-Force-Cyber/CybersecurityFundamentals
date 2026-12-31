import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Award, Printer, X } from "lucide-react";

interface CertificateProps {
  /** The skills the learner completed, in path order. */
  skills: string[];
  /** When the last skill was completed, in milliseconds since 1970. */
  completedAt: number;
  onClose: () => void;
}

const MAX_NAME = 60;

/**
 * A completion certificate the learner can print or save as a PDF.
 *
 * The name is typed here and goes no further: it is not saved in the browser
 * and not sent to the server. Solo practice has no accounts, so the page
 * cannot vouch for who did the work. The certificate says what it is: a
 * record of self-paced practice, not an industry certification.
 *
 * Rendered straight into <body> so the print styles (index.css) can hide the
 * rest of the app and print this sheet alone, on one landscape page.
 */
export function Certificate({ skills, completedAt, onClose }: CertificateProps) {
  const [name, setName] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const shown = name.trim().replace(/\s+/g, " ");

  useEffect(() => {
    inputRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    // The page behind should not scroll while the certificate is open.
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);

  const date = new Date(completedAt).toLocaleDateString(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  return createPortal(
    <div
      className="certificate-portal fixed inset-0 z-[150] overflow-y-auto bg-slate-900/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="certificate-heading"
    >
      <div className="certificate-frame min-h-full flex flex-col items-center justify-center gap-4 p-3 sm:p-8">
        {/* Controls: shown on screen, left out of the print */}
        <div className="certificate-controls w-full max-w-4xl rounded-2xl bg-white shadow-xl p-4 sm:p-5 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 id="certificate-heading" className="text-xl font-extrabold tracking-tight text-slate-900">
                Your certificate
              </h2>
              <p className="text-sm text-slate-600">
                Type your name as you want it printed, then print it or save it as a PDF.
              </p>
            </div>
            <button
              onClick={onClose}
              aria-label="Close the certificate"
              className="shrink-0 w-10 h-10 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 flex items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
          <div className="flex flex-col sm:flex-row gap-3 sm:items-end">
            <label className="flex-1 block">
              <span className="block text-xs font-bold uppercase tracking-widest text-slate-500 mb-1">Name on the certificate</span>
              <input
                ref={inputRef}
                value={name}
                onChange={(e) => setName(e.target.value.slice(0, MAX_NAME))}
                maxLength={MAX_NAME}
                autoComplete="off"
                placeholder="Your name"
                className="w-full px-4 py-3 rounded-xl border border-slate-300 text-slate-900 font-semibold focus:outline-none focus:ring-4 focus:ring-blue-500/20 focus:border-blue-500"
              />
            </label>
            <button
              onClick={() => window.print()}
              disabled={!shown}
              className={
                "px-6 py-3 rounded-xl font-bold flex items-center justify-center gap-2 transition-colors focus:outline-none focus-visible:ring-4 focus-visible:ring-blue-400/50 " +
                (shown ? "bg-blue-600 hover:bg-blue-700 text-white shadow-md" : "bg-slate-200 text-slate-500 cursor-not-allowed")
              }
            >
              <Printer className="w-5 h-5" aria-hidden="true" /> Print or save as PDF
            </button>
          </div>
          <p className="text-xs text-slate-500">
            Your name stays on this device. It is not saved and is not sent anywhere, so type it again if you come back
            later. To save a PDF, choose "Save as PDF" as the printer.
          </p>
        </div>

        {/* The sheet. Sizes are in cqw (a share of the sheet's own width), so
            it looks the same on a phone, on a monitor and on paper. */}
        <div
          data-testid="certificate-sheet"
          className="certificate-sheet relative w-full max-w-4xl aspect-[1.48/1] bg-white shadow-2xl rounded-lg overflow-hidden [container-type:inline-size]"
        >
          <div className="absolute inset-[2.2cqw] border-[0.35cqw] border-slate-900 rounded-[1cqw]" aria-hidden="true" />
          <div className="absolute inset-[3.2cqw] border-[0.12cqw] border-cyan-700 rounded-[0.6cqw]" aria-hidden="true" />
          <div className="absolute inset-0 flex flex-col items-center justify-between text-center px-[8cqw] py-[6.5cqw]">
            <div className="flex items-center gap-[1.4cqw]">
              <img src="/rfc-logo.svg" alt="" className="w-[6.5cqw] h-[6.5cqw]" />
              <div className="text-left leading-tight">
                <p className="text-[1.25cqw] font-extrabold uppercase tracking-[0.2em] text-cyan-700">Learn · Practice · Prove</p>
                <p className="text-[2.3cqw] font-extrabold tracking-tight text-slate-950">Ready Force Labs</p>
              </div>
            </div>

            <div className="space-y-[1cqw]">
              <p className="text-[1.5cqw] font-bold uppercase tracking-[0.35em] text-slate-500">Certificate of completion</p>
              <p className="text-[1.6cqw] text-slate-600">This certifies that</p>
              <p
                data-testid="certificate-name"
                className={
                  "mx-auto min-w-[40cqw] max-w-[76cqw] border-b-[0.2cqw] border-slate-300 pb-[0.6cqw] font-extrabold tracking-tight leading-tight break-words " +
                  (shown ? "text-slate-950 " : "text-slate-300 ") +
                  (shown.length > 34 ? "text-[3.2cqw]" : "text-[4.6cqw]")
                }
              >
                {shown || "Your name"}
              </p>
              <p className="text-[1.6cqw] text-slate-700 leading-relaxed max-w-[70cqw] mx-auto">
                completed the <strong className="font-bold text-slate-950">Cybersecurity Fundamentals</strong> skills path,
                earning every level in all {skills.length === 5 ? "five" : skills.length} core skills:
              </p>
              <ul className="flex flex-wrap justify-center gap-[0.8cqw] pt-[0.4cqw]">
                {skills.map((skill) => (
                  <li
                    key={skill}
                    className="px-[1.4cqw] py-[0.5cqw] rounded-full bg-cyan-50 border-[0.12cqw] border-cyan-200 text-[1.35cqw] font-bold text-cyan-900"
                  >
                    {skill}
                  </li>
                ))}
              </ul>
            </div>

            <div className="w-full flex items-end justify-between gap-[2cqw] text-left">
              <div>
                <p className="text-[1.1cqw] font-bold uppercase tracking-[0.2em] text-slate-500">Completed</p>
                <p className="text-[1.7cqw] font-bold text-slate-950">{date}</p>
              </div>
              <Award className="w-[5cqw] h-[5cqw] text-amber-500 shrink-0" strokeWidth={1.5} aria-hidden="true" />
              <div className="text-right">
                <p className="text-[1.7cqw] font-bold text-slate-950">Ready Force Cyber</p>
                <p className="text-[1.1cqw] text-slate-500">cybersecurity.readyforcelabs.com</p>
              </div>
            </div>
          </div>
          <p className="absolute bottom-[3.7cqw] inset-x-0 text-center text-[0.95cqw] text-slate-500">
            Awarded for self-paced practice. This is not an industry certification.
          </p>
        </div>
      </div>
    </div>,
    document.body,
  );
}
