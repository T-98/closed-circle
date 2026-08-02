/* Renders a member-authored body with its @mentions live.

   Deliberately NOT a client component: it holds no state and no handlers, so
   a server-rendered surface (a notification excerpt, a profile page) can use
   the same renderer the feed uses.

   The body stays inert text. No dangerouslySetInnerHTML anywhere near this —
   mentions are built as React nodes, so a member who types markup gets to
   look at their markup, not run it. */
import Link from 'next/link';
import type { ReactNode } from 'react';
import { EVERYONE_HANDLE, MENTION_RE } from '@/lib/types';

export default function MentionText({ text, meHandle, known }: {
  text: string;
  /** The reader's handle — being named personally should not look like anyone else being named. */
  meHandle?: string | null;
  /** Lowercased handles of real members. Omit it and every @token renders as a link. */
  known?: Set<string>;
}) {
  const me = (meHandle ?? '').toLowerCase();
  const nodes: ReactNode[] = [];
  /* Cursor into `text`. Everything between `last` and the next match is body
     copy and gets emitted verbatim — newlines included, which is why
     .post-body / .comment-body keep white-space: pre-wrap. */
  let last = 0;

  /* matchAll clones the regex internally, so MENTION_RE's lastIndex is never
     touched. Calling MENTION_RE.exec() in a loop would instead leak lastIndex
     across every component that shares the module-level /g regex. */
  for (const m of text.matchAll(MENTION_RE)) {
    const at = m.index;
    const raw = m[2];                  // as typed — casing preserved for display
    const handle = raw.toLowerCase();  // what the trigger looked up in profiles

    /* m[1] is the boundary character the pattern had to CONSUME, because
       Postgres has no lookbehind and this regex mirrors the SQL one. That
       character (the space before the @, the opening paren, the newline) is
       part of the body: re-emit it or the text silently loses a character in
       front of every mention. */
    const lead = text.slice(last, at) + m[1];
    if (lead) nodes.push(lead);
    last = at + m[0].length;

    if (handle === EVERYONE_HANDLE) {
      /* Not a link. @everyone addresses the room; there is nowhere to go. */
      nodes.push(<span key={at} className="mention-everyone">@{raw}</span>);
      continue;
    }

    /* Without a member list this component cannot tell a real handle from a
       typo, so it links either way. Hand it `known` and a typo reads as a
       typo instead of a dead link. */
    if (known && !known.has(handle)) {
      nodes.push(
        <span key={at} className="mention-miss" title="nobody in the circle by that name">@{raw}</span>,
      );
      continue;
    }

    nodes.push(
      <Link key={at} href={`/u/${handle}`} className={`mention${handle === me ? ' on' : ''}`}>
        @{raw}
      </Link>,
    );
  }

  if (last < text.length) nodes.push(text.slice(last));
  return <>{nodes}</>;
}
