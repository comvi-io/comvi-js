/**
 * A backtracking regular-expression engine that COUNTS its work, for the linear-matching gate
 * of the generated route patterns (review R2b, B1). It runs the regex the router compiled
 * (`re.source`, `re.flags`) with the semantics of a backtracking engine like V8's (the same
 * priority order of alternatives and quantifiers), so a pattern whose split is ambiguous costs
 * here what it costs there: exponential where the engine is exponential. No timing.
 *
 * The subset the routers emit: literals and `\`-escapes, `.`, classes (`[^/]`, `[dD]`,
 * ranges), groups `(…)` `(?:…)` `(?=…)` `(?!…)`, `|`, `* + ? {n,m}` (greedy or lazy), `^ $`,
 * the `i` flag. Anything else throws, so a new construct is never silently miscounted.
 */

type Node =
  | { k: "char"; test: (c: string) => boolean }
  | { k: "seq"; items: Node[] }
  | { k: "alt"; options: Node[] }
  | { k: "look"; negate: boolean; body: Node }
  | { k: "rep"; min: number; max: number; greedy: boolean; body: Node }
  | { k: "start" }
  | { k: "end" };

function parse(source: string, ignoreCase: boolean): Node {
  let i = 0;
  const fold = (c: string) => (ignoreCase ? c.toLowerCase() : c);
  const literal = (c: string): Node => {
    const f = fold(c);
    return { k: "char", test: (x) => fold(x) === f };
  };
  const escapeClass = (c: string): ((x: string) => boolean) | undefined =>
    c === "d"
      ? (x) => x >= "0" && x <= "9"
      : c === "w"
        ? (x) => /\w/.test(x)
        : c === "s"
          ? (x) => /\s/.test(x)
          : undefined;
  const lineTerminator = (x: string) => x === "\n" || x === "\r" || x === " " || x === " ";
  function cls(): Node {
    i++; // [
    const negate = source[i] === "^";
    if (negate) i++;
    const tests: ((x: string) => boolean)[] = [];
    let first = true;
    while (source[i] !== "]" || first) {
      first = false;
      let c = source[i++]!;
      if (c === undefined) throw new Error("unterminated class in " + source);
      if (c === "\\") {
        const e = source[i++]!;
        const t = escapeClass(e);
        if (t) {
          tests.push(t);
          continue;
        }
        c = e;
      }
      if (source[i] === "-" && source[i + 1] !== "]") {
        i++;
        let hi = source[i++]!;
        if (hi === "\\") hi = source[i++]!;
        const lo = c;
        tests.push((x) => {
          const y = fold(x);
          return (y >= lo && y <= hi) || (x >= lo && x <= hi);
        });
      } else {
        const f = fold(c);
        tests.push((x) => fold(x) === f);
      }
    }
    i++; // ]
    return { k: "char", test: (x) => tests.some((t) => t(x)) !== negate };
  }
  function atom(): Node {
    const c = source[i]!;
    if (c === "(") {
      i++;
      let look: Node["k"] | undefined;
      let negate = false;
      if (source[i] === "?") {
        const kind = source[i + 1];
        if (kind === ":") i += 2;
        else if (kind === "=" || kind === "!") {
          look = "look";
          negate = kind === "!";
          i += 2;
        } else throw new Error(`unsupported group (?${kind} in ${source}`);
      }
      const body = alternation();
      if (source[i] !== ")") throw new Error("unbalanced group in " + source);
      i++;
      return look ? { k: "look", negate, body } : body;
    }
    if (c === "[") return cls();
    if (c === ".") {
      i++;
      return { k: "char", test: (x) => !lineTerminator(x) };
    }
    if (c === "^") {
      i++;
      return { k: "start" };
    }
    if (c === "$") {
      i++;
      return { k: "end" };
    }
    if (c === "\\") {
      const e = source[i + 1]!;
      i += 2;
      const t = escapeClass(e);
      if (t) return { k: "char", test: t };
      if (/[a-zA-Z0-9]/.test(e)) throw new Error(`unsupported escape \\${e} in ${source}`);
      return literal(e);
    }
    if ("*+?{".includes(c)) throw new Error("nothing to repeat in " + source);
    i++;
    return literal(c);
  }
  function quantified(): Node {
    let node = atom();
    for (;;) {
      const c = source[i];
      let min: number, max: number;
      if (c === "*") [min, max] = [0, Infinity];
      else if (c === "+") [min, max] = [1, Infinity];
      else if (c === "?") [min, max] = [0, 1];
      else if (c === "{") {
        const m = /^\{(\d+)(,(\d*))?\}/.exec(source.slice(i));
        if (!m) throw new Error("bad quantifier in " + source);
        min = +m[1]!;
        max = m[2] ? (m[3] ? +m[3] : Infinity) : min;
        i += m[0].length - 1;
      } else return node;
      i++;
      const greedy = source[i] !== "?";
      if (!greedy) i++;
      node = { k: "rep", min, max, greedy, body: node };
    }
  }
  function sequence(): Node {
    const items: Node[] = [];
    while (i < source.length && source[i] !== "|" && source[i] !== ")") items.push(quantified());
    return { k: "seq", items };
  }
  function alternation(): Node {
    const options = [sequence()];
    while (source[i] === "|") {
      i++;
      options.push(sequence());
    }
    return options.length === 1 ? options[0]! : { k: "alt", options };
  }
  const node = alternation();
  if (i !== source.length) throw new Error("trailing input in " + source);
  return node;
}

