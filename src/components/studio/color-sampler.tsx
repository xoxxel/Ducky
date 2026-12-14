import { createContext, useContext, useRef, useState, type ReactNode } from "react";

type ColorSamplerValue = {
  active: boolean;
  recentColors: string[];
  start: (onPick: (color: string) => void) => void;
  pick: (color: string) => void;
  cancel: () => void;
};

const ColorSamplerContext = createContext<ColorSamplerValue>({
  active: false,
  recentColors: [],
  start: () => {},
  pick: () => {},
  cancel: () => {},
});

export function ColorSamplerProvider({ children }: { children: ReactNode }) {
  const [active, setActive] = useState(false);
  const [recentColors, setRecentColors] = useState<string[]>([]);
  const onPickRef = useRef<((color: string) => void) | null>(null);

  function start(onPick: (color: string) => void) {
    onPickRef.current = onPick;
    setActive(true);
  }

  function pick(color: string) {
    onPickRef.current?.(color);
    onPickRef.current = null;
    setActive(false);
    setRecentColors((colors) => [color, ...colors.filter((item) => item !== color)].slice(0, 8));
  }

  function cancel() {
    onPickRef.current = null;
    setActive(false);
  }

  return (
    <ColorSamplerContext.Provider value={{ active, recentColors, start, pick, cancel }}>
      {children}
    </ColorSamplerContext.Provider>
  );
}

export function useColorSampler() {
  return useContext(ColorSamplerContext);
}
