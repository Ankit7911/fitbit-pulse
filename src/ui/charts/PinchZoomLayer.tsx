import { useCallback, useMemo, useRef } from "react";
import { View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { runOnJS } from "react-native-reanimated";
import { MIN_ZOOM_SPAN_MS, panWindow, pinchWindow, type TimeWindow } from "./hrZoom";

type Props = {
  width: number;
  height: number;
  x0: number;
  x1: number;
  viewStart: number;
  viewEnd: number;
  boundsStart: number;
  boundsEnd: number;
  isZoomed: boolean;
  minSpanMs?: number;
  onZoom: (w: TimeWindow | null, anchor: number) => void;
  onScrub: (x: number | null, anchor: number) => void;
  onTap: (x: number, anchor: number) => void;
  onReset: () => void;
};

/**
 * Shared two-finger pinch-to-zoom + pan + scrub touch layer for intraday charts (HR & Stress):
 * - Two-finger pinch zooms smoothly around the focal timestamp
 * - One-finger horizontal drag pans when zoomed in
 * - Long-press + drag scrubs the reading tooltip
 * - Single tap pins/unpins a reading; double-tap resets zoom
 */
export function PinchZoomLayer({
  width,
  height,
  x0,
  x1,
  viewStart,
  viewEnd,
  boundsStart,
  boundsEnd,
  isZoomed,
  minSpanMs = MIN_ZOOM_SPAN_MS,
  onZoom,
  onScrub,
  onTap,
  onReset,
}: Props) {
  const pinchStartRef = useRef<{ view: TimeWindow; focalX: number } | null>(null);
  const panStartRef = useRef<TimeWindow | null>(null);

  const beginPinch = useCallback(
    (focalX: number) => {
      pinchStartRef.current = { view: { start: viewStart, end: viewEnd }, focalX };
    },
    [viewStart, viewEnd],
  );

  const updatePinch = useCallback(
    (scale: number, focalX: number) => {
      const start = pinchStartRef.current;
      if (!start) return;
      const next = pinchWindow(
        start.view,
        { x0, x1 },
        focalX || start.focalX,
        scale,
        { start: boundsStart, end: boundsEnd },
        minSpanMs,
      );
      onZoom(next, boundsStart);
    },
    [x0, x1, boundsStart, boundsEnd, minSpanMs, onZoom],
  );

  const beginPan = useCallback(() => {
    panStartRef.current = { start: viewStart, end: viewEnd };
  }, [viewStart, viewEnd]);

  const updatePan = useCallback(
    (dx: number) => {
      const start = panStartRef.current;
      if (!start) return;
      const next = panWindow(start, { x0, x1 }, dx, { start: boundsStart, end: boundsEnd });
      onZoom(next, boundsStart);
    },
    [x0, x1, boundsStart, boundsEnd, onZoom],
  );

  const gesture = useMemo(
    () =>
      Gesture.Race(
        Gesture.Pinch()
          .onStart((e) => {
            runOnJS(beginPinch)(e.focalX);
          })
          .onUpdate((e) => {
            runOnJS(updatePinch)(e.scale, e.focalX);
          })
          .onFinalize(() => {
            pinchStartRef.current = null;
          }),
        Gesture.Exclusive(
          Gesture.Tap()
            .numberOfTaps(2)
            .maxDuration(300)
            .onEnd((_e, ok) => {
              if (ok) runOnJS(onReset)();
            }),
          Gesture.Tap()
            .maxDuration(300)
            .onEnd((e, ok) => {
              if (ok) runOnJS(onTap)(e.x, boundsStart);
            }),
        ),
        Gesture.Pan()
          .activateAfterLongPress(200)
          .maxPointers(1)
          .onStart((e) => {
            runOnJS(onScrub)(e.x, boundsStart);
          })
          .onUpdate((e) => {
            runOnJS(onScrub)(e.x, boundsStart);
          })
          .onFinalize((_e, success) => {
            if (success) runOnJS(onScrub)(null, boundsStart);
          }),
        Gesture.Pan()
          .enabled(isZoomed)
          .activeOffsetX([-10, 10])
          .failOffsetY([-14, 14])
          .maxPointers(1)
          .onStart(() => {
            runOnJS(beginPan)();
          })
          .onUpdate((e) => {
            runOnJS(updatePan)(e.translationX);
          })
          .onFinalize(() => {
            panStartRef.current = null;
          }),
      ),
    [beginPinch, updatePinch, beginPan, updatePan, isZoomed, onScrub, onTap, onReset, boundsStart],
  );

  return (
    <GestureDetector gesture={gesture}>
      <View style={{ position: "absolute", left: 0, top: 0, width, height }} />
    </GestureDetector>
  );
}
