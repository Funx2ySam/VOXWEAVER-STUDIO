import * as SliderPrimitive from "@radix-ui/react-slider";
import { cn } from "../../lib/utils";

type Props = SliderPrimitive.SliderProps;

export function Slider({ className, ...props }: Props) {
  return (
    <SliderPrimitive.Root
      className={cn("relative flex w-full touch-none select-none items-center py-1.5", className)}
      {...props}
    >
      <SliderPrimitive.Track className="relative h-1.5 w-full grow overflow-hidden rounded-full bg-[var(--bg-hover)]">
        <SliderPrimitive.Range className="absolute h-full bg-gradient-to-r from-[var(--accent)] to-[var(--cyan)]" />
      </SliderPrimitive.Track>
      <SliderPrimitive.Thumb className="block h-4 w-4 rounded-full border-2 border-[var(--accent)] bg-[var(--bg-canvas)] shadow-md transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]" />
    </SliderPrimitive.Root>
  );
}
