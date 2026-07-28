'use client';
/* The pledge clock — pure shadcn/ui:
   Popover + Calendar (react-day-picker) + Select + ToggleGroup + Badge. */
import { useMemo, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { timeLeft } from '@/lib/types';
import { IconRealness } from './Icon';

const QUICK = [
  { label: '24h', hours: 24 },
  { label: '3 days', hours: 72 },
  { label: '1 week', hours: 168 },
];

/* half-hour slots as 9:00 AM style labels */
const SLOTS = Array.from({ length: 48 }, (_, i) => {
  const h = Math.floor(i / 2), m = i % 2 ? 30 : 0;
  const ampm = h < 12 ? 'AM' : 'PM';
  const hh = h % 12 === 0 ? 12 : h % 12;
  return { value: `${h}:${m}`, label: `${hh}:${m === 0 ? '00' : '30'} ${ampm}` };
});

export default function DeadlinePicker({ value, onChange }: { value: string | null; onChange: (iso: string | null) => void }) {
  const [quick, setQuick] = useState<string>('');

  const date = value ? new Date(value) : undefined;
  const slot = date ? `${date.getHours()}:${date.getMinutes() >= 30 ? 30 : 0}` : '17:0';

  function setFromQuick(v: string) {
    setQuick(v);
    const q = QUICK.find((x) => x.label === v);
    if (q) onChange(new Date(Date.now() + q.hours * 3600_000).toISOString());
  }

  function setDay(d: Date | undefined) {
    setQuick('');
    if (!d) { onChange(null); return; }
    const [h, m] = slot.split(':').map(Number);
    const next = new Date(d);
    next.setHours(h, m, 0, 0);
    onChange(next.toISOString());
  }

  function setTime(v: string) {
    setQuick('');
    const [h, m] = v.split(':').map(Number);
    const base = date ? new Date(date) : new Date(Date.now() + 24 * 3600_000);
    base.setHours(h, m, 0, 0);
    onChange(base.toISOString());
  }

  const valid = !!value && new Date(value).getTime() > Date.now();
  const label = useMemo(() => {
    if (!value) return 'set the expiry';
    if (!valid) return 'expiry is in the past';
    return `expires ${timeLeft(value).replace(' left', '')} from now`;
  }, [value, valid]);

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={[
            'inline-flex items-center gap-2 rounded-full border border-dashed px-4 py-2 font-mono text-xs leading-none transition-colors',
            valid
              ? 'border-amber-300/70 border-solid bg-amber-300/10 text-amber-300'
              : value
                ? 'border-red-400/60 bg-red-400/5 text-red-400'
                : 'border-amber-300/40 bg-amber-300/5 text-amber-300 hover:border-amber-300/70',
          ].join(' ')}
        >
          <IconRealness size={12} />
          {label}
        </button>
      </PopoverTrigger>

      <PopoverContent align="start" collisionPadding={12} className="w-auto p-0">
        {/* ---- header: quick picks ---- */}
        <div className="border-b border-white/8 px-5 pb-4 pt-4">
          <div className="mb-3 font-mono text-[10.5px] uppercase leading-none tracking-[0.09em] text-muted-foreground">
            the clock starts when you post
          </div>
          <ToggleGroup type="single" className="w-full" value={quick} onValueChange={(v) => v && setFromQuick(v)} aria-label="Quick durations">
            {QUICK.map((q) => (
              <ToggleGroupItem key={q.label} value={q.label} className="flex-1 justify-center">
                {q.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>

        {/* ---- calendar ---- */}
        <div className="px-4 py-4">
          <Calendar
            mode="single"
            selected={date}
            onSelect={setDay}
            disabled={{ before: new Date() }}
            weekStartsOn={1}
          />
        </div>

        {/* ---- footer: time + countdown ---- */}
        <div className="flex items-center gap-3 rounded-b-xl border-t border-white/8 bg-white/[0.03] px-5 py-4">
          <span className="font-mono text-[10.5px] uppercase leading-none tracking-[0.09em] text-muted-foreground">
            expires at
          </span>
          <Select value={slot} onValueChange={setTime}>
            <SelectTrigger className="w-[120px]" aria-label="Expiry time">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SLOTS.map((s) => (
                <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          {valid && <Badge variant="open" className="ml-auto">{timeLeft(value!)}</Badge>}
        </div>
      </PopoverContent>
    </Popover>
  );
}
