'use client';
/* The proof log: an append-only record of showing up, read forward.
   A pledge about doing the thing EVERY DAY cannot live in one receipt, so
   every upload lands as its own entry, stamped by the server with the day
   of the window it belongs to. Oldest day first — a log reads forward, and
   the gaps are part of the record. */
import { useState } from 'react';
import { Lightbox } from './primitives';
import { ProofEntry, dayIndexOf, dayTag, groupProofsByDay, proofDayCount } from '@/lib/types';
import { IconRealness } from './Icon';

/* A two-week pledge at three images a day is forty-odd thumbnails, and a feed
   card that tall buries every post under it. Collapse to the most recent days
   and say out loud how many are folded away — a log that hides part of itself
   without admitting it is worse than a long one. */
const COLLAPSE_AFTER = 3;

export default function ProofLog({ proofs, pledgeCreatedAt, concluded }: {
  proofs: ProofEntry[]; pledgeCreatedAt: string; concluded: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  /* an empty log is the caller's story to tell — open pledge, lapse block,
     or the author's own prompt to post something */
  if (proofs.length === 0) return null;

  /* day_index is server-stamped, but a legacy receipt back-filled from the
     old inline columns can arrive without one; fall back to the same
     calendar math the server uses so the tag never reads "Day 0". */
  const dayOf = (e: ProofEntry) => (e.day_index > 0 ? e.day_index : dayIndexOf(pledgeCreatedAt, e.created_at));

  const days = groupProofsByDay(proofs);
  /* Keep the forward read — a log reads oldest-first — and truncate at the
     START, so what stays visible is the most recent stretch. */
  const folded = expanded ? 0 : Math.max(0, days.length - COLLAPSE_AFTER);
  const visible = folded > 0 ? days.slice(folded) : days;
  const shown = proofDayCount(proofs);
  /* The only window we can honestly claim: day one through the newest entry.
     The deadline is not in scope here, so we never imply one. */
  const span = Math.max(...proofs.map(dayOf));
  /* Count the receipts, don't assume one: a single day can carry several
     images, and claiming "one receipt" over three of them reads as a bug. */
  const receipts = proofs.length === 1 ? 'one receipt' : `${proofs.length} receipts`;
  const streak = shown >= span
    ? (span === 1 ? `one day, ${receipts}` : `${span} days, no gaps`)
    : `shown ${shown} of ${span} days`;

  return (
    <div className="proof-log">
      <div className="proof-log-head">
        <span className="proof-label"><IconRealness size={14} /> {concluded ? 'the record' : 'the proof log'}</span>
        <span className="proof-streak">{streak}</span>
      </div>

      {folded > 0 && (
        <button className="proof-log-more" onClick={() => setExpanded(true)}>
          show {folded} earlier {folded === 1 ? 'day' : 'days'}
        </button>
      )}

      {visible.map((d) => {
        const tag = dayTag({ day_index: dayOf(d.entries[0]), day_date: d.day_date });
        const shots = d.entries.filter((e): e is ProofEntry & { image_url: string } => !!e.image_url);
        /* a day can be words only — it still gets its tag and its note */
        const notes = d.entries.filter((e) => e.body && e.body.trim().length > 0);
        return (
          <div className="proof-day" key={d.day_date}>
            <span className={`proof-day-tag${concluded ? ' done' : ''}`}>{tag}</span>
            {shots.length > 0 && (
              <div className="proof-day-imgs">
                {shots.map((e, i) => (
                  <Lightbox key={e.id} src={e.image_url} alt={`${tag} — proof, full size`}>
                    <button className="proof-shot" aria-label={`View ${tag} proof full size`}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={e.image_url}
                        alt={shots.length > 1 ? `${tag} proof ${i + 1} of ${shots.length}` : `${tag} proof`}
                        loading="lazy"
                      />
                    </button>
                  </Lightbox>
                ))}
              </div>
            )}
            {notes.map((e) => <p className="proof-day-note" key={e.id}>{e.body}</p>)}
          </div>
        );
      })}
    </div>
  );
}
