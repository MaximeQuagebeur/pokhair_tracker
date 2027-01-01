import { runJob, type LabJob } from './engine';

self.onmessage = (event: MessageEvent<{ jobs: LabJob[] }>) => {
  self.postMessage({ results: event.data.jobs.map(runJob) });
};
