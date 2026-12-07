import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isProjectScoped } from '../src/lib/pageScope.ts';

test('studio settings and nested deployment pages never show a selected project', () => {
  for (const route of [
    '/settings',
    '/settings/',
    '/settings/deployments',
    '/settings/deploy/image',
    '/settings/deploy/video',
    '/settings/deploy/music',
    '/deployments',
    '/deployments/image',
    '/deployments/video',
    '/deployments/music',
  ]) {
    assert.equal(isProjectScoped(route), false, route);
  }
});
test('project management and login are global pages', () => {
  for (const route of ['/projects', '/projects/', '/login']) assert.equal(isProjectScoped(route), false, route);
});
test('creation and collection pages retain the project context they operate on', () => {
  for (const route of [
    '/',
    '/image',
    '/video',
    '/music',
    '/wizard',
    '/chat',
    '/chat/session-1',
    '/workflows',
    '/workflows/flow-1',
    '/works',
    '/works/pick',
    '/library',
    '/tasks',
  ]) {
    assert.equal(isProjectScoped(route), true, route);
  }
});
test('global scope is determined by the complete route segment', () => {
  assert.equal(isProjectScoped('/settings-notes'), true);
  assert.equal(isProjectScoped('/projects-preview'), true);
});
