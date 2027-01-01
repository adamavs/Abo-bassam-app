export interface CutRequest {
  id: string;
  length: number; // cm (final cut length after adding hajib and applying deductions)
  label: string;
  pieceLabel?: string;
  aluminumType?: string;
  colorId?: string;
  colorName?: string;
  baseDimension?: number;
  hajibAdded?: number;
  effectiveDimension?: number;
  cutDetail?: string;
}

export interface PackedCut {
  id: string;
  length: number;
  label: string;
  pieceLabel?: string;
  aluminumType?: string;
  colorId?: string;
  colorName?: string;
  baseDimension?: number;
  hajibAdded?: number;
  effectiveDimension?: number;
  cutDetail?: string;
}

export interface PackedBar {
  barIndex: number;
  cuts: PackedCut[];
  usedLength: number; // sum of actual cut lengths (cm)
  kerfLoss: number; // saw blade kerf loss (cm)
  remainingLength: number; // physical remaining offcut (cm)
  utilizationPct: number; // 0..100
  reusableOffcut: number; // >= minReusableOffcut ? remainingLength : 0
  actualWaste: number; // 0 < remainingLength < minReusableOffcut ? remainingLength : 0
}

export interface CuttingPlanResult {
  barLength: number;
  kerf: number;
  minReusableOffcut: number;
  bars: PackedBar[];
  totalBars: number;
  theoreticalMinBars: number;
  ffdBarsCount: number;
  barsSaved: number;
  totalCutLength: number;
  totalKerfLoss: number;
  totalReusableOffcut: number;
  totalActualWaste: number;
  overallUtilizationPct: number;
  oversizedPieces: CutRequest[];
  usedExactBnB: boolean;
  nodesExplored: number;
}

interface InternalItem {
  req: CutRequest;
  effLen: number; // integer tenths of mm (length + kerf) * SCALE
}

const SCALE = 10; // 0.1 cm precision for exact integer arithmetic

function toScaled(cm: number): number {
  return Math.round(cm * SCALE);
}

/**
 * Standard First-Fit Decreasing (FFD) baseline for comparison and upper bound.
 */
function runFFD(items: InternalItem[], effBar: number): InternalItem[][] {
  const bins: { rem: number; items: InternalItem[] }[] = [];
  for (const item of items) {
    let placed = false;
    for (const bin of bins) {
      if (bin.rem >= item.effLen) {
        bin.items.push(item);
        bin.rem -= item.effLen;
        placed = true;
        break;
      }
    }
    if (!placed) {
      bins.push({ rem: effBar - item.effLen, items: [item] });
    }
  }
  return bins.map((b) => b.items);
}

/**
 * Best-Fit Decreasing (BFD) quick helper.
 */
function runBFD(items: InternalItem[], effBar: number): InternalItem[][] {
  const bins: { rem: number; items: InternalItem[] }[] = [];
  for (const item of items) {
    let bestIdx = -1;
    let bestRem = Number.POSITIVE_INFINITY;
    for (let i = 0; i < bins.length; i++) {
      const remAfter = bins[i].rem - item.effLen;
      if (remAfter >= 0 && remAfter < bestRem) {
        bestRem = remAfter;
        bestIdx = i;
      }
    }
    if (bestIdx >= 0) {
      bins[bestIdx].items.push(item);
      bins[bestIdx].rem -= item.effLen;
    } else {
      bins.push({ rem: effBar - item.effLen, items: [item] });
    }
  }
  return bins.map((b) => b.items);
}

/**
 * Exact Branch-and-Bound 1D Bin Packing with symmetry breaking & duplicate-remaining pruning.
 * Capped at `maxNodes` (~35,000) to guarantee instant responsiveness without freezing the UI.
 */
