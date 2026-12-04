"use client";

import { useMemo, useState } from "react";
import { useTheme } from "@astryxdesign/core/theme";
import { Card } from "@astryxdesign/core/Card";
import { VStack } from "@astryxdesign/core/VStack";
import { HStack } from "@astryxdesign/core/HStack";
import { Heading } from "@astryxdesign/core/Heading";
import { Text } from "@astryxdesign/core/Text";
import { Token } from "@astryxdesign/core/Token";
import { Divider } from "@astryxdesign/core/Divider";
import type { OddsSnapshot } from "@/lib/enrichment";

const CHART_WIDTH = 560;
const CHART_HEIGHT = 200;
const PAD_LEFT = 38;
const PAD_RIGHT = 16;
const PAD_TOP = 16;
const PAD_BOTTOM = 26;

function formatSnapshotEvent(snap: OddsSnapshot): string {
  if (snap.eventType === "launch") return "Launch";
  if (snap.eventType === "resolve") return "Resolved";
  if (snap.tradeSide === "flip_yes" || snap.tradeSide === "flip_no") {
    return "0%-Fee Flip";
  }
  return "Live Trade";
}

function formatSnapshotTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

interface PlottedPoint {
  x: number;
  yA: number;
  yB: number;
  pctA: number;
  pctB: number;
  snapshot: OddsSnapshot;
}

