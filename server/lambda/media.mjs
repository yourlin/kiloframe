// Media Lambda entry (media/Dockerfile). Handlers "server/lambda/media.ingest" and "server/lambda/media.ops"; the code
// is server/src/media-lambda.ts, loaded through tsx as the API image runs src/index.ts.
import { register } from 'tsx/esm/api';

register();
const m = await import('../src/media-lambda.ts');
export const ingest = m.ingest;
export const ops = m.ops;
