'use client';
import * as React from 'react';
import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import { DayPicker } from 'react-day-picker';
import { cn } from '@/lib/utils';
import { buttonVariants } from '@/components/ui/button';

function Calendar({ className, classNames, showOutsideDays = true, ...props }: React.ComponentProps<typeof DayPicker>) {
  return (
    <DayPicker
      showOutsideDays={showOutsideDays}
      className={cn('font-sans', className)}
      classNames={{
        months: 'flex flex-col relative',
        month: 'space-y-3',
        month_caption: 'flex justify-center items-center h-9',
        caption_label: 'text-[13px] font-medium text-foreground',
        nav: 'absolute inset-x-0 top-0 flex justify-between z-10',
        button_previous: cn(buttonVariants({ variant: 'ghost', size: 'icon' }), 'size-8 rounded-lg text-muted-foreground'),
        button_next: cn(buttonVariants({ variant: 'ghost', size: 'icon' }), 'size-8 rounded-lg text-muted-foreground'),
        month_grid: 'w-full border-collapse',
        weekdays: 'flex',
        weekday: 'w-9 pb-1.5 text-center font-mono text-[10px] uppercase tracking-wider text-muted-foreground/70 font-normal',
        week: 'flex mt-1.5',
        day: 'p-0',
        day_button: cn(
          'size-9 rounded-lg font-mono text-[12px] leading-none text-muted-foreground transition-colors',
          'hover:bg-white/8 hover:text-foreground',
          'disabled:opacity-25 disabled:pointer-events-none'
        ),
        selected: '[&>button]:bg-primary [&>button]:text-primary-foreground [&>button]:hover:bg-primary',
        today: '[&>button]:border [&>button]:border-sky-400/50 [&>button]:text-sky-300',
        outside: '[&>button]:text-muted-foreground/30',
        disabled: 'opacity-30',
        hidden: 'invisible',
      }}
      components={{
        Chevron: ({ orientation, ...p }) =>
          orientation === 'left' ? <ChevronLeftIcon className="size-4" {...p} /> : <ChevronRightIcon className="size-4" {...p} />,
      }}
      {...props}
    />
  );
}

export { Calendar };
