/** Cloud tasks survive network outages: transient network error detection */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';

const TEST_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'muse-net-'));
process.env.MUSE_DATA_DIR = TEST_DATA;
test.after(() => fs.rmSync(TEST_DATA, { recursive: true, force: true }));
const { isTransientNetworkError } = await import('../src/providers/sagemaker.ts');

test('offline / DNS / reset errors are transient', () => {
  for (const e of [
    Object.assign(new Error('read EADDRNOTAVAIL'), { code: 'EADDRNOTAVAIL' }),
    Object.assign(new Error('getaddrinfo ENOTFOUND s3.us-west-2.amazonaws.com'), { code: 'ENOTFOUND' }),
    { name: 'TimeoutError', message: 'Connection timed out after 5000 ms' },
    { message: 'socket hang up' },
    { name: 'Error', message: 'x', cause: { code: 'ECONNRESET' } },
  ])
    assert.equal(isTransientNetworkError(e), true, JSON.stringify(e));
});

test('real AWS errors are not transient', () => {
  for (const e of [
    { name: 'AccessDenied', message: 'Access Denied', $metadata: { httpStatusCode: 403 } },
    { name: 'NoSuchBucket', message: 'The specified bucket does not exist' },
    new Error('Cloud inference failed: CUDA out of memory'),
  ])
    assert.equal(isTransientNetworkError(e), false, JSON.stringify(e));
});
