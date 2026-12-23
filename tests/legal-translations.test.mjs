import test from 'node:test'
import assert from 'node:assert/strict'
import { policySections } from '../src/lib/legal-policies.ts'
import { legalTranslations } from '../src/lib/legal-translations.ts'

test('policy translations cover every English section', () => {
  for (const language of ['hi', 'bn']) {
    for (const [slug, sections] of Object.entries(policySections)) {
      const translated = legalTranslations[language][slug]
      assert.equal(translated.length, sections.length, language + ':' + slug)
      assert.ok(translated.every(([heading, text]) => heading && text))
    }
  }
})