/** One instruction of the backtracking machine (Thompson's construction, run depth-first). */
type Op =
  | { o: "char"; test: (c: string) => boolean }
  | { o: "split"; first: number; second: number }
  | { o: "jmp"; to: number }
  | { o: "start" }
  | { o: "end" }
  | { o: "look"; negate: boolean; program: Op[] }
  | { o: "mark"; reg: number }
  | { o: "progress"; reg: number }
  | { o: "match" };

function compile(node: Node): { program: Op[]; regs: number } {
  let regs = 0;
  const emit = (n: Node, out: Op[]) => {
    switch (n.k) {
      case "char":
        out.push({ o: "char", test: n.test });
        return;
      case "start":
      case "end":
        out.push({ o: n.k });
        return;
      case "seq":
        for (const item of n.items) emit(item, out);
        return;
      case "alt": {
        const jumps: { o: "jmp"; to: number }[] = [];
        n.options.forEach((option, k) => {
          if (k < n.options.length - 1) {
            const split = { o: "split" as const, first: out.length + 1, second: 0 };
            out.push(split);
            emit(option, out);
            const j = { o: "jmp" as const, to: 0 };
            jumps.push(j);
            out.push(j);
            split.second = out.length;
          } else emit(option, out);
        });
        for (const j of jumps) j.to = out.length;
        return;
      }
      case "look": {
        const program: Op[] = [];
        emit(n.body, program);
        program.push({ o: "match" });
        out.push({ o: "look", negate: n.negate, program });
        return;
      }
      case "rep": {
        for (let k = 0; k < n.min; k++) emit(n.body, out);
        if (n.max === Infinity) {
          // An iteration that matched nothing ends the loop (ECMAScript RepeatMatcher).
          const reg = regs++;
          const loop = out.length;
          const split = { o: "split" as const, first: 0, second: 0 };
          out.push(split);
          const body = out.length;
          out.push({ o: "mark", reg });
          emit(n.body, out);
          out.push({ o: "progress", reg });
          out.push({ o: "jmp", to: loop });
          const exit = out.length;
          [split.first, split.second] = n.greedy ? [body, exit] : [exit, body];
        } else {
          const splits: { o: "split"; first: number; second: number }[] = [];
          for (let k = n.min; k < n.max; k++) {
            const split = { o: "split" as const, first: 0, second: 0 };
            splits.push(split);
            out.push(split);
            const body = out.length;
            emit(n.body, out);
            (split as { body?: number }).body = body;
          }
          const exit = out.length;
          for (const s of splits) {
            const body = (s as { body?: number }).body!;
            [s.first, s.second] = n.greedy ? [body, exit] : [exit, body];
          }
        }
        return;
      }
    }
  };
  const program: Op[] = [];
  emit(node, program);
  program.push({ o: "match" });
  return { program, regs };
}

