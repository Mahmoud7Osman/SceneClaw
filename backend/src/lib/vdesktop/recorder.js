// What the computer of a recording has, for the agents that work before it (Action Planner, Screencast Scripting Agent).
import { installedApps, appOf } from './desktop.js';
import { listMachines } from './machines.js';

// the recorder this node leads to: along the wires, else the project's only one
export function recorderAfter(project, node) {
  const seen = new Set([node.id]); let row = [node.id];
  while (row.length) {
    const next = [];
    for (const id of row) for (const e of project.edges) if (e.source === id && !seen.has(e.target)) { seen.add(e.target); next.push(e.target); }
    const found = project.nodes.find((n) => next.includes(n.id) && n.type === 'vdesktop'); if (found) return found;
    row = next;
  }
  const all = project.nodes.filter((n) => n.type === 'vdesktop'); return all.length === 1 ? all[0] : null;
}
export function recorderApps(project, node) {
  const id = recorderAfter(project, node)?.data?.machine; return installedApps((id && listMachines().find((m) => m.id === id)?.apps) || []);
}
export const describeApp = (a) => (a === 'terminal' ? 'a terminal (a real Linux shell, where commands really run)' : appOf(a).label);
// said to the agents about apps that were added to the machine: nothing is prepared for those
export const addedNote = (apps) => {
  const added = apps.filter((a) => appOf(a).extra); if (!added.length) return '';
  return `${added.map((a) => appOf(a).label).join(', ')} ${added.length > 1 ? 'were' : 'was'} added to this computer for its recordings: the recorder works in ${added.length > 1 ? 'them' : 'it'} by looking at the screen, clicking and typing, like a person who opens the program for the first time (its settings may be the defaults). Use ${added.length > 1 ? 'them' : 'it'} only if the instructions are about that, in small, visible steps.`;
};
