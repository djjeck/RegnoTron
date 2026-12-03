/**
 * A state query's answers, kept until the state changes (MegaBotTron1999's bot-os.md D227, its
 * docs/plugin-guide.md rules 2.5 to 2.7).
 *
 * The shell hands a query the live state, never a copy, and copies the answer for its caller. The
 * state changes only by its reducer, which returns a new object for a change and the same one for
 * none, and never changes the state it is handed (the shell's `foldLog` relies on that too, D224);
 * and a query never changes it either. So an answer derived from a state holds for as long as that
 * very object is the state: each is kept by the state's identity (a `WeakMap`, so that a state
 * replaced is let go with its answers) and the query's input, and worked out again only for a new
 * state or another input. A caller asking the same answer many times a minute (a reach, per
 * player, from several nodes) then pays its walk once per change of the state.
 */

/** The most answers kept for one state, of one query: past it, those kept are dropped. */
export const KEPT_MAX = 256;

/**
 * `run`, its answers kept by the state they were asked of and the input (as JSON: a field left
 * `undefined` is one not given): asked again of the same state with the same input, the answer
 * kept is returned, not worked out again. `run` must be pure: its answer depends on the state and
 * the input alone (not on the time), and it changes neither.
 */
export function keptByState<S extends object, I, R>(
  run: (state: S, input: I) => R,
  max = KEPT_MAX
): (state: S, input: I) => R {
  const kept = new WeakMap<S, Map<string, R>>();
  return (state, input) => {
    let answers = kept.get(state);
    if (answers === undefined) {
      answers = new Map();
      kept.set(state, answers);
    }
    const key = JSON.stringify(input ?? null);
    if (answers.has(key)) return answers.get(key) as R;
    const answer = run(state, input);
    if (answers.size >= max) answers.clear();
    answers.set(key, answer);
    return answer;
  };
}
