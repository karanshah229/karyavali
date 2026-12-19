import * as TabsPrimitive from '@rn-primitives/tabs';
import { Platform } from 'react-native';

import { TextClassContext } from '@/components/ui/text';
import { cn } from '@/lib/utils';

function Tabs({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Root>) {
  return <TabsPrimitive.Root className={cn('flex flex-col gap-2', className)} {...props} />;
}

function TabsList({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.List>) {
  return (
    <TabsPrimitive.List
      className={cn(
        'bg-muted flex min-h-12 flex-row items-stretch justify-center rounded-control p-1',
        Platform.select({ web: 'inline-flex w-fit', native: 'self-stretch' }),
        className,
      )}
      {...props}
    />
  );
}

function TabsTrigger({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  const { value } = TabsPrimitive.useRootContext();
  return (
    <TextClassContext.Provider
      value={cn(
        'text-muted-foreground ios:text-subhead-ios android:text-subhead-android font-medium',
        value === props.value && 'font-semibold text-foreground',
      )}
    >
      <TabsPrimitive.Trigger
        className={cn(
          'min-h-10 flex-1 flex-row items-center justify-center gap-1.5 rounded-control border border-transparent px-3 py-1',
          Platform.select({
            web: 'focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:outline-ring inline-flex cursor-default whitespace-nowrap transition-[color,box-shadow] focus-visible:outline-1 focus-visible:ring-[3px] disabled:pointer-events-none [&_svg]:pointer-events-none [&_svg]:shrink-0',
          }),
          props.disabled && 'opacity-50',
          // Same selected state as SegmentedControl (KD-10.9, audit P5).
          props.value === value && 'bg-segment-selected shadow-sm shadow-black/10 dark:shadow-none',
          className,
        )}
        {...props}
      />
    </TextClassContext.Provider>
  );
}

function TabsContent({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return (
    <TabsPrimitive.Content
      className={cn(Platform.select({ web: 'flex-1 outline-none' }), className)}
      {...props}
    />
  );
}

export { Tabs, TabsContent, TabsList, TabsTrigger };
