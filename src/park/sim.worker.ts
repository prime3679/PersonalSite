import { spar } from './bout';
import { simulate } from './sim';
import type { Plan, Tree } from './layout';

addEventListener('message', (e: MessageEvent<{ id: number; plan: Plan; trees: Tree[]; bout?: [number, number] | null }>) => {
  const { id, plan, trees, bout } = e.data;
  const history = spar(plan, trees, simulate(plan, trees), bout);
  postMessage({ id, history }, { transfer: [history.data.buffer as ArrayBuffer] });
});
