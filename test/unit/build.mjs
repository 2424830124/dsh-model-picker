import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { collectModules, transformModule, validateBundleSyntax } from '../../scripts/build.mjs'

const owner = [{ marker: 'first.js', from: 1, to: 2 }, { marker: 'second.js', from: 3, to: 6 }]
assert.throws(
  () => validateBundleSyntax('const first = 1\n//# module: second.js\nconst duplicate = 1; const duplicate = 2', owner),
  (error) => error instanceof SyntaxError && /Identifier 'duplicate' has already been declared/.test(error.message) && /source module second\.js/.test(error.message) && /bundle line 3/.test(error.message)
)
assert.throws(
  () => validateBundleSyntax('const { value: shared } = source\nconst shared = 1', owner),
  (error) => error instanceof SyntaxError && /Identifier 'shared' has already been declared/.test(error.message)
)
assert.throws(
  () => validateBundleSyntax('const malformed = ;', owner),
  (error) => error instanceof SyntaxError && /Invalid|Unexpected/.test(error.message) && /source module first\.js/.test(error.message)
)
assert.doesNotThrow(() => validateBundleSyntax('const text = `line one\nconst duplicate = 1`\nconst duplicate = 2', owner))
assert.doesNotThrow(() => validateBundleSyntax('{ const value = 1 }\nconst value = 2', owner))

globalThis.__buildPayload = false
assert.doesNotThrow(() => validateBundleSyntax('globalThis.__buildPayload = true', owner))
assert.equal(globalThis.__buildPayload, false)
delete globalThis.__buildPayload

const fixture = mkdtempSync(join(tmpdir(), 'dsh-model-picker-build-'))
try {
  mkdirSync(join(fixture, 'src'))
  writeFileSync(join(fixture, 'src', 'entry.js'), "import './setup.js'\nexport const ready = true\n")
  writeFileSync(join(fixture, 'src', 'setup.js'), 'globalThis.fixtureSetup = true\n')
  const modules = collectModules(join(fixture, 'src', 'entry.js'), fixture)
  assert.deepEqual(modules.map(({ file }) => file), [
    resolve(fixture, 'src/setup.js'),
    resolve(fixture, 'src/entry.js')
  ])
  assert.equal(transformModule(modules[1]).includes("import './setup.js'"), false)
  assert.match(transformModule(modules[1]), /const ready = true/)

  writeFileSync(join(fixture, 'src', 'missing.js'), "import './absent.js'\n")
  assert.throws(() => collectModules(join(fixture, 'src', 'missing.js'), fixture), /missing module .\/absent\.js imported by src\/missing\.js/)
} finally {
  rmSync(fixture, { recursive: true, force: true })
}

assert.throws(
  () => transformModule({ file: 'src/unsupported.js', source: "import data from './data.json' with { type: 'json' }\n" }),
  /unsupported import syntax/
)
assert.throws(
  () => transformModule({ file: 'src/dynamic.js', source: "const data = import('./data.js')\n" }),
  /unsupported import syntax/
)
assert.throws(
  () => transformModule({ file: 'src/default.js', source: "import data from './data.js'\n" }),
  /unsupported import syntax/
)
assert.throws(
  () => transformModule({ file: 'src/namespace.js', source: "import * as data from './data.js'\n" }),
  /unsupported import syntax/
)
assert.throws(
  () => transformModule({ file: 'src/alias.js', source: "import { value as renamed } from './data.js'\n" }),
  /aliased named imports are not supported/
)
console.log('build.mjs import handling and native syntax validation OK')
