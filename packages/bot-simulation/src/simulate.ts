import { runSimulation } from './index.ts';

const counts = { checkmate: 0, stalemate: 0, draw: 0 };
const lengths: number[] = [];

for (const seed of [0, 1, 2, 3, 4]) {
  try {
    const { status, reason, winner, ply, finalRevision, retries } = runSimulation(seed);
    console.log(JSON.stringify({ seed, status, reason, winner, ply, finalRevision, retries }));
    counts[status]++;
    lengths.push(ply);
  } catch (error) {
    const failure = error instanceof Error && error.message === 'MAX_PLY_EXCEEDED'
      ? 'MAX_PLY_EXCEEDED' : 'SIMULATION_FAILED';
    console.error(JSON.stringify({ seed, failure }));
    process.exitCode = 1;
  }
}

console.log(JSON.stringify({
  terminal: lengths.length, ...counts,
  minPly: lengths.length ? Math.min(...lengths) : null,
  maxPly: lengths.length ? Math.max(...lengths) : null,
}));
