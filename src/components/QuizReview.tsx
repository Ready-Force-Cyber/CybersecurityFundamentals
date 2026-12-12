import { useEffect, useState } from "react";
import { CheckCircle2, XCircle } from "lucide-react";
import { cn } from "../lib/utils";
import { api } from "../lib/api";
import type { QuizReviewItem } from "../lib/quiz";

interface QuizReviewProps {
  code: string;
  playerId: string;
  playerToken: string;
}

/**
 * After a live quiz: each question, what the student answered, the right
 * answer and why. The server only releases it once the whole session is over,
 * so nobody can pass answers to a classmate who is still playing.
 */
export function QuizReview({ code, playerId, playerToken }: QuizReviewProps) {
  const [items, setItems] = useState<QuizReviewItem[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let tries = 0;
    let timer: number | undefined;
    const load = async () => {
      try {
        const res = await api.quizReview(code, playerId, playerToken);
        if (!cancelled) setItems(res.items);
      } catch (err: any) {
        // Just after the end the server waits a few seconds for late answers.
        if (!cancelled && err?.status === 409 && tries++ < 10) timer = window.setTimeout(load, 3000);
        else if (!cancelled) setFailed(true);
      }
    };
    void load();
    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
    };
  }, [code, playerId, playerToken]);

  if (failed) {
    return <p className="text-center text-sm text-slate-500">The answer review isn't available for this session.</p>;
  }
  if (!items) {
    return (
      <p role="status" className="text-center text-sm text-slate-400">
        Loading the answers…
      </p>
    );
  }

  return (
    <section aria-labelledby="quiz-review-heading" className="space-y-4">
      <div className="text-center">
        <h3 id="quiz-review-heading" className="text-2xl font-bold text-white">
          Answer review
        </h3>
        <p className="text-sm text-slate-400">The right answers, now that everyone has finished.</p>
      </div>
      <ol className="space-y-3">
        {items.map((item, i) => (
          <li
            key={item.id}
            className={cn(
              "rounded-2xl border p-4 sm:p-5 space-y-2",
              item.correct ? "bg-emerald-500/5 border-emerald-500/30" : "bg-rose-500/5 border-rose-500/25",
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
                {i + 1}. {item.question}
              </span>
            </p>
            <dl className="text-sm space-y-1 pl-7">
              <div>
                <dt className="inline text-slate-400">Your answer: </dt>
                <dd className={cn("inline", item.correct ? "text-emerald-300" : "text-rose-300")}>
                  {item.yourAnswer ?? "No answer"}
                </dd>
              </div>
              {!item.correct && (
                <div>
                  <dt className="inline text-slate-400">Right answer: </dt>
                  <dd className="inline text-emerald-300">{item.correctAnswer}</dd>
                </div>
              )}
            </dl>
            <p className="pl-7 text-sm text-slate-300 leading-relaxed">{item.explanation}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
