import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

const merge = extendTailwindMerge({
  extend: { theme: { text: ["page", "section", "meta"] } },
});

/** Merge conditional class names and resolve Tailwind utility conflicts. */
function cn(...inputs: ClassValue[]) {
  return merge(clsx(inputs));
}

export { cn };
export { cva, type VariantProps } from "class-variance-authority";
