'use client';
/* A poll is the room asking itself something. One vote per member,
   changeable while the clock runs, withdrawable by clicking your own
   choice again — and on a live poll the split stays hidden until you
   have committed, so the crowd does not write your answer for you.
   Voting never refetches: the numbers move locally and stay put. */
import { useState } from 'react';
import { toast } from 'sonner';
import { castVote } from '@/lib/data';
import { PollOption, Post, pollPct, pollStatus, timeLeft } from '@/lib/types';

/* `onChanged` is part of the prop shape for symmetry with PledgeBlock, but it
   is deliberately not destructured or called: a vote that refetched the feed
   would reorder the cards under the member's cursor mid-interaction. The
   optimistic local state below is the whole point. */
export default function PollBlock({ post, meId }: {
  post: Post; meId: string | null; onChanged: () => void;
}) {
  const closed = pollStatus(post) === 'closed';
  /* the author's order, never vote order — options must not shuffle
     underneath a member the instant the counts move. The ?? guards are for
     rows that reach the feed without the poll embed: a poll with no options
     should render empty, not blow up the whole card. */
  const [opts, setOpts] = useState<PollOption[]>(() => [...(post.poll ?? [])].sort((a, b) => a.idx - b.idx));
  const [mine, setMine] = useState<string | null>(post.myVote ?? null);
  const [total, setTotal] = useState(post.voteTotal ?? 0);
  const [busy, setBusy] = useState(false);

  /* no seat, or the clock stopped: results only, no interaction */
  const canVote = !!meId && !closed;
  /* The blind read. While a poll is live and you still have a vote to cast,
     the numbers stay shut — an honest signal is one the crowd did not
     anchor. Once you have committed, or once it is closed, the room opens.
     A seatless viewer has nothing to anchor, so they just see results. */
  const showNumbers = !canVote || mine !== null;

  async function onPick(optionId: string) {
    /* one request in flight at a time — a raced swap would roll back to a
       state that was already stale */
    if (!canVote || busy) return;
    const prevMine = mine;
    const prevOpts = opts;
    const prevTotal = total;
    /* clicking the option you already hold withdraws the vote */
    const next = prevMine === optionId ? null : optionId;

    setMine(next);
    setOpts((os) => os.map((o) => {
      if (o.id === prevMine) return { ...o, votes: Math.max(0, o.votes - 1) };
      if (o.id === next) return { ...o, votes: o.votes + 1 };
      return o;
    }));
    /* a swap is net zero; only arriving or leaving moves the total */
    setTotal((n) => Math.max(0, n + (next ? 1 : 0) - (prevMine ? 1 : 0)));
    toast(next === null
      ? 'Vote pulled. The room forgets you were here.'
      : prevMine
        ? 'Vote moved. Changing your mind is allowed while the poll is live.'
        : 'Vote in. Now you can see the room.');

    setBusy(true);
    try {
      await castVote(post.id, next);
    } catch (e) {
      setMine(prevMine); setOpts(prevOpts); setTotal(prevTotal);
      toast.error(e instanceof Error ? e.message : 'Vote did not land.');
    } finally { setBusy(false); }
  }

  const votes = total === 1 ? '1 vote' : `${total} votes`;

  return (
    <div className="poll">
      <div className="poll-head">
        <span className="poll-kind">poll</span>
        <span className="poll-time">
          {closed ? 'closed' : post.deadline ? timeLeft(post.deadline) : 'open — no clock'}
        </span>
      </div>

      <div className="poll-opts">
        {opts.map((o) => {
          const pct = pollPct(o.votes, total);
          return (
            <button
              key={o.id}
              className={`poll-opt${mine === o.id ? ' on' : ''}${canVote ? '' : ' closed'}`}
              disabled={!canVote}
              aria-pressed={mine === o.id}
              onClick={() => void onPick(o.id)}
            >
              {/* the fill only exists once the numbers are yours to see */}
              {showNumbers && (
                <span className="poll-opt-bar" aria-hidden="true"><i style={{ width: `${pct}%` }} /></span>
              )}
              <span className="poll-opt-label">{o.label}</span>
              {showNumbers && <span className="poll-opt-pct">{pct}%</span>}
            </button>
          );
        })}
      </div>

      <div className="poll-foot">
        <span>{total === 0 ? 'no votes yet' : votes}</span>
        <span>
          {!showNumbers
            ? 'one vote each · the split opens when you vote'
            : closed
              ? 'one vote each · closed for good'
              : 'one vote each · change it while the clock runs'}
        </span>
      </div>
    </div>
  );
}
