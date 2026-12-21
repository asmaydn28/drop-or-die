import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--cyan)] disabled:pointer-events-none disabled:opacity-50 min-h-[44px] cursor-pointer',
  {
    variants: {
      variant: {
        default: 'bg-[var(--amber)] text-[#080b11] hover:bg-[#ffc14a]',
        secondary:
          'border border-white/15 bg-white/8 text-[var(--foreground)] hover:bg-white/14',
        cyan: 'bg-[var(--cyan)] text-[#080b11] hover:bg-[#52e8ff]',
        ghost: 'text-[var(--muted-foreground)] hover:bg-white/10 hover:text-white',
      },
      size: {
        default: 'px-4 py-2',
        sm: 'min-h-[36px] px-3 text-xs',
        lg: 'px-6 py-3 text-base',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    );
  },
);
Button.displayName = 'Button';