function runBranchAndBound(
  sortedItems: InternalItem[],
  effBar: number,
  initialBestBins: InternalItem[][],
  lowerBound: number,
  maxNodes = 35000
): { bins: InternalItem[][]; nodes: number; improved: boolean } {
  let bestCount = initialBestBins.length;
  let bestAssignment: number[] | null = null;
  let nodes = 0;

  if (bestCount <= lowerBound || sortedItems.length <= 1) {
    return { bins: initialBestBins, nodes: 0, improved: false };
  }

  const n = sortedItems.length;
  // Suffix sums of effective lengths for instant lower-bound pruning
  const suffixSum = new Array<number>(n + 1).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    suffixSum[i] = suffixSum[i + 1] + sortedItems[i].effLen;
  }

  const binRem = new Array<number>(bestCount).fill(effBar);
  const currentAssignment = new Array<number>(n).fill(-1);

  function dfs(idx: number, binsUsed: number): boolean {
    if (nodes >= maxNodes) return false;
    nodes++;

    if (idx === n) {
      if (binsUsed < bestCount) {
        bestCount = binsUsed;
        bestAssignment = currentAssignment.slice();
        return bestCount <= lowerBound;
      }
      return false;
    }

    // Fast continuous lower bound: remaining capacity across existing bins + remaining items
    let totalUsedArea = 0;
    for (let b = 0; b < binsUsed; b++) {
      totalUsedArea += effBar - binRem[b];
    }
    const minTotalBins = Math.ceil((totalUsedArea + suffixSum[idx]) / effBar);
    if (minTotalBins >= bestCount) {
      return false;
    }

    const item = sortedItems[idx];

    // Symmetry breaking for identical consecutive item lengths:
    // enforce non-decreasing bin index to avoid identical permutations
    let startBin = 0;
    if (idx > 0 && sortedItems[idx].effLen === sortedItems[idx - 1].effLen) {
      startBin = currentAssignment[idx - 1];
    }

    // Track already-tried remaining capacities to prune symmetric bins
    const seenRem = new Set<number>();

    // Try placing in existing open bins (prefer tighter fit first to find optimum fast)
    const candidateBins: number[] = [];
    for (let b = startBin; b < binsUsed; b++) {
      const rem = binRem[b];
      if (rem >= item.effLen && !seenRem.has(rem)) {
        seenRem.add(rem);
        candidateBins.push(b);
      }
    }
    // Sort candidates by tightest fit (smallest remaining capacity first)
    candidateBins.sort((a, b) => binRem[a] - binRem[b]);

    for (const b of candidateBins) {
      binRem[b] -= item.effLen;
      currentAssignment[idx] = b;
      if (dfs(idx + 1, binsUsed)) return true;
      binRem[b] += item.effLen;
    }

    // Try opening one new bin if it can still beat bestCount
    if (binsUsed + 1 < bestCount) {
      const newBin = binsUsed;
      binRem[newBin] = effBar - item.effLen;
      currentAssignment[idx] = newBin;
      if (dfs(idx + 1, binsUsed + 1)) return true;
      binRem[newBin] = effBar;
    }

    return false;
  }

  dfs(0, 0);

  if (!bestAssignment) {
    return { bins: initialBestBins, nodes, improved: false };
  }

  const assignment: number[] = bestAssignment;
  const resultBins: InternalItem[][] = Array.from({ length: bestCount }, () => []);
  for (let i = 0; i < n; i++) {
    resultBins[assignment[i]].push(sortedItems[i]);
  }
  return { bins: resultBins, nodes, improved: true };
}

/**
 * Exact / Bounded Max-Fill Subset-Sum to find a subset of `pool` whose sum of effLen
 * is as close to `capacity` as possible without exceeding it.
 */
function findMaxFillSubset(pool: InternalItem[], capacity: number): number[] {
  const n = pool.length;
  if (n === 0) return [];

  // For reasonable capacity & item count, run fast meet-in-the-middle / DP over reachable sums
  // With barLength=600cm and SCALE=10, capacity ~= 6010, so DP array is tiny & super fast!
  if (capacity <= 25000 && n <= 200) {
    // dp[s] = index of item that achieved sum s (-1 if unreachable, -2 for 0)
    const dp = new Int32Array(capacity + 1).fill(-1);
    const prev = new Int32Array(capacity + 1).fill(-1);
    dp[0] = -2;
    let maxReach = 0;

    for (let i = 0; i < n; i++) {
      const w = pool[i].effLen;
      if (w > capacity) continue;
      const upper = Math.min(capacity, maxReach + w);
      for (let s = upper; s >= w; s--) {
        if (dp[s] === -1 && dp[s - w] !== -1) {
          dp[s] = i;
          prev[s] = s - w;
          if (s > maxReach) maxReach = s;
        }
      }
      if (maxReach === capacity) break;
    }

    // Reconstruct indices
    const chosen: number[] = [];
    let cur = maxReach;
    while (cur > 0) {
      const idx = dp[cur];
      if (idx < 0) break;
      chosen.push(idx);
      cur = prev[cur];
    }
    return chosen;
  }

  // Fallback greedy for huge capacities
  const chosen: number[] = [];
  let rem = capacity;
  for (let i = 0; i < n; i++) {
    if (pool[i].effLen <= rem) {
      chosen.push(i);
      rem -= pool[i].effLen;
    }
  }
  return chosen;
}

/**
 * Check if `items` can be packed into at most `maxBins` bins (fast FFD/BFD + small B&B check).
 */
