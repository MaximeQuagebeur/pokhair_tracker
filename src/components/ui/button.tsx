import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

/**
 * Compact rectangular buttons: one `prominent` (accent-filled) action per view at most, `gray` (bordered) /
 * `tinted` for secondary actions, `plain` and `ghost` for borderless toolbar items.
 */
export const buttonVariants = cva(
  'inline-flex shrink-0 select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-md font-medium transition-[background-color,color,box-shadow,transform,opacity] duration-150 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-primary/40 disabled:pointer-events-none disabled:opacity-40 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        prominent: 'bg-primary text-primary-foreground hover:bg-primary/90 active:bg-primary/80',
        tinted: 'bg-primary/[0.12] text-primary hover:bg-primary/[0.18] dark:bg-primary/[0.14] dark:hover:bg-primary/20',
        gray: 'border border-separator-strong bg-fill-quaternary text-foreground hover:bg-fill-tertiary active:bg-fill-secondary',
        plain: 'text-primary hover:bg-primary/10',
        ghost: 'text-muted-foreground hover:bg-fill-tertiary hover:text-foreground',
        destructive: 'bg-negative text-white hover:bg-negative/90',
        'destructive-tinted': 'bg-negative/10 text-negative hover:bg-negative/15 dark:bg-negative/20',
        glass: 'border border-separator-strong bg-elevated text-foreground hover:bg-fill-tertiary',
      },
      size: {
        sm: 'h-7 px-2.5 text-footnote [&_svg]:size-3.5',
        md: 'h-8 px-3 text-footnote max-md:h-10 max-md:px-4 max-md:text-subheadline [&_svg]:size-4',
        lg: 'h-10 px-4 text-callout font-semibold [&_svg]:size-[18px]',
        icon: 'size-8 max-md:size-10 [&_svg]:size-4 max-md:[&_svg]:size-5',
        'icon-sm': 'size-7 [&_svg]:size-3.5',
        'icon-lg': 'size-10 [&_svg]:size-5',
      },
    },
    defaultVariants: { variant: 'gray', size: 'md' },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  ref?: React.Ref<HTMLButtonElement>;
}

export function Button({ className, variant, size, type = 'button', ...props }: ButtonProps) {
  return <button type={type} className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
