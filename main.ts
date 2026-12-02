import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const FILLED = 1, EMPTY = 2;

function lineSolver(max) {
  const f = new Uint8Array((max + 1) ** 2);
  const b = new Uint8Array(f.length);
  const edges = new Uint8Array(f.length);
  const prefix = new Int16Array(max + 1);
  const cover = new Int16Array(max + 1);
  const out = new Uint8Array(max);
  const filled = new Int32Array(4), empty = new Int32Array(4);
  const canFill = new Int32Array(4), canEmpty = new Int32Array(4);
  const forward = new Int32Array(max + 1);
  const skips = new Int32Array(max + 1), blocks = new Int32Array(max + 1);
  function readWord(words, start) {
    const word = start >>> 5, shift = start & 31;
    return shift ? (words[word] >>> shift) | (words[word + 1] << (32 - shift)) : words[word];
  }
  function mark(words, start, mask) {
    const word = start >>> 5, shift = start & 31;
    words[word] |= mask << shift;
    if (shift) words[word + 1] |= mask >>> (32 - shift);
  }
  function solveBits(line, n, lengths, offsets, slack) {
    filled.fill(0);
    empty.fill(0);
    canFill.fill(0);
    canEmpty.fill(0);
    for (let i = 0; i < n; i++) {
      if (line[i] === FILLED) filled[i >>> 5] |= 1 << (i & 31);
      if (line[i] === EMPTY) empty[i >>> 5] |= 1 << (i & 31);
    }
    const k = lengths.length, lastBit = 1 << slack;
    const spaceMask = lastBit - 1, mask = spaceMask | lastBit;
    let start = 1;
    for (let j = 0; j <= k; j++) {
      const offset = offsets[j], len = lengths[j], sep = j + 1 < k;
      let skip = spaceMask & ~readWord(filled, offset);
      skips[j] = skip;
      // Double the distance each step through runs of legal skip edges.
      for (let d = 1; d <= slack && skip; d <<= 1) {
        start |= (start & skip) << d;
        skip &= skip >>> d;
      }
      forward[j] = start;
      if (j === k) break;
      let blocked = 0;
      for (let i = 0; i < len; i++) blocked |= readWord(empty, offset + i);
      if (sep) blocked |= readWord(filled, offset + len);
      blocks[j] = mask & ~blocked;
      start &= blocks[j];
      if (!start) return null;
    }
    if (!(start & lastBit)) return null;
    let finish = lastBit;
    for (let j = k; j >= 0; j--) {
      const offset = offsets[j];
      if (j < k) {
        finish &= blocks[j];
        const placements = finish & forward[j], len = lengths[j];
        if (placements) {
          for (let i = 0; i < len; i++) mark(canFill, offset + i, placements);
          if (j + 1 < k) mark(canEmpty, offset + len, placements);
        }
      }
      const skip = skips[j];
      let runs = skip;
      // Keep the original suffix seeds while extending them left.
      for (let d = 1; d <= slack && runs; d <<= 1) {
        finish |= (finish >>> d) & runs;
        runs &= runs >>> d;
      }
      mark(canEmpty, offset, forward[j] & skip & (finish >>> 1));
    }
    for (let i = 0; i < n; i++) {
      const bit = 1 << (i & 31), word = i >>> 5;
      out[i] = canFill[word] & bit ? (canEmpty[word] & bit ? 0 : FILLED) : EMPTY;
    }
    return out;
  }
  // State (j, s) uses j blocks and s extra spaces. A block edge
  // consumes its cells and, except for the last block, one separator.
  return function solve(line, n, lengths, offsets) {
    const k = lengths.length, slack = n - offsets[k], stride = slack + 1;
    if (slack < 0) return null;
    if (slack <= 30 && n <= 96) return solveBits(line, n, lengths, offsets, slack);
    for (let i = 0; i < n; i++) prefix[i + 1] = prefix[i] + (line[i] === EMPTY);
    f[0] = 1;
    for (let j = 0; j <= k; j++) {
      const row = j * stride, start = offsets[j], len = lengths[j];
      const sep = j + 1 < k;
      for (let s = 0; s <= slack; s++) {
        const idx = row + s, pos = start + s, end = pos + len;
        const skip = s < slack && line[pos] !== FILLED;
        const block = j < k && prefix[pos] === prefix[end] && (!sep || line[end] !== FILLED);
        edges[idx] = skip | (block << 1);
        if (j || s) {
          f[idx] = (s && (edges[idx - 1] & 1) ? f[idx - 1] : 0) |
            (j && (edges[idx - stride] & 2) ? f[idx - stride] : 0);
        }
      }
    }
    const last = k * stride + slack;
    if (!f[last]) return null;
    out.fill(0, 0, n);
    cover.fill(0, 0, n + 1);
    b[last] = 1;
    for (let j = k; j >= 0; j--) {
      const row = j * stride, start = offsets[j], len = lengths[j];
      for (let s = slack; s >= 0; s--) {
        const idx = row + s, pos = start + s;
        if (idx === last) continue;
        const skip = (edges[idx] & 1) && b[idx + 1];
        const block = (edges[idx] & 2) && b[idx + stride];
        b[idx] = skip | block;
        if (!f[idx]) continue;
        if (skip) out[pos] = EMPTY;
        if (block) {
          cover[pos]++;
          cover[pos + len]--;
          if (j + 1 < k) out[pos + len] = EMPTY;
        }
      }
    }
    for (let i = 0, active = 0; i < n; i++) {
      active += cover[i];
      if (active) out[i] = out[i] ? 0 : FILLED;
    }
    return out;
  };
}

