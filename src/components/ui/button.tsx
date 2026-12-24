/**
 * @see https://base-ui.com/react/components/button
 * @see https://cva.style/docs/getting-started/variants
 */
import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";

const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-1.5 rounded-control text-sm whitespace-nowrap outline-none select-none focus-visible:ring-3 focus-visible:ring-foreground/30 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default:
          "bg-brand font-semibold text-brand-on hover:bg-brand-hover",
        ghost: "hover:bg-hover aria-expanded:bg-hover",
        active: "bg-foreground text-background",
        outline:
          "border border-line bg-surface hover:border-field aria-expanded:border-field",
      },
      size: {
        default: "h-control px-3.5",
        sm: "h-8 px-2.5",
        icon: "size-8",
        "icon-xs": "size-6 rounded-md [&_svg]:size-3",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

/** Renders a button in the style shared by all products. */
export function Button({
  className,
  variant,
  size,
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}
