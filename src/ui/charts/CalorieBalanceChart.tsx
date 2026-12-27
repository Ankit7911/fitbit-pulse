import { memo, useState } from "react";
import Animated, { FadeIn } from "react-native-reanimated";
import { Group, RoundedRect } from "@shopify/react-native-skia";
import { DATA_COLORS } from "@/lib/bands";
import { FORMATS } from "@/lib/format";
import { alpha } from "../color";
import { useTheme } from "../theme";
import { bandCenters, barWidth, linearScale, nearestIndex, ticksIn } from "./geometry";
import { ChartFigure, ChartLabel, DashedLine, GridLines, labelGutter, Pill, PlotCanvas, ScrubLayer, ScrubTick, TooltipCard, TooltipLine } from "./ChartFrame";

export type BalanceBar = {
  label: string;
  /** Calories eaten, coloured by `zone`; null draws no bar. */
  kcalIn: number | null;
  zone: "under" | "in" | "over" | null;
  /** Calories burned (grey); null draws no bar. */
  kcalOut: number | null;
};

export const ZONE_TOKEN = { under: "strain", in: "optimal", over: "warning" } as const;

const HEIGHT = 176;
const AXIS_H = 30;
const MAX_BAR = 14;

/** Seven days of calories in (coloured by zone) beside calories out (grey), with the goal dashed and tap/scrub tooltip. */
export const CalorieBalanceChart = memo(function CalorieBalanceChart({ summary, data, goal, goalLabel }: { summary: string; data: BalanceBar[]; goal: number; goalLabel: string }) {
  const { css, c } = useTheme();
  const [x, setX] = useState<number | null>(null);
  const margin = { top: 8, right: labelGutter([goalLabel], 12), bottom: 0, left: 12 };
  return (
    <Animated.View entering={FadeIn.duration(180)}>
      <ChartFigure summary={summary} height={HEIGHT}>
      {({ width, height }) => {
        const [x0, x1] = [margin.left, width - margin.right];
        const [y0, y1] = [margin.top, height - AXIS_H];
        const top = Math.max(...data.flatMap((d) => [d.kcalIn ?? 0, d.kcalOut ?? 0]), goal) || 1;
        const y = linearScale([0, top], [y1, y0]);
        const { step, centers } = bandCenters(data.length, x0, x1, 0.1);
        const bw = Math.min(barWidth(step, 0.1, MAX_BAR * 2) / 2, MAX_BAR);
        const ai = x === null ? -1 : nearestIndex(centers, x);
        const active = ai >= 0 && (data[ai].kcalIn !== null || data[ai].kcalOut !== null) ? data[ai] : null;
        const net = active && active.kcalIn !== null && active.kcalOut !== null ? Math.round(active.kcalIn - active.kcalOut) : null;
        return (
          <>
            <PlotCanvas width={width} height={height}>
              <GridLines ys={ticksIn(0, top, 5).map(y)} x0={x0} x1={x1} />
              <DashedLine x1={x0} x2={x1} y1={y(goal)} y2={y(goal)} color={c["chart-cursor"]} />
              {active && <DashedLine x1={centers[ai]} x2={centers[ai]} y1={y0} y2={y1} color={c["chart-cursor"]} />}
              {data.map((d, i) => (
                <Group key={i}>
                  {d.kcalIn !== null && d.zone && d.kcalIn > 0 && <RoundedRect x={centers[i] - bw - 1} y={y(d.kcalIn)} width={bw} height={y1 - y(d.kcalIn)} r={3} color={css(DATA_COLORS[ZONE_TOKEN[d.zone]].css)} />}
                  {d.kcalOut !== null && d.kcalOut > 0 && <RoundedRect x={centers[i] + 1} y={y(d.kcalOut)} width={bw} height={y1 - y(d.kcalOut)} r={3} color={alpha(c.foreground, 0.28)} />}
                </Group>
              ))}
            </PlotCanvas>
            {data.map((d, i) => (
              <ChartLabel key={i} x={centers[i]} y={y1 + 16} anchor="middle" w={Math.max(36, step)}>{d.label}</ChartLabel>
            ))}
            <Pill x={x1 + 4} y={y(goal)} text={goalLabel} />
            <ScrubLayer width={width} height={height} onScrub={setX} />
            <ScrubTick index={ai} />
            {active && (
              <TooltipCard
                x={centers[ai]}
                marks={[y(active.kcalIn ?? 0), y(active.kcalOut ?? 0)]}
                width={width}
                height={height}
                title={active.label}
              >
                {active.kcalIn !== null && (
                  <TooltipLine color={css(DATA_COLORS[ZONE_TOKEN[active.zone ?? "in"]].css)}>
                    {`In: ${FORMATS.grouped(active.kcalIn)} kcal`}
                  </TooltipLine>
                )}
                {active.kcalOut !== null && (
                  <TooltipLine color={c["muted-foreground"]}>
                    {`Out: ${FORMATS.grouped(Math.round(active.kcalOut))} kcal`}
                  </TooltipLine>
                )}
                {net !== null && (
                  <TooltipLine color={net <= 0 ? css(DATA_COLORS.optimal.css) : css(DATA_COLORS.warning.css)}>
                    {`Net: ${net > 0 ? "+" : "-"}${FORMATS.grouped(Math.abs(net))} kcal`}
                  </TooltipLine>
                )}
              </TooltipCard>
            )}
          </>
        );
      }}
      </ChartFigure>
    </Animated.View>
  );
});