export function OddsHistoryChart({
  snapshots,
  playerA,
  playerB,
  usdcSymbol,
}: {
  snapshots: OddsSnapshot[];
  playerA: string;
  playerB: string;
  usdcSymbol: string;
}) {
  const { token } = useTheme();
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

  const ordered = useMemo(
    () =>
      [...snapshots].sort(
        (a, b) => new Date(a.capturedAt).getTime() - new Date(b.capturedAt).getTime(),
      ),
    [snapshots],
  );

  const plotW = CHART_WIDTH - PAD_LEFT - PAD_RIGHT;
  const plotH = CHART_HEIGHT - PAD_TOP - PAD_BOTTOM;

  const points = useMemo<PlottedPoint[]>(() => {
    if (ordered.length === 0) return [];
    const timestamps = ordered.map((s) => new Date(s.capturedAt).getTime());
    const validTimestamps = timestamps.every((t) => Number.isFinite(t));
    const minTs = validTimestamps ? timestamps[0] : 0;
    const maxTs = validTimestamps ? timestamps[timestamps.length - 1] : 0;
    const spanMs = maxTs - minTs;

    return ordered.map((snapshot, idx) => {
      const clampedProb = Math.min(1, Math.max(0, snapshot.probA));
      const pctA = Math.round(clampedProb * 100);
      const pctB = 100 - pctA;
      let ratio: number;
      if (ordered.length === 1) {
        ratio = 0.5;
      } else if (validTimestamps && spanMs > 0) {
        ratio = (timestamps[idx] - minTs) / spanMs;
      } else {
        ratio = idx / (ordered.length - 1);
      }
      const x = PAD_LEFT + ratio * plotW;
      const yA = PAD_TOP + (1 - clampedProb) * plotH;
      const yB = PAD_TOP + clampedProb * plotH;
      return { x, yA, yB, pctA, pctB, snapshot };
    });
  }, [ordered, plotH, plotW]);

  const activeIdx =
    selectedIndex !== null && selectedIndex >= 0 && selectedIndex < points.length
      ? selectedIndex
      : points.length - 1;
  const activePoint = points[activeIdx] ?? null;

  const colorA = token("--color-data-categorical-blue") || "currentColor";
  const colorB = token("--color-data-categorical-orange") || "currentColor";
  const gridColor = token("--color-border-subtle") || "currentColor";
  const labelColor = token("--color-text-secondary") || "currentColor";
  const surfaceColor = token("--color-bg-surface") || "none";

  const pathA = points
    .map((pt, idx) => `${idx === 0 ? "M" : "L"} ${pt.x.toFixed(1)} ${pt.yA.toFixed(1)}`)
    .join(" ");
  const pathB = points
    .map((pt, idx) => `${idx === 0 ? "M" : "L"} ${pt.x.toFixed(1)} ${pt.yB.toFixed(1)}`)
    .join(" ");

  const yTicks = [100, 75, 50, 25, 0];

  return (
    <Card>
      <VStack gap={3}>
        <HStack justify="between" align="center" wrap="wrap" gap={2}>
          <Heading level={2}>Odds History</Heading>
          <Token
            label={
              ordered.length === 0
                ? "No Snapshots"
                : ordered.length === 1
                  ? "Launch Only"
                  : `${ordered.length} Snapshots`
            }
            size="sm"
            color={ordered.length >= 2 ? "blue" : "gray"}
          />
        </HStack>

        {ordered.length === 0 ? (
          <VStack gap={1}>
            <Text color="secondary">
              No verified odds snapshots recorded yet.
            </Text>
            <Text type="supporting" color="secondary">
              The live chart populates automatically once Live Trading launches and spectators
              execute Live Trades.
            </Text>
          </VStack>
        ) : (
          <VStack gap={3}>
            {activePoint ? (
              <HStack justify="between" align="center" wrap="wrap" gap={2}>
                <HStack gap={2} align="center" wrap="wrap">
                  <Token
                    label={`${playerA} ${activePoint.pctA}%`}
                    size="sm"
                    color="blue"
                  />
                  <Token
                    label={`${playerB} ${activePoint.pctB}%`}
                    size="sm"
                    color="orange"
                  />
                  <Text type="supporting" color="secondary">
                    {formatSnapshotEvent(activePoint.snapshot)} ·{" "}
                    {formatSnapshotTime(activePoint.snapshot.capturedAt)}
                  </Text>
                </HStack>
                <Text type="supporting" color="secondary">
                  Pot: ${activePoint.snapshot.potUsdc.toFixed(2)} {usdcSymbol}
                </Text>
              </HStack>
            ) : null}

            <svg
              viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
              className="w-full h-auto"
              role="img"
              aria-label={`Odds history chart for ${playerA} vs ${playerB}`}
            >
              {/* Horizontal gridlines */}
              {yTicks.map((tick) => {
                const y = PAD_TOP + (1 - tick / 100) * plotH;
                return (
                  <g key={tick}>
                    <line
                      x1={PAD_LEFT}
                      x2={CHART_WIDTH - PAD_RIGHT}
                      y1={y}
                      y2={y}
                      stroke={gridColor}
                      strokeWidth={1}
                      strokeDasharray={tick === 50 ? "4 4" : undefined}
                    />
                    <text
                      x={PAD_LEFT - 6}
                      y={y + 4}
                      textAnchor="end"
                      fill={labelColor}
                      fontSize={10}
                    >
                      {tick}%
                    </text>
                  </g>
                );
              })}

              {/* Launch-only reference lines when only 1 snapshot exists */}
              {points.length === 1 ? (
                <>
                  <line
                    x1={PAD_LEFT}
                    x2={CHART_WIDTH - PAD_RIGHT}
                    y1={points[0].yA}
                    y2={points[0].yA}
                    stroke={colorA}
                    strokeWidth={2}
                    strokeDasharray="6 4"
                  />
                  <line
                    x1={PAD_LEFT}
                    x2={CHART_WIDTH - PAD_RIGHT}
                    y1={points[0].yB}
                    y2={points[0].yB}
                    stroke={colorB}
                    strokeWidth={1.5}
                    strokeDasharray="6 4"
                  />
                </>
              ) : (
                <>
                  <path
                    d={pathB}
                    fill="none"
                    stroke={colorB}
                    strokeWidth={1.75}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path
                    d={pathA}
                    fill="none"
                    stroke={colorA}
                    strokeWidth={2.5}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </>
              )}

              {/* Interactive data points */}
              {points.map((pt, idx) => {
                const isActive = idx === activeIdx;
                return (
                  <g
                    key={`${pt.snapshot.txSignature}-${idx}`}
                    role="button"
                    tabIndex={0}
                    aria-label={`${formatSnapshotEvent(pt.snapshot)}: ${playerA} ${pt.pctA}%, ${playerB} ${pt.pctB}%`}
                    onMouseEnter={() => setSelectedIndex(idx)}
                    onFocus={() => setSelectedIndex(idx)}
                    onClick={() => setSelectedIndex(idx)}
                  >
                    <rect
                      x={pt.x - 16}
                      y={PAD_TOP}
                      width={32}
                      height={plotH}
                      fill="transparent"
                    />
                    <circle
                      cx={pt.x}
                      cy={pt.yB}
                      r={isActive ? 4 : 2.5}
                      fill={colorB}
                      stroke={surfaceColor}
                      strokeWidth={1.5}
                    />
                    <circle
                      cx={pt.x}
                      cy={pt.yA}
                      r={isActive ? 5.5 : 3.5}
                      fill={colorA}
                      stroke={surfaceColor}
                      strokeWidth={1.5}
                    />
                  </g>
                );
              })}

              {/* Start / End timestamps on X axis */}
              {points.length > 0 ? (
                <text
                  x={PAD_LEFT}
                  y={CHART_HEIGHT - 6}
                  textAnchor="start"
                  fill={labelColor}
                  fontSize={10}
                >
                  {formatSnapshotTime(points[0].snapshot.capturedAt)}
                </text>
              ) : null}
              {points.length > 1 ? (
                <text
                  x={CHART_WIDTH - PAD_RIGHT}
                  y={CHART_HEIGHT - 6}
                  textAnchor="end"
                  fill={labelColor}
                  fontSize={10}
                >
                  {formatSnapshotTime(points[points.length - 1].snapshot.capturedAt)}
                </text>
              ) : null}
            </svg>

            {ordered.length === 1 ? (
              <Text type="supporting" color="secondary">
                Launch snapshot recorded — waiting for the first Live Trade to plot price movement.
              </Text>
            ) : null}

            <Divider />

            <VStack gap={1.5}>
              {ordered
                .slice(-4)
                .reverse()
                .map((snap) => (
                  <HStack
                    key={snap.txSignature}
                    justify="between"
                    align="center"
                    wrap="wrap"
                    gap={2}
                  >
                    <Text type="supporting" color="secondary">
                      {formatSnapshotEvent(snap)} · {formatSnapshotTime(snap.capturedAt)}
                    </Text>
                    <Text type="supporting" weight="semibold">
                      {playerA} {Math.round(snap.probA * 100)}% · {playerB}{" "}
                      {100 - Math.round(snap.probA * 100)}%
                    </Text>
                  </HStack>
                ))}
            </VStack>
          </VStack>
        )}
      </VStack>
    </Card>
  );
}
