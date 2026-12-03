import assert from 'node:assert/strict'
import test from 'node:test'

import { stableVersion } from '../src/lib/reduxRelease.ts'

test('a release tag gives the version without the build number', () => {
  assert.equal(stableVersion('v0.2.8.5.103184'), '0.2.8.5')
  assert.equal(stableVersion('v0.2.7.0'), '0.2.7.0')
})

test('a tag of another shape gives no version', () => {
  assert.equal(stableVersion('updater-v0.6.5.3'), undefined)
  assert.equal(stableVersion('nightly'), undefined)
})