function solvePuzzle(puzzle, budget, alternate) {
  const { w, h, clues } = puzzle, size = w * h, count = w + h;
  const grid = new Uint8Array(size), best = grid.slice(), first = grid.slice();
  const priority = new Int16Array(size);
  const trail = new Uint16Array(size), common = new Uint16Array(size);
  const row = new Uint8Array(size), col = new Uint8Array(size);
  const queue = new Uint8Array(count), dirty = new Uint8Array(count);
  const buf = new Uint8Array(Math.max(w, h)), solve = lineSolver(buf.length);
  const lines = clues.map((lengths, id) => {
    const horizontal = id < h, n = horizontal ? w : h;
    const cells = new Uint16Array(n), offsets = [0];
    for (let j = 0; j < lengths.length; j++) {
      offsets.push(offsets[j] + lengths[j] + (j + 1 < lengths.length));
    }
    for (let i = 0; i < n; i++) {
      const cell = horizontal ? id * w + i : i * w + id - h;
      cells[i] = cell;
      (horizontal ? row : col)[cell] = id;
    }
    return { cells, lengths, offsets, cost: n + (lengths.length + 1) * (n - offsets.at(-1) + 1) };
  });
  let head = 0, tail = 0, depth = 0, bestDepth = 0, work = 0;
  function enqueue(id) {
    if (!dirty[id]) {
      dirty[id] = 1;
      queue[tail++ % count] = id;
    }
  }
  function assign(cell, value) {
    grid[cell] = value;
    trail[depth++] = cell;
    enqueue(row[cell]);
    enqueue(col[cell]);
  }
  function undo(mark) {
    while (depth > mark) grid[trail[--depth]] = 0;
  }
  // Positive means consistent, zero means contradiction, negative means budget exhausted.
  function propagate() {
    let status = 1;
    work += 32;
    if (work > budget) status = -1;
    while (status === 1 && head < tail) {
      const id = queue[head++ % count];
      dirty[id] = 0;
      const { cells, lengths, offsets, cost } = lines[id];
      const n = cells.length;
      work += cost;
      if (work > budget) {
        status = -1;
        break;
      }
      let unknown = 0;
      for (let i = 0; i < n; i++) {
        buf[i] = grid[cells[i]];
        unknown += buf[i] === 0;
      }
      if (!unknown) {
        let j = 0, run = 0;
        for (let i = 0; i <= n; i++) {
          if (i < n && buf[i] === FILLED) run++;
          else if (run) {
            if (run !== lengths[j++]) status = 0;
            run = 0;
          }
        }
        if (j !== lengths.length) status = 0;
        if (!status) break;
        continue;
      }
      const out = solve(buf, n, lengths, offsets);
      if (!out) {
        status = 0;
        break;
      }
      for (let i = 0; i < n; i++) {
        if (!buf[i] && out[i]) {
          const cell = cells[i];
          grid[cell] = out[i];
          trail[depth++] = cell;
          enqueue(id < h ? col[cell] : row[cell]);
        }
      }
    }
    work = Math.min(work, budget);
    while (head < tail) dirty[queue[head++ % count]] = 0;
    head = tail = 0;
    if (status === 1 && depth > bestDepth) {
      bestDepth = depth;
      best.set(grid);
    }
    return status;
  }
  function trial(cell, value) {
    assign(cell, value);
    return propagate();
  }
  const threshold = alternate ? 30 : 35;
  const beliefPriority = alternate ? 250 : 130;
  const beliefWeight = alternate ? 17 : 13;
  const rowMessage = new Float64Array(size), colMessage = new Float64Array(size);
  const belief = new Float64Array(size), ranking = new Float64Array(size);
  const max = Math.max(w, h);
  const forward = new Float64Array((max + 1) ** 2), backward = forward.slice();
  const blockWeight = forward.slice(), skipWeight = forward.slice();
  const products = new Float64Array(max + 1), excluded = new Uint8Array(max + 1);
  const fillWeight = new Float64Array(max), blankWeight = new Float64Array(max);
  const cover = new Float64Array(max + 1);
  const estimateGrid = grid.slice();

  // Pass weighted line marginals between rows and columns. These estimates
  // rank guesses only. All deductions still come from exact propagation.
  function estimate(iterations, reset) {
    if (reset) {
      rowMessage.fill(0.5);
      colMessage.fill(0.5);
    }
    estimateGrid.set(grid);
    for (let pass = 0; pass < iterations; pass++) {
      for (let id = 0; id < count; id++) {
        const { cells, lengths, offsets, cost } = lines[id];
        const n = cells.length, k = lengths.length;
        const slack = n - offsets[k], stride = slack + 1;
        const incoming = id < h ? colMessage : rowMessage;
        const outgoing = id < h ? rowMessage : colMessage;
        work += cost * 2;
        if (work >= budget) {
          work = budget;
          return false;
        }
        products[0] = 1;
        for (let i = 0; i < n; i++) {
          const value = grid[cells[i]], p = incoming[cells[i]];
          fillWeight[i] = value ? 1 : p;
          blankWeight[i] = value === FILLED ? 0 : value ? 1 : 1 - p;
          excluded[i + 1] = excluded[i] + (value === EMPTY);
          products[i + 1] = products[i] * fillWeight[i];
        }

        const last = k * stride + slack;
        forward[0] = 1;
        for (let j = 0; j <= k; j++) {
          for (let s = 0; s <= slack; s++) {
            const idx = j * stride + s, pos = offsets[j] + s;
            const end = pos + lengths[j];
            skipWeight[idx] = s < slack ? blankWeight[pos] : 0;
            blockWeight[idx] = j < k && excluded[pos] === excluded[end]
              ? products[end] / products[pos] * (j + 1 < k ? blankWeight[end] : 1) : 0;
            if (idx) {
              forward[idx] = (s ? forward[idx - 1] * skipWeight[idx - 1] : 0) +
                (j ? forward[idx - stride] * blockWeight[idx - stride] : 0);
            }
          }
        }
        const total = forward[last];
        if (!total) continue;
        cover.fill(0, 0, n + 1);
        backward[last] = 1;
        for (let j = k; j >= 0; j--) {
          for (let s = slack; s >= 0; s--) {
            const idx = j * stride + s;
            if (idx === last) continue;
            const withBlock = j < k ? backward[idx + stride] * blockWeight[idx] : 0;
            backward[idx] = withBlock + (s < slack ? backward[idx + 1] * skipWeight[idx] : 0);
            if (withBlock) {
              const pos = offsets[j] + s, p = forward[idx] * withBlock / total;
              cover[pos] += p;
              cover[pos + lengths[j]] -= p;
            }
          }
        }

        let sum = 0;
        for (let i = 0; i < n; i++) {
          sum += cover[i];
          const cell = cells[i];
          if (grid[cell]) continue;
          const p = incoming[cell], marginal = Math.max(0, Math.min(1, sum));
          // Remove the incoming cell weight before sending the line's message.
          const oddsNumerator = marginal * (1 - p);
          const message = oddsNumerator / (oddsNumerator + (1 - marginal) * p);
          outgoing[cell] = 0.35 * outgoing[cell] + 0.65 * Math.max(0.015, Math.min(0.985, message));
        }
      }
    }
    for (let cell = 0; cell < size; cell++) {
      const r = rowMessage[cell], c = colMessage[cell];
      belief[cell] = r * c / (r * c + (1 - r) * (1 - c));
    }
    return true;
  }
  const candidates = [];
  function probe(level) {
    if (size > 2500) {
      let changed = 0;
      if (level) for (let c = 0; c < size; c++) changed += grid[c] !== estimateGrid[c];
      if (!level || changed >= threshold) {
        const reset = !level || changed >= threshold * 3;
        if (!estimate(!level ? 14 : reset ? 6 : 4, reset)) return -1;
      }
      for (let c = 0; c < size; c++) {
        const confidence = Math.abs(belief[c] - .5);
        ranking[c] = priority[c] + confidence * beliefPriority;
      }
    }
    let choice, score, start;
    do {
      start = depth;
      choice = -1;
      score = -1;
      candidates.length = 0;
      if (level && size > 2500) {
        const limit = alternate ? 7 : 16;
        // Keep a short list at each depth. Equal priorities retain row-major order.
        for (let cell = 0; cell < size; cell++) {
          if (grid[cell]) continue;
          let i = candidates.length;
          if (i === limit) {
            if (ranking[cell] <= ranking[candidates[limit - 1]]) continue;
            i--;
          }
          while (i > 0 && ranking[cell] > ranking[candidates[i - 1]]) {
            candidates[i] = candidates[i - 1];
            i--;
          }
          candidates[i] = cell;
        }
      } else {
        for (let i = 0; i < size; i++) {
          const cell = alternate ? size - 1 - i : i;
          if (!grid[cell]) candidates.push(cell);
        }
      }
      work = Math.min(work + size, budget);
      if (work === budget) return -1;
      for (const cell of candidates) {
        if (grid[cell]) continue;
        const mark = depth;
        const filled = trial(cell, FILLED), a = depth - mark;
        if (filled === 1 && depth === size) return size;
        if (filled < 0) return -1;
        if (filled) first.set(grid);
        undo(mark);
        const empty = trial(cell, EMPTY), b = depth - mark;
        if (empty === 1 && depth === size) return size;
        if (empty < 0) return -1;
        if (!filled) {
          if (!empty) return -2;
          continue;
        }
        if (!empty) {
          undo(mark);
          const status = trial(cell, FILLED);
          if (status !== 1) return status || -2;
          if (depth === size) return size;
          continue;
        }
        let shared = 0;
        for (let i = mark; i < depth; i++) {
          const c = trail[i];
          if (grid[c] === first[c]) common[shared++] = c;
        }
        undo(mark);
        if (shared) {
          for (let i = 0; i < shared; i++) assign(common[i], first[common[i]]);
          const status = propagate();
          if (status !== 1) return status || -2;
          if (depth === size) return size;
        }
        const impact = alternate ? a + b + Math.min(a, b) * 4 : a + b + Math.min(a, b);
        priority[cell] = impact;
        const strength = size > 2500
          ? Math.log2(impact + 1) + Math.abs(belief[cell] - .5) * beliefWeight
          : impact;
        if (strength > score) {
          score = strength;
          choice = cell;
        }
      }
    } while (depth !== start && depth < size);
    return depth === size ? size : choice;
  }
  // Each frame records the fixed point before the guess and its next branch.
  function search() {
    const frames = [];
    for (;;) {
      const cell = probe(frames.length);
      if (cell === size || cell === -1) return;
      if (cell >= 0) {
        const first = size > 2500 ? (belief[cell] > .5 ? FILLED : EMPTY) : alternate ? EMPTY : FILLED;
        frames.push({ cell, mark: depth, next: 0, first });
      }
      let advanced = false;
      while (frames.length && !advanced) {
        const frame = frames.at(-1);
        undo(frame.mark);
        if (frame.next === 2) {
          frames.pop();
          continue;
        }
        const value = frame.next ? 3 - frame.first : frame.first;
        frame.next++;
        const status = trial(frame.cell, value);
        if (status < 0 || (status && depth === size)) return;
        advanced = status === 1;
      }
      if (!advanced) return;
    }
  }
  for (let id = 0; id < count; id++) enqueue(id);
  if (propagate() === 1 && depth < size) search();
  return { grid: best, work, depth: bestDepth };
}

