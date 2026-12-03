import assert from 'node:assert/strict'
import test from 'node:test'

import { llmsIndex, markdownCopyPath, markdownDocument, pageTitle } from '../src/lib/markdownCopy.ts'

test('a page is published as Markdown next to its HTML', () => {
  assert.equal(markdownCopyPath('/'), '/index.md')
  assert.equal(markdownCopyPath('/faq/'), '/faq.md')
  assert.equal(markdownCopyPath('/blog/beta-6/'), '/blog/beta-6.md')
  assert.equal(markdownCopyPath('/guides'), '/guides.md')
})

test('listing, author, legal and error pages have no Markdown copy', () => {
  for (const path of ['/blog/', '/blog/2/', '/blog/authors/redux/', '/privacy-policy/', '/terms-of-service/', '/404/', '/admin/']) {
    assert.equal(markdownCopyPath(path), undefined, path)
  }
})

test('the site name is taken off a page title, except when it is the whole title', () => {
  assert.equal(pageTitle('FAQ | KSP2 Redux', 'KSP2 Redux'), 'FAQ')
  assert.equal(pageTitle('KSP2 Redux', 'KSP2 Redux'), 'KSP2 Redux')
})

const page = (path, extra = {}) => ({
  url: `https://example.org${path}`,
  markdownUrl: `https://example.org${path.replace(/\/$/, '')}.md`,
  title: path,
  description: '',
  markdown: 'Text',
  ...extra,
})

test('llms.txt lists start pages, then guides, then posts with the newest first', () => {
  const index = llmsIndex(
    'Site',
    'Summary.',
    [
      page('/blog/old/', { date: '2025-01-01T00:00:00.000Z' }),
      page('/guides/install/', { description: 'How to install.' }),
      page('/blog/new/', { date: '2026-01-01T00:00:00.000Z' }),
      page('/faq/'),
    ],
    'https://example.org/llms-full.txt',
  )
  assert.match(index, /^# Site\n\n> Summary\.\n/)
  const order = ['/faq.md', '/guides/install.md', '/blog/new.md', '/blog/old.md', '/llms-full.txt'].map((url) => index.indexOf(url))
  assert.ok(order.every((position) => position > 0))
  assert.deepEqual(order, [...order].sort((a, b) => a - b))
  assert.ok(index.includes('- [/guides/install/](https://example.org/guides/install.md): How to install.'))
  assert.ok(index.includes('(2026-01-01)'))
})

test('a Markdown copy names the page it was made from', () => {
  const document = markdownDocument(page('/blog/new/', { title: 'New', description: 'About.', date: '2026-01-01T00:00:00.000Z' }))
  assert.equal(document, '# New\n\n> About.\n\nSource: https://example.org/blog/new/\nPublished: 2026-01-01\n\nText\n')
})

test('page furniture is dropped, code blocks and notes are kept', async () => {
  const { converter } = await import('../src/integrations/markdownCopies.ts')
  const markdown = converter('https://example.org').turndown(
    [
      '<h2 id="a">Run it</h2><a class="sl-anchor-link" href="#a"><span class="sr-only">Section titled “Run it”</span></a>',
      '<div class="expressive-code"><figure class="frame not-content"><figcaption class="header"></figcaption>',
      '<pre data-language="sh"><code><div class="ec-line"><div class="code">chmod +x app</div></div><div class="ec-line"><div class="code">./app</div></div></code></pre>',
      '<div class="copy"><button>Copy</button></div></figure></div>',
      '<aside aria-label="Note" class="starlight-aside"><p class="starlight-aside__title">Note</p><div><p>Keep backups.</p></div></aside>',
      '<p><a href="/download/">Download</a></p>',
    ].join(''),
  )
  assert.equal(markdown, '## Run it\n\n```sh\nchmod +x app\n./app\n```\n\n> **Note**\n> \n> Keep backups.\n\n[Download](https://example.org/download/)')
})
