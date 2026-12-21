import { useEffect, useState } from "react";
import { AccessibilityInfo, useColorScheme } from "react-native";
import { getAccessiblePalette, type ColorPalette } from "./theme";

export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => {
        if (active) setReduced(!!value);
      })
      .catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", (value) => {
      if (active) setReduced(!!value);
    });
    return () => {
      active = false;
      sub.remove();
    };
  }, []);
  return reduced;
}

export function useAccessibleTheme(): {
  scheme: "light" | "dark";
  palette: ColorPalette;
  reducedMotion: boolean;
} {
  const raw = useColorScheme();
  const scheme: "light" | "dark" = raw === "dark" ? "dark" : "light";
  const reducedMotion = useReducedMotion();
  return {
    scheme,
    palette: getAccessiblePalette({ scheme, highContrast: false }),
    reducedMotion,
  };
}
