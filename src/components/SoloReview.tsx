import { CheckCircle2, XCircle } from "lucide-react";
import { cn } from "../lib/utils";
import { soloReview, type ReviewEntry, type ReviewItem } from "../lib/solo-review";

/**
 * After a solo round: the questions the learner missed, with what they chose,
 * the right answer and why. The ones they got right are folded away below,
 * for anyone who wants to read those explanations again.
 */
export function SoloReview({ history }: { history: readonly ReviewEntry[] }) {
  const { missed, right } = soloReview(history);
  if (missed.length + right.length === 0) return null;

  return (
    <section aria-labelledby="solo-review-heading" data-testid="solo-review" className="space-y-4">
      <div className="text-center">
        <h3 id="solo-review-heading" className="text-2xl font-bold text-white">
          {missed.length === 0
            ? "Every answer right"
            : missed.length === 1
              ? "1 question to go over"
              : `${missed.length} questions to go over`}
        </h3>
        <p className="text-sm text-slate-300">
          {missed.length === 0
            ? "Nothing to go over this time."
            : "What you chose, the right answer, and why it is right."}
        </p>
      </div>

      {missed.length > 0 && (
        <ol className="space-y-3" data-testid="solo-review-missed">
          {missed.map((item) => (
            <ReviewCard key={item.id} item={item} />
          ))}
        </ol>
      )}

      {right.length > 0 && (
        <details
          data-testid="solo-review-right"
          className="group rounded-2xl border border-white/10 bg-slate-950/80 backdrop-blur-sm"
        >
          <summary className="cursor-pointer select-none rounded-2xl px-4 sm:px-5 py-3 text-sm font-bold text-slate-200 hover:text-white focus:outline-none focus-visible:ring-4 focus-visible:ring-blue-400/70">
            {right.length === 1 ? "The 1 question you got right" : `The ${right.length} questions you got right`}
          </summary>
          <ol className="space-y-3 p-3 sm:p-4 pt-1 sm:pt-1">
            {right.map((item) => (
              <ReviewCard key={item.id} item={item} />
            ))}
          </ol>
        </details>
      )}
    </section>
  );
}

function ReviewCard({ item }: { item: ReviewItem; key?: string }) {
  return (
    <li
      className={cn(
        // Solid, like the game's cards, so the stage lights stay behind the text.
        "rounded-2xl border p-4 sm:p-5 space-y-2 backdrop-blur-sm",
        item.correct ? "bg-[#06140f]/85 border-emerald-400/35" : "bg-[#1f0a10]/85 border-rose-400/30",
      )}
    >
      <p className="flex items-start gap-2 font-bold text-white">
        {item.correct ? (
          <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
        ) : (
          <XCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
        )}
        <span>
          <span className="sr-only">{item.correct ? "Correct. " : "Not correct. "}</span>
          {item.number}. {item.question}
        </span>
      </p>
      {(item.picked || item.correctAnswer) && (
        <dl className="text-sm space-y-1 pl-7">
          {item.picked && (
            <div>
              <dt className="inline text-slate-400">Your answer: </dt>
              <dd className={cn("inline", item.correct ? "text-emerald-300" : "text-rose-300")}>{item.picked}</dd>
            </div>
          )}
          {!item.correct && item.correctAnswer && (
            <div>
              <dt className="inline text-slate-400">Right answer: </dt>
              <dd className="inline text-emerald-300">{item.correctAnswer}</dd>
            </div>
          )}
        </dl>
      )}
      {item.explanation && (
        <p className="pl-7 text-sm text-slate-300 leading-relaxed">
          <span className="font-bold text-slate-200">Why: </span>
          {item.explanation}
        </p>
      )}
    </li>
  );
}