/** Work counter shared by a run, lookaheads included. */
interface Work {
  steps: number;
  /** the run gives up past this many steps (reported as `capped`) */
  limit: number;
}

function run(program: Op[], regs: number, input: string, at: number, work: Work): number {
  if (work.steps > work.limit) return -1;
  // An explicit stack of (pc, position, loop registers): no recursion depth per character.
  const stack: [number, number, number[]][] = [[0, at, new Array(regs).fill(-1)]];
  while (stack.length) {
    let [pc, pos, reg] = stack.pop()!;
    for (;;) {
      if (++work.steps > work.limit) return -1;
      const op = program[pc]!;
      if (op.o === "match") return pos;
      if (op.o === "char") {
        if (pos < input.length && op.test(input[pos]!)) {
          pos++;
          pc++;
          continue;
        }
        break;
      }
      if (op.o === "split") {
        stack.push([op.second, pos, reg.slice()]);
        pc = op.first;
        continue;
      }
      if (op.o === "jmp") {
        pc = op.to;
        continue;
      }
      if (op.o === "start") {
        if (pos !== 0) break;
        pc++;
        continue;
      }
      if (op.o === "end") {
        if (pos !== input.length) break;
        pc++;
        continue;
      }
      if (op.o === "mark") {
        reg = reg.slice();
        reg[op.reg] = pos;
        pc++;
        continue;
      }
      if (op.o === "progress") {
        if (reg[op.reg] === pos) break;
        pc++;
        continue;
      }
      // look: its own run from here; it never backtracks into the rest (ECMAScript)
      const found = run(op.program, regs, input, pos, work) >= 0;
      if (found === op.negate) break;
      pc++;
    }
  }
  return -1;
}

/** A compiled pattern that counts its work. */
export interface CountingRegExp {
  /**
   * Whether `input` matches, and the steps the backtracking engine took to decide; past
   * `limit` steps the run stops undecided (`capped`), so an exponential pattern is cheap to
   * catch.
   */
  test(input: string, limit?: number): { matched: boolean; steps: number; capped: boolean };
}

export function countingRegExp(re: RegExp): CountingRegExp {
  if (/[gmsuyvd]/.test(re.flags)) throw new Error("unsupported flags " + re.flags);
  const { program, regs } = compile(parse(re.source, re.flags.includes("i")));
  return {
    test(input, limit = Infinity) {
      const work: Work = { steps: 0, limit };
      // Unanchored search, as RegExp.prototype.test: every start position in turn.
      for (let at = 0; at <= input.length; at++) {
        if (run(program, regs, input, at, work) >= 0)
          return { matched: true, steps: work.steps, capped: false };
        if (work.steps > limit) return { matched: false, steps: work.steps, capped: true };
      }
      return { matched: false, steps: work.steps, capped: false };
    },
  };
}

/** A compiled record of a vue-router table: what {@link linearWork} runs. */
export interface RoutePattern {
  /** the router's major, the pattern's source and flags */
  id: string;
  version: string;
  re: RegExp;
  keys: readonly { name: string; repeatable: boolean }[];
  /** the record's path for these parameters (the router's own stringify), if it builds one */
  build(params: Record<string, string | string[]>): string | undefined;
}

/** The shape of `createRouterMatcher(...)` of vue-router 4 and 5 that this module reads. */
interface Matcher {
  getRoutes(): readonly {
    re: RegExp;
    keys: readonly { name: string; repeatable: boolean }[];
    record: { name?: unknown };
  }[];
  resolve(location: { name: unknown; params: object }, current: never): { path: string };
}

