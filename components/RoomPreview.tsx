'use client';
/* "The room, right now" — an ambient look through the glass.
   Real cards, real component classes, real seals: this is the actual
   design language drifting past, not an illustration of it. Two columns
   move in opposite directions behind a top/bottom mask so nothing ever
   hard-cuts. Decorative and inert: aria-hidden, pointer-events none. */
import { ReactionIcon } from './Icon';
import { Seal } from './Seal';
import { ReactionKind } from '@/lib/types';

type Row = {
  name: string; headline: string; seat: string; realness: number; when: string;
  tier: string; tierVar: string;
  state?: 'open' | 'delivered' | 'concluded' | 'lapsed';
  strip?: string; checks?: string;
  body: string;
  /* `stamp` and `net` belong to a CONCLUDED pledge only. A pledge whose
     proof is in but whose clock still runs carries a `tally` instead —
     the room's running signal, which is not yet a ruling. */
  proof?: { line: string; stamp?: 'real' | 'not it'; net?: string; tally?: string };
  lapse?: boolean;
  rx?: ReactionKind[];
};

const LEFT: Row[] = [
  {
    name: 'Mara Osei', headline: 'Founder · Relay Robotics', seat: '007', realness: 12, when: '5h',
    tier: 'holding', tierVar: 'var(--amber)', state: 'open', strip: '1d 13h left', checks: '2 checking',
    body: 'PLEDGE: pilot batch of 60 units ships Friday. Photos of the pallet or it didn’t happen.',
    rx: ['ship', 'respect'],
  },
  {
    name: 'Devon Park', headline: 'Solo founder · Ledgerline', seat: '019', realness: 7, when: '2h',
    tier: 'holding', tierVar: 'var(--amber)',
    body: 'Real talk: I told everyone we crossed $10k MRR last month. What I didn’t say is that churn ate half of it back in three weeks. Rebuilding onboarding before I spend another dollar on acquisition.',
    rx: ['real', 'felt', 'respect'],
  },
  {
    name: 'Ana Reyes', headline: 'CTO · Cardinal Health AI', seat: '003', realness: 23, when: '3d',
    tier: 'real', tierVar: 'var(--green)', state: 'concluded', strip: 'the clock stopped · the circle ruled', checks: '1 checked',
    body: 'PLEDGE: FDA pre-sub letter out the door by Friday. Holding myself to it here.',
    proof: { line: 'Sent Tuesday, three days early. Confirmation attached; the circle works.', stamp: 'real', net: 'net +4' },
  },
  {
    name: 'JT Moreau', headline: 'Founder · Stealth (still)', seat: '024', realness: -6, when: '5d',
    tier: 'pre-revenue', tierVar: 'var(--red)', state: 'lapsed', strip: 'clock ran out · −5 realness', checks: '3 watched',
    body: 'PLEDGE: landing page and waitlist live by Sunday. For real this time.',
    lapse: true, rx: ['cap', 'cooked', 'cope'],
  },
];

const RIGHT: Row[] = [
  {
    name: 'Sam Idowu', headline: 'Founder · exited 2024', seat: '001', realness: 31, when: '40m',
    tier: 'real', tierVar: 'var(--green)',
    body: 'Just lost our biggest customer and I have not told the team yet. Typing it here first because I know what happens if I sit on it.',
    rx: ['felt', 'respect'],
  },
  {
    name: 'Priya Raman', headline: 'Founder · Kettle & Crumb', seat: '031', realness: 18, when: '6h',
    tier: 'holding', tierVar: 'var(--amber)', state: 'open', strip: '9h left', checks: '4 checking',
    body: 'PLEDGE: new bakery lease signed or walked away from by tonight. No third option.',
    rx: ['ship'],
  },
  {
    name: 'Tomas Lindqvist', headline: 'Founder · Nordfarm', seat: '012', realness: 26, when: '1d',
    tier: 'real', tierVar: 'var(--green)', state: 'delivered', strip: 'proof in · 2d 4h on the clock', checks: '2 checking',
    body: 'PLEDGE: soil results back and the north field replanted before the frost.',
    /* Proof is in and the room likes it — and it still counts for nothing
       until the clock stops. No stamp, no net: a tally. */
    proof: { line: 'Replanted Thursday. Photo of the rows attached, mud included.', tally: '3 real · 0 not it · settles in 2d 4h' },
  },
  {
    name: 'Iris Okafor', headline: 'Founder · Clinic 4A', seat: '044', realness: 3, when: '11h',
    tier: 'unproven', tierVar: '#6e6e76',
    body: 'Second month of payroll made without touching the line of credit. Nobody outside this room would understand why that is a good day.',
    rx: ['respect', 'real'],
  },
];