function main() {
  const input = process.env.MAKEFUN_INPUT_DIR ?? '/input';
  const output = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  const puzzles = readdirSync(input, { withFileTypes: true }).filter(item => item.isDirectory()).map(item => item.name).sort().map(id => {
    const lines = readFileSync(join(input, id, 'puzzle.txt'), 'utf8').trim().split('\n');
    const [w, h] = lines[0].trim().split(/\s+/).map(Number);
    const clues = lines.slice(1, 1 + w + h).map(line => line.trim().split(/\s+/).map(Number).filter(Boolean));
    return { id, w, h, clues };
  }).sort((a, b) => a.w * a.h - b.w * b.h);
  let remaining = 1_800_000_000;
  for (let i = 0; i < puzzles.length; i++) {
    const { id, w, h } = puzzles[i];
    const large = w * h > 2500;
    const limit = large ? 265_000_000 : w * h * 70_000 + 2_000_000;
    const budget = Math.min(limit, Math.floor(remaining / (puzzles.length - i)));
    const primary = solvePuzzle(puzzles[i], Math.floor(budget * (large ? 0.65 : 0.58)), false);
    let grid = primary.grid;
    remaining -= primary.work;
    if (primary.depth < w * h && primary.work < budget) {
      const retry = solvePuzzle(puzzles[i], budget - primary.work, true);
      remaining -= retry.work;
      if (retry.depth > primary.depth) grid = retry.grid;
    }
    let answer = '';
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) answer += grid[y * w + x] === FILLED ? '#' : '.';
      answer += '\n';
    }
    mkdirSync(join(output, id), { recursive: true });
    writeFileSync(join(output, id, 'solution.txt'), answer);
  }
}

main();