/** Every record of a vue-router matcher, as a {@link RoutePattern}. */
export function routePatterns(version: string, matcher: unknown, start: unknown): RoutePattern[] {
  const m = matcher as Matcher;
  return m.getRoutes().map((record) => ({
    id: `${version} ${record.re.source} ${record.re.flags}`,
    version,
    re: record.re,
    keys: record.keys,
    build: (params) => {
      try {
        return m.resolve({ name: record.record.name, params }, start as never).path;
      } catch {
        return undefined;
      }
    },
  }));
}

/**
 * Linear matching (review R2b, B1): a request is matched against every record of the table,
 * so a pattern whose work grows faster than the path holds a server for one request. Each
 * pattern runs on hostile paths built from its own record (every parameter of size `n`: a
 * long segment, or `n` segments; plain, `%2F` runs, locale codes in other cases), each
 * ended four ways that make a match fail late (an empty last segment `//`, an empty inner
 * segment, a trailing slash, `//a`), and counted by the backtracking engine above: every run
 * within `perChar` steps per character, and doubling the path at most `growth` times the
 * work. Named case: a line terminator in the path (`.` does not match one) makes Nuxt's own
 * `(.*)*` exponential (`lineTerminatorNamed`); no HTTP request carries one (Node's parser
 * rejects CR/LF in the target; other bytes arrive percent-encoded, or latin1-decoded, never
 * U+2028), and every OTHER pattern must stay linear on it.
 */
export function linearWork(
  patterns: Iterable<RoutePattern>,
  sizes: readonly number[],
  { perChar = 20, growth = 2.2 } = {},
) {
  const report = {
    patterns: 0,
    runs: 0,
    /** unprefixed root catch-alls: a repeated parameter that keeps a locale prefix out */
    rootTails: 0,
    lineTerminatorNamed: 0,
    maxPerChar: 0,
    failures: [] as string[],
  };
  const fail = (what: string) => {
    if (report.failures.length < 12) report.failures.push(what);
  };
  for (const p of patterns) {
    report.patterns++;
    if (p.keys.some((k) => k.repeatable) && p.re.source.includes("(?!(?:")) report.rootTails++;
    const counter = countingRegExp(p.re);
    const inputs = (n: number): string[] => {
      const build = (scalar: string, list: (i: number) => string) =>
        p.build(
          Object.fromEntries(
            p.keys.map((k) => [
              k.name,
              k.repeatable ? Array.from({ length: n }, (_, i) => list(i)) : scalar,
            ]),
          ),
        );
      const bases = [
        build("a".repeat(n), () => "a"),
        build("a/".repeat(n), () => "a/"),
        build("a".repeat(n), (i) => ["a", "De", "EN", "x"][i % 4]!),
      ].filter((b): b is string => b !== undefined);
      return bases.flatMap((b) => [b + "//", b.replace(/\/([^/]*)$/, "//$1"), b + "/", b + "//a"]);
    };
    let previous: number[] | undefined;
    sizes.forEach((n, index) => {
      const steps = inputs(n).map((input) => {
        report.runs++;
        const run = counter.test(input, perChar * (input.length + 1));
        report.maxPerChar = Math.max(report.maxPerChar, run.steps / (input.length + 1));
        if (run.capped || run.matched !== p.re.test(input))
          fail(
            `${p.version} ${p.re}: ${run.capped ? `over ${perChar} steps per character` : "the counter disagrees with the engine"} at ${JSON.stringify(input.slice(0, 80))}… (${input.length} characters)`,
          );
        return run.steps;
      });
      if (previous && n === 2 * sizes[index - 1]!)
        steps.forEach((s, i) => {
          if (s > growth * previous![i]!)
            fail(`${p.version} ${p.re}: ${previous![i]} → ${s} steps when the path doubles`);
        });
      previous = steps;
    });
    // Named case: a line terminator.
    for (const input of inputs(sizes[0]!).map((b) => b + "\n")) {
      const run = counter.test(input, perChar * (input.length + 1));
      if (run.capped && p.re.source.includes("(?:.*)")) report.lineTerminatorNamed++;
      else if (run.capped) fail(`${p.version} ${p.re}: over the bound with a line terminator`);
    }
  }
  return report;
}
