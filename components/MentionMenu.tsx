'use client';
/* The @ autocomplete under the composer.

   Pure presentation on purpose. It does not own the query, the filtering or
   the keyboard cursor — the Composer does, because the textarea must never
   lose focus: the moment focus moves here, arrow keys stop reaching the text
   and typing dies mid-word. */
import { EVERYONE_COOLDOWN_HOURS, EVERYONE_HANDLE } from '@/lib/types';

export interface MentionTarget {
  handle: string;
  name: string;
  headline?: string;
  /** The broadcast row. Exactly one of these, and it is never a real profile. */
  everyone?: boolean;
}

/* Handles are `^[a-z0-9-]{2,30}$` in profiles; the query walk mirrors the
   handle half of MENTION_RE so the menu and the trigger agree on what a
   handle even is. */
const HANDLE_CHAR = /[A-Za-z0-9-]/;
const HANDLE_MAX = 30;

/** Row ids are stable, so the Composer can point the textarea's
    aria-activedescendant at `mention-opt-${activeIndex}`. */
const optionId = (i: number) => `mention-opt-${i}`;

/* Cooldown spelled the way a person says it, and derived rather than typed,
   so tuning the constant does not leave the copy lying. */
const cooldownWord = EVERYONE_COOLDOWN_HOURS === 24
  ? 'once a day'
  : `once every ${EVERYONE_COOLDOWN_HOURS}h`;

export default function MentionMenu({ items, activeIndex, onPick }: {
  items: MentionTarget[];
  activeIndex: number;
  onPick: (t: MentionTarget) => void;
}) {
  if (items.length === 0) return null;

  return (
    <div className="mention-menu" role="listbox" aria-label="Mention a member">
      <div className="mention-menu-head">mention · say the name, they hear it</div>
      {items.map((t, i) => {
        /* Strict equality, never a wrapped index: the highlight has to be the
           row Enter actually picks, and Enter picks items[activeIndex]. */
        const on = i === activeIndex;
        return (
          <div
            key={t.everyone ? EVERYONE_HANDLE : t.handle}
            id={optionId(i)}
            role="option"
            aria-selected={on}
            className={`mention-opt${on ? ' on' : ''}${t.everyone ? ' mention-opt-everyone' : ''}`}
            /* onMouseDown, not onClick, and default prevented. mousedown →
               blur → mouseup → click: an onClick pick arrives AFTER the
               textarea has blurred and the Composer has already closed the
               menu on blur, so the click lands on nothing. Preventing default
               here means focus never leaves the textarea at all. */
            onMouseDown={(e) => { e.preventDefault(); onPick(t); }}
          >
            <span className="mention-opt-handle">@{t.everyone ? EVERYONE_HANDLE : t.handle}</span>
            <span className="mention-opt-meta">
              {t.everyone
                ? `wakes all 500 phones · ${cooldownWord}, logged under your name`
                : t.headline ? `${t.name} · ${t.headline}` : t.name}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/* The one place that decides whether the caret is inside an @token, so the
   Composer's open/close, filter and splice all agree.

   Deliberately STRICTER than MENTION_RE: the trigger accepts any non-word
   character before the @ (`(@ana` notifies ana), while the menu only opens at
   the start of the body or after whitespace. A menu that pops open inside
   `foo@bar.com` is worse than a menu that stays shut on `(@ana` — and the
   database, not this function, decides who actually gets notified. */
/* Which row Enter should land on.
   @everyone leads the list so it stays discoverable, but it must never be the
   DEFAULT — otherwise "type @, press Enter" is the cheapest way to wake 500
   phones. Once the query is a real prefix of "everyone" the member is clearly
   asking for it and it selects normally.

   This lives here, next to the menu, rather than inside one component, because
   it is the safety rule for the whole feature: the composer and every comment
   box have to agree, and a guard that exists in only one of them is a guard
   that will be missing from the place people actually type mentions. */
export function safeMentionIndex(items: MentionTarget[], activeIndex: number, query: string): number {
  const leadingEveryone = items.length > 1 && items[0]?.everyone === true;
  return activeIndex === 0 && leadingEveryone && query === '' ? 1 : activeIndex;
}

export function mentionQueryAt(value: string, caret: number): { query: string; start: number } | null {
  if (caret < 0 || caret > value.length) return null;

  /* Walk left off the caret over handle-legal characters. */
  let i = caret;
  while (i > 0 && HANDLE_CHAR.test(value[i - 1])) i--;

  /* Whatever stopped the walk must be the @ itself. */
  const at = i - 1;
  if (at < 0 || value[at] !== '@') return null;

  const before = at > 0 ? value[at - 1] : '';
  if (before && !/\s/.test(before)) return null;

  const query = value.slice(at + 1, caret);
  /* Past the handle ceiling it cannot resolve to anybody — stop offering. */
  if (query.length > HANDLE_MAX) return null;

  /* Empty query is intentional: `@` alone opens the menu on the full list. */
  return { query, start: at };
}
