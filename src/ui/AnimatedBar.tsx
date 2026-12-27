import { useEffect } from "react";
import { View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { cn } from "./cn";
import { BAR_CORNERS } from "./radius";

export function AnimatedBar({
  pct,
  barClassName = "bg-brand",
  trackClassName = "h-1.5 w-full bg-secondary",
}: {
  pct: number;
  barClassName?: string;
  trackClassName?: string;
}) {
  const clamped = Math.max(0, Math.min(100, pct));
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = withTiming(clamped, { duration: 240, easing: Easing.out(Easing.cubic) });
  }, [clamped, progress]);

  const style = useAnimatedStyle(() => ({ width: `${progress.value}%` }));

  return (
    <View className={cn("overflow-hidden", BAR_CORNERS, trackClassName)}>
      <Animated.View className={cn("h-full", BAR_CORNERS, barClassName)} style={style} />
    </View>
  );
}
