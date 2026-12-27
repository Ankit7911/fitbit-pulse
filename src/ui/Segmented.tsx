import { useEffect, useState } from "react";
import { Pressable, View, type LayoutChangeEvent } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { cn } from "./cn";
import { haptic } from "./haptics";
import { DURATION, EASE } from "./motion";
import { Text } from "./Text";

/** One segment (the web's SEGMENT_ITEM): 40 px, 8 px corners; the chosen one adds SEGMENT_ON. Add the width and padding. */
export const SEGMENT = "h-10 items-center justify-center rounded-md";
export const SEGMENT_ON = "bg-secondary";

/**
 * The W / M / 6M segmented control (web: SEGMENT_TRACK and SEGMENT_ITEM in primitives.tsx, a ToggleGroup): a muted
 * track, the chosen segment raised with a sliding pill.
 */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  fill,
  label,
  textClassName = "font-numeric text-[13px] font-bold",
}: {
  value: T;
  options: readonly { value: T; label: string; accessibilityLabel?: string }[];
  onChange: (v: T) => void;
  fill?: boolean;
  /** Spoken name of the control ("Range"). */
  label: string;
  textClassName?: string;
}) {
  const [frames, setFrames] = useState<Record<string, { x: number; w: number }>>({});
  const active = frames[value];
  const pillX = useSharedValue(0);
  const pillW = useSharedValue(0);
  const hasMeasured = useSharedValue(0);

  useEffect(() => {
    if (!active) return;
    if (!hasMeasured.value) {
      hasMeasured.value = 1;
      pillX.value = active.x;
      pillW.value = active.w;
    } else {
      pillX.value = withTiming(active.x, { duration: DURATION.fast, easing: EASE.standard });
      pillW.value = withTiming(active.w, { duration: DURATION.fast, easing: EASE.standard });
    }
  }, [active, pillX, pillW, hasMeasured]);

  const pillStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: pillX.value }],
    width: pillW.value,
    opacity: hasMeasured.value,
  }));

  const onItemLayout = (key: string) => (e: LayoutChangeEvent) => {
    const { x, width } = e.nativeEvent.layout;
    setFrames((prev) => (prev[key]?.x === x && prev[key]?.w === width ? prev : { ...prev, [key]: { x, w: width } }));
  };

  return (
    <View accessibilityRole="tablist" accessibilityLabel={label} className={cn("relative flex-row gap-0.5 rounded-lg bg-muted p-0.5", fill ? "w-full" : "shrink-0")}>
      <Animated.View pointerEvents="none" className="absolute bottom-0.5 left-0 top-0.5 rounded-md bg-secondary" style={pillStyle} />
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            onLayout={onItemLayout(o.value)}
            accessibilityRole="tab"
            accessibilityLabel={o.accessibilityLabel ?? o.label}
            accessibilityState={{ selected: on }}
            onPress={() => {
              if (on) return;
              haptic.select();
              onChange(o.value);
            }}
            className={cn(SEGMENT, fill ? "flex-1 px-2" : "min-w-11 px-3", !active && on && SEGMENT_ON)}
          >
            <Text className={cn(textClassName, on ? "text-foreground" : "text-muted-foreground")} numberOfLines={1} adjustsFontSizeToFit>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