function canPackInto(items: InternalItem[], effBar: number, maxBins: number): InternalItem[][] | null {
  if (items.length === 0) return [];
  if (maxBins <= 0) return null;

  const total = items.reduce((s, it) => s + it.effLen, 0);
  if (Math.ceil(total / effBar) > maxBins) return null;

  const sorted = [...items].sort((a, b) => b.effLen - a.effLen);
  const ffd = runFFD(sorted, effBar);
  if (ffd.length <= maxBins) return ffd;

  const bfd = runBFD(sorted, effBar);
  if (bfd.length <= maxBins) return bfd;

  // Quick bounded Branch-and-Bound check (small budget 5,000 nodes)
  const bnb = runBranchAndBound(sorted, effBar, bfd, maxBins, 5000);
  if (bnb.bins.length <= maxBins) return bnb.bins;
  return null;
}

/**
 * Stage 3: Max-Fill Subset-Sum Consolidation.
 * Packs the first (K - 1) bars as tightly as possible WITHOUT increasing the optimal bar count K,
 * so that all remaining slack concentrates into the final bar as a single long reusable offcut (>= 50 cm).
 */
function consolidateMaxFill(
  optimalBins: InternalItem[][],
  effBar: number
): InternalItem[][] {
  const k = optimalBins.length;
  if (k <= 1) return optimalBins;

  // Flatten all items sorted descending
  let remaining = optimalBins.flat().sort((a, b) => b.effLen - a.effLen);
  const packed: InternalItem[][] = [];

  for (let step = 0; step < k - 1; step++) {
    const binsLeftAfterThis = k - 1 - step;
    const chosenIndices = findMaxFillSubset(remaining, effBar);
    if (chosenIndices.length === 0) break;

    const chosenSet = new Set(chosenIndices);
    const nextRemaining = remaining.filter((_, idx) => !chosenSet.has(idx));

    // Verify that remaining items can STILL fit in `binsLeftAfterThis` bars
    const feasible = canPackInto(nextRemaining, effBar, binsLeftAfterThis);
    if (feasible) {
      packed.push(chosenIndices.map((idx) => remaining[idx]));
      remaining = nextRemaining;
      if (remaining.length === 0) break;
    } else {
      // Cannot take greedy max-fill without adding a bar; stop consolidation here
      // and append the verified optimal packing for the remainder
      const currentRest = canPackInto(remaining, effBar, binsLeftAfterThis + 1);
      if (currentRest) {
        packed.push(...currentRest);
        remaining = [];
      } else {
        return optimalBins;
      }
      break;
    }
  }

  if (remaining.length > 0) {
    packed.push(remaining);
  }

  if (packed.length > k) {
    return optimalBins;
  }

  // Verify the consolidated solution improves or preserves the largest offcut
  const maxRemOf = (bins: InternalItem[][]) =>
    Math.max(
      0,
      ...bins.map((bin) => effBar - bin.reduce((sum, it) => sum + it.effLen, 0))
    );

  const chosenBins = maxRemOf(packed) >= maxRemOf(optimalBins) ? packed : optimalBins;

  // Sort bars from fullest to sparsest so the big reusable offcut is cleanly on the last bar
  return [...chosenBins].sort((a, b) => {
    const sumA = a.reduce((s, it) => s + it.effLen, 0);
    const sumB = b.reduce((s, it) => s + it.effLen, 0);
    return sumB - sumA;
  });
}

/**
 * Main 1D Cutting-Stock Optimization Entrypoint.
 * 1. Filters & reports oversized pieces immediately (non-freezing).
 * 2. Computes theoretical lower bound K = ceil(sum / barLength).
 * 3. Runs FFD baseline + Exact Branch-and-Bound (max ~35,000 nodes) to minimize bar count.
 * 4. Runs Max-Fill Subset-Sum to consolidate leftover into reusable offcut (>= minReusableOffcut).
 */
