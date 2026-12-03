import assert from 'node:assert/strict'
import test from 'node:test'

import { changelogHtml } from '../src/lib/reduxReleases.ts'

test('release notes lose their title and introduction and move one heading level down', () => {
  const notes = '<h1 id="snapshot">Snapshot 26w47a</h1><p>This snapshot fixes bugs.</p><h2 id="fixes">Bug Fixes</h2><h3>Flight</h3><ul><li>Fixed: A thing</li></ul>'
  assert.equal(changelogHtml(notes), '<h3 id="fixes">Bug Fixes</h3><h4>Flight</h4><ul><li>Fixed: A thing</li></ul>')
})

test('release notes without sections keep everything but the title', () => {
  assert.equal(changelogHtml('<h1>Hotfix</h1>\n<ul><li>Fixed: A thing</li></ul>'), '<ul><li>Fixed: A thing</li></ul>')
  assert.equal(changelogHtml('<p>Fixes the launcher.</p>'), '<p>Fixes the launcher.</p>')
})
