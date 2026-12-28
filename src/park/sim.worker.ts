import { simulate } from './sim';
import type { Plan, Tree } from './layout';

addEventListener('message', (e: MessageEvent<{ id: number; plan: Plan; trees: Tree[] }>) => {
  const { id, plan, trees } = e.data;
  const history = simulate(plan, trees);
  postMessage({ id, history }, { transfer: [history.data.buffer as ArrayBuffer] });
});