export function optimizeCuttingStock(
  requests: CutRequest[],
  barLength: number,
  kerf: number,
  minReusableOffcut: number
): CuttingPlanResult {
  const safeBarLength = Math.max(10, barLength);
  const safeKerf = Math.max(0, kerf);
  const safeMinOffcut = Math.max(0, minReusableOffcut);

  const oversizedPieces: CutRequest[] = [];
  const validRequests: CutRequest[] = [];

  for (const req of requests) {
    if (!Number.isFinite(req.length) || req.length <= 0) continue;
    if (req.length > safeBarLength + 1e-6) {
      oversizedPieces.push(req);
    } else {
      validRequests.push(req);
    }
  }

  if (validRequests.length === 0) {
    return {
      barLength: safeBarLength,
      kerf: safeKerf,
      minReusableOffcut: safeMinOffcut,
      bars: [],
      totalBars: 0,
      theoreticalMinBars: 0,
      ffdBarsCount: 0,
      barsSaved: 0,
      totalCutLength: 0,
      totalKerfLoss: 0,
      totalReusableOffcut: 0,
      totalActualWaste: 0,
      overallUtilizationPct: 0,
      oversizedPieces,
      usedExactBnB: false,
      nodesExplored: 0,
    };
  }

  const effBar = toScaled(safeBarLength + safeKerf);
  const items: InternalItem[] = validRequests
    .map((req) => ({
      req,
      effLen: toScaled(req.length + safeKerf),
    }))
    .sort((a, b) => b.effLen - a.effLen);

  const totalEff = items.reduce((s, it) => s + it.effLen, 0);
  const theoreticalMinBars = Math.max(1, Math.ceil(totalEff / effBar));

  // Baseline FFD
  const ffdBins = runFFD(items, effBar);
  const ffdBarsCount = ffdBins.length;

  // Also check BFD as starting incumbent for Branch-and-Bound
  const bfdBins = runBFD(items, effBar);
  const incumbent = bfdBins.length < ffdBins.length ? bfdBins : ffdBins;

  // Stage 2: Exact Branch-and-Bound (35,000 node budget)
  const bnb = runBranchAndBound(items, effBar, incumbent, theoreticalMinBars, 35000);

  // Stage 3: Max-Fill Subset-Sum Consolidation
  const consolidated = consolidateMaxFill(bnb.bins, effBar);

  // Convert to detailed PackedBar objects
  let totalCutLength = 0;
  let totalKerfLoss = 0;
  let totalReusableOffcut = 0;
  let totalActualWaste = 0;

  const bars: PackedBar[] = consolidated.map((binItems, idx) => {
    // Sort cuts inside bar descending for clean shop-floor cutting order
    const sortedCuts = [...binItems].sort((a, b) => b.req.length - a.req.length);
    const usedLength = Number(
      sortedCuts.reduce((s, it) => s + it.req.length, 0).toFixed(2)
    );
    const minKerf = Math.max(0, sortedCuts.length - 1) * safeKerf;
    // If there is remaining offcut after the last cut, account for the separating cut kerf too
    const rawSpaceAfterCuts = Math.max(0, safeBarLength - usedLength - minKerf);
    const extraCutKerf = rawSpaceAfterCuts > safeKerf ? safeKerf : rawSpaceAfterCuts;
    const kerfLoss = Number((minKerf + extraCutKerf).toFixed(2));
    const remainingLength = Number(
      Math.max(0, safeBarLength - usedLength - kerfLoss).toFixed(2)
    );
    const utilizationPct = Number(
      Math.min(100, (usedLength / safeBarLength) * 100).toFixed(1)
    );
    const reusableOffcut =
      remainingLength >= safeMinOffcut ? remainingLength : 0;
    const actualWaste =
      remainingLength > 0 && remainingLength < safeMinOffcut ? remainingLength : 0;

    totalCutLength += usedLength;
    totalKerfLoss += kerfLoss;
    totalReusableOffcut += reusableOffcut;
    totalActualWaste += actualWaste;

    return {
      barIndex: idx + 1,
      cuts: sortedCuts.map((it) => ({
        id: it.req.id,
        length: Number(it.req.length.toFixed(2)),
        label: it.req.label,
        pieceLabel: it.req.pieceLabel,
        aluminumType: it.req.aluminumType,
        colorId: it.req.colorId,
        colorName: it.req.colorName,
        baseDimension: it.req.baseDimension,
        hajibAdded: it.req.hajibAdded,
        effectiveDimension: it.req.effectiveDimension,
        cutDetail: it.req.cutDetail,
      })),
      usedLength,
      kerfLoss,
      remainingLength,
      utilizationPct,
      reusableOffcut,
      actualWaste,
    };
  });

  const totalBarCapacity = bars.length * safeBarLength;
  const overallUtilizationPct =
    totalBarCapacity > 0
      ? Number(((totalCutLength / totalBarCapacity) * 100).toFixed(1))
      : 0;

  return {
    barLength: safeBarLength,
    kerf: safeKerf,
    minReusableOffcut: safeMinOffcut,
    bars,
    totalBars: bars.length,
    theoreticalMinBars,
    ffdBarsCount,
    barsSaved: Math.max(0, ffdBarsCount - bars.length),
    totalCutLength: Number(totalCutLength.toFixed(2)),
    totalKerfLoss: Number(totalKerfLoss.toFixed(2)),
    totalReusableOffcut: Number(totalReusableOffcut.toFixed(2)),
    totalActualWaste: Number(totalActualWaste.toFixed(2)),
    overallUtilizationPct,
    oversizedPieces,
    usedExactBnB: bnb.improved || bnb.nodes > 0,
    nodesExplored: bnb.nodes,
  };
}