function Card({ r }: { r: Row }) {
  return (
    <article className="room-card">
      <div className="post-head">
        <Seal realness={r.realness} size={34} name={r.name} />
        <div className="post-who">
          <div className="post-topline">
            <span className="post-name">{r.name}</span>
            <span className="post-headline">{r.headline}</span>
          </div>
          <div className="post-meta">
            <span className="seat">seat {r.seat}</span>
            <span className="dot-sep">·</span>
            <span className="tier-tok" style={{ '--tier-c': r.tierVar } as React.CSSProperties}>{r.tier}</span>
            <span className="dot-sep">·</span>
            <span>{r.when}</span>
          </div>
        </div>
      </div>

      {r.state && (
        <div className={`pledge-strip s-${r.state}`}>
          <span className="ps-dot" />
          <span className="ps-kind">pledge</span>
          <span className="ps-time">{r.strip}</span>
          <span className="ps-checks">{r.checks}</span>
          {/* The bar tracks the CLOCK, not the proof. A pledge with proof in
              and time left is not a full bar — that was the old lie. */}
          <span className="ps-bar"><i style={{ width: r.state === 'open' ? '58%' : r.state === 'delivered' ? '76%' : '100%' }} /></span>
        </div>
      )}

      {r.lapse && (
        <div className="lapse-block">
          <span className="lapse-num">−5</span>
          <span className="lapse-copy">
            <b>the clock ran out with nothing in the box</b>
            <i>no verdict needed. the record wrote itself.</i>
          </span>
        </div>
      )}

      {r.proof && (
        <div className="proof">
          {r.proof.stamp && <span className="proof-stamp" style={{ animation: 'none' }}>judged {r.proof.stamp}</span>}
          <div className="proof-top">
            <span className="proof-label">the receipts</span>
          </div>
          <p className="proof-body">{r.proof.line}</p>
          <div className="proof-divider" />
          <div className="proof-verdicts">
            {r.proof.tally ? (
              <>
                <span className="pv-label">counting</span>
                <span className="proof-tally">{r.proof.tally}</span>
              </>
            ) : (
              <>
                <span className="pv-label">the circle ruled</span>
                <span className="proof-net">{r.proof.net}</span>
              </>
            )}
          </div>
        </div>
      )}

      <div className="post-body">{r.body}</div>

      {r.rx && (
        <div className="post-foot">
          <span className="rxn-summary">
            <span className="rxn-cluster">
              {r.rx.map((k) => <i key={k} className={`rxn-glyph k-${k}`}><ReactionIcon kind={k} size={11} /></i>)}
            </span>
            <b>{r.rx.length + 2}</b>
          </span>
        </div>
      )}
    </article>
  );
}

function Column({ rows, dir }: { rows: Row[]; dir: 'up' | 'down' }) {
  return (
    <div className={`room-col room-${dir}`}>
      <div className="room-track">
        {[0, 1].map((pass) => (
          <div className="room-run" key={pass}>
            {rows.map((r, i) => <Card key={`${pass}-${i}`} r={r} />)}
          </div>
        ))}
      </div>
    </div>
  );
}

export default function RoomPreview() {
  return (
    <div className="room-glass" aria-hidden="true">
      <Column rows={LEFT} dir="up" />
      <Column rows={RIGHT} dir="down" />
    </div>
  );
}
