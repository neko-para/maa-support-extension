import { createJiti } from 'jiti'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import * as fs from 'node:fs/promises'
import * as os from 'node:os'
import * as path from 'node:path'
import test, { type TestContext } from 'node:test'
import { fileURLToPath } from 'node:url'

import type { TestCliOptions } from '../src/cli-args.ts'
import type { FullConfig } from '../src/types/config.ts'
import { assertPublicResult } from './assertions.ts'

const { collectTests, loadConfig, loadTestCases, parseCliArgs, runTestDetailed } = await createJiti(
  import.meta.url,
  { fsCache: false }
).import<typeof import('../src/index.ts')>('../src/index.ts')

const toolsRoot = fileURLToPath(new URL('..', import.meta.url))
const cliSource = fileURLToPath(new URL('../src/cli.ts', import.meta.url))
const filesSource = new URL('../src/test/files.ts', import.meta.url).href
const entry = `
  import { createJiti } from 'jiti';
  const { runCli, runCliFromArgs } = await createJiti(import.meta.url, { fsCache: false }).import(process.env.MAA_CLI_TEST_SOURCE);
  process.chdir(process.env.MAA_CLI_TEST_ROOT);
  const args = JSON.parse(process.env.MAA_CLI_TEST_ARGS);
  process.exitCode = process.env.MAA_CLI_TEST_DIRECT_OPTIONS
    ? (await runCli('test', args[0] ?? 'maatools.config.mts', JSON.parse(process.env.MAA_CLI_TEST_DIRECT_OPTIONS)) ? 0 : 1)
    : await runCliFromArgs(args);
`

async function fixture(t: TestContext): Promise<string> {
  const root = await fs.realpath(
    await fs.mkdtemp(path.join(os.tmpdir(), 'maa-pr92-cli-machine-test-'))
  )
  t.after(() => fs.rm(root, { recursive: true, force: true }))
  return root
}

function run(root: string, args: string[], directOptions?: TestCliOptions) {
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', entry], {
    cwd: toolsRoot,
    env: {
      ...process.env,
      MAA_CLI_TEST_SOURCE: cliSource,
      MAA_CLI_TEST_ROOT: root,
      MAA_CLI_TEST_ARGS: JSON.stringify(args),
      MAA_CLI_TEST_DIRECT_OPTIONS: directOptions ? JSON.stringify(directOptions) : ''
    },
    encoding: 'utf8',
    maxBuffer: 8 * 1024 * 1024,
    timeout: 20000
  })
  assert.ifError(child.error)
  assert.notEqual(child.status, null, child.stderr)
  return child
}

function payloadOf(child: ReturnType<typeof run>) {
  assert.notEqual(child.stdout.trim(), '', child.stderr)
  let payload: ReturnType<typeof JSON.parse>
  try {
    payload = JSON.parse(child.stdout)
  } catch (error) {
    assert.fail(
      `stdout 不是一个完整 JSON：${child.stdout}\nstderr：${child.stderr}\n${String(error)}`
    )
  }
  assertPublicResult(payload)
  return payload
}

function assertError(child: ReturnType<typeof run>, errorCode: string) {
  const payload = payloadOf(child)
  assert.notEqual(child.status, 0)
  assert.equal(payload.status, 'error')
  assert.equal(payload.errorCode, errorCode)
  assert.ok(typeof payload.reason === 'string' && payload.reason.length > 0)
  assert.equal(Object.hasOwn(payload, 'casesWithoutSource'), false)
  assert.ok(Array.isArray(payload.files))
  assert.ok(Number.isFinite(payload.durationMs) && payload.durationMs >= 0)
  return payload
}

function testFileContent(count = 1) {
  return JSON.stringify({
    configs: { name: 'same display name', controller: 'Desktop', resource: 'Local' },
    cases: Array.from({ length: count }, (_, index) => ({ image: `${index}.png`, hits: ['A'] }))
  })
}

test('人类列表和 JSON 清单均从加载配置前把 console/stdout 日志转到 stderr', async t => {
  const root = await fixture(t)
  await fs.writeFile(path.join(root, 'dependency.mjs'), `console.info('DEPENDENCY_INFO');`)
  await fs.writeFile(
    path.join(root, 'custom.mts'),
    `
    import './dependency.mjs';
    console.log('CONFIG_LOG');
    console.info('CONFIG_INFO');
    console.debug('CONFIG_DEBUG');
    console.dir({ marker: 'CONFIG_DIR' });
    console.table([{ marker: 'CONFIG_TABLE' }]);
    process.stdout.write('CONFIG_DIRECT_WRITE\\n');
    export default { interfacePath: 'unused', test: { cases: [] } };
  `
  )
  for (const flags of [['--list'], ['--list', '--json']]) {
    const child = run(root, ['test', ...flags, 'custom.mts'])
    assert.equal(child.status, 0, child.stderr)
    if (flags.includes('--json')) {
      assert.deepEqual(payloadOf(child), { files: [] })
    } else {
      assert.equal(child.stdout, '没有收集到测试文件或用例。\n共 0 个文件，0 条用例。\n')
    }
    for (const marker of [
      'DEPENDENCY_INFO',
      'CONFIG_LOG',
      'CONFIG_INFO',
      'CONFIG_DEBUG',
      'CONFIG_DIR',
      'CONFIG_TABLE',
      'CONFIG_DIRECT_WRITE'
    ]) {
      assert.ok(child.stderr.includes(marker), `${marker} 没出现在 stderr`)
      assert.ok(!child.stdout.includes(marker))
    }
  }
})

test('list 从实际配置收集，并记录配置顶层加载的好文件和坏文件，不扫描其他目录', async t => {
  const root = await fixture(t)
  await fs.mkdir(path.join(root, 'selected'))
  await fs.mkdir(path.join(root, 'tests'))
  const selected = path.join(root, 'selected', 'custom_name.json')
  const broken = path.join(root, 'selected', 'broken.json')
  await fs.writeFile(selected, testFileContent())
  await fs.writeFile(broken, '{ broken')
  await fs.writeFile(path.join(root, 'tests', 'test_unselected.json'), testFileContent())
  await fs.writeFile(
    path.join(root, 'custom.mts'),
    `
    import { loadTestCases } from ${JSON.stringify(filesSource)};
    const chosen = await loadTestCases(${JSON.stringify(selected)});
    await loadTestCases(${JSON.stringify(broken)});
    export default { cwd: ${JSON.stringify(root)}, interfacePath: 'unused', test: { cases: [chosen] } };
  `
  )
  const child = run(root, ['test', '--list', '--json', 'custom.mts'])
  assert.equal(child.status, 0, child.stderr)
  const payload = payloadOf(child)
  assert.deepEqual(
    payload.files.map((file: { file: string }) => file.file).sort(),
    [broken, selected].sort()
  )
  assert.ok(payload.files.find((file: { file: string }) => file.file === broken).error)
  assert.equal(
    payload.files.find((file: { file: string }) => file.file === selected).cases[0].index,
    0
  )
})

test('人类列表与 JSON 清单同源，保留筛选后的原始下标和配置 mode，并列出坏文件', async t => {
  const root = await fixture(t)
  const selected = path.join(root, 'selected.json')
  const broken = path.join(root, 'broken.json')
  const content = JSON.parse(testFileContent(3))
  content.cases[0].name = '第一条'
  await fs.writeFile(selected, JSON.stringify(content))
  await fs.writeFile(broken, '{ invalid')
  await fs.writeFile(
    path.join(root, 'maatools.config.mts'),
    `
    import { loadTestCases } from ${JSON.stringify(filesSource)};
    const cfg = {
      cwd: ${JSON.stringify(root)}, mode: 'stdio', interfacePath: 'unused',
      test: { cases: async () => {
        if (cfg.mode !== 'stdio') throw new Error('收集不能因显示格式改变配置 mode');
        const selected = await loadTestCases(${JSON.stringify(selected)});
        await loadTestCases(${JSON.stringify(broken)});
        return [{ ...selected, cases: [selected.cases[2], selected.cases[0]] }];
      } }
    };
    export default cfg;
  `
  )
  const human = run(root, ['test', '--list'])
  const json = run(root, ['test', '--list', '--json'])
  assert.equal(human.status, 0, human.stderr)
  assert.equal(json.status, 0, json.stderr)
  const collection = payloadOf(json)
  assert.deepEqual(
    collection.files
      .find((file: { file: string }) => file.file === selected)
      .cases.map((item: { index: number }) => item.index)
      .sort(),
    [0, 2]
  )
  assert.ok(human.stdout.includes('selected.json\n'))
  assert.ok(human.stdout.includes('  [0] 第一条 (0.png)\n'))
  assert.ok(human.stdout.includes('  [2] 2.png\n'))
  assert.ok(!human.stdout.includes('[1]'))
  assert.ok(human.stdout.includes('broken.json\n  错误：JSON 解析失败'))
  assert.ok(human.stdout.endsWith('共 2 个文件，2 条用例，1 个文件有错误。\n'))
  assert.ok(!human.stderr.includes('共 2 个文件'))
  assert.equal((await fs.readdir(root)).includes('debug'), false)
})

test('单 --list 的配置和参数错误只给人话，收集错误也不输出 JSON', async t => {
  const root = await fixture(t)
  await fs.writeFile(
    path.join(root, 'throw.mts'),
    `console.log('BEFORE_THROW'); throw new Error('CONFIG_BOOM');`
  )
  await fs.writeFile(
    path.join(root, 'missing-test.mts'),
    `export default { interfacePath: 'unused' };`
  )
  for (const [args, status] of [
    [['test', '--list', 'missing.mts'], 1],
    [['test', '--list', 'throw.mts'], 1]
  ] as const) {
    const child = run(root, [...args])
    assert.equal(child.status, status, child.stderr)
    assert.equal(child.stdout, '')
    assert.ok(child.stderr.length > 0)
  }
  const failed = run(root, ['test', '--list', 'missing-test.mts'])
  assert.equal(failed.status, 1)
  assert.match(failed.stdout, /共 0 个文件，0 条用例/)
  assert.match(failed.stderr, /收集失败：配置中缺少 test/)
  assert.ok(!failed.stdout.includes('schemaVersion'))
})

test('runCli 直接调用也允许 list+json，并拒绝 list+case 和 jsonl 混用', async t => {
  const root = await fixture(t)
  await fs.writeFile(
    path.join(root, 'maatools.config.mts'),
    `export default { interfacePath: 'unused', test: { cases: [] } };`
  )
  const human = run(root, [], { list: true })
  assert.equal(human.status, 0, human.stderr)
  assert.match(human.stdout, /没有收集到测试文件或用例/)
  const json = run(root, [], { list: true, json: true })
  assert.equal(json.status, 0, json.stderr)
  assert.deepEqual(payloadOf(json), { files: [] })
  for (const options of [
    { json: true, jsonl: true },
    { list: true, jsonl: true }
  ]) {
    const child = run(root, [], options)
    assert.equal(child.status, 1)
    const frame = payloadOf(child)
    assert.equal(frame.type, 'run-result')
    assert.equal(frame.result.errorCode, 'invalid-cli-arguments')
  }
  const invalidHuman = run(root, [], { list: true, files: ['a.json'], caseIndices: [0] })
  assert.equal(invalidHuman.status, 1)
  assert.equal(invalidHuman.stdout, '')
  assert.match(invalidHuman.stderr, /--list 不支持 --case/)
  assertError(
    run(root, [], { list: true, json: true, files: ['a.json'], caseIndices: [0] }),
    'invalid-cli-arguments'
  )
})

test('配置读取负例走公共接口，JSON 入口保留配置缺失、抛错和非法对象的完整错误', async t => {
  const root = await fixture(t)
  await fs.writeFile(
    path.join(root, 'throwing.mts'),
    `console.info('BEFORE_THROW'); throw new Error('CONFIG_BOOM');`
  )
  await fs.writeFile(path.join(root, 'invalid.mts'), 'export default 17;')
  t.mock.method(console, 'log', () => {})
  t.mock.method(console, 'info', () => {})
  assert.equal(await loadConfig(path.join(root, 'missing.mts')), null)
  assert.equal(await loadConfig(path.join(root, 'throwing.mts')), null)
  assert.equal(await loadConfig(path.join(root, 'invalid.mts')), 17)

  assertError(run(root, ['test', '--json', 'missing.mts']), 'config-load-failed')
  const throwing = run(root, ['test', '--list', '--json', 'throwing.mts'])
  assertError(throwing, 'config-load-failed')
  assert.match(throwing.stderr, /BEFORE_THROW/)
  assertError(run(root, ['test', '--json', 'invalid.mts']), 'invalid-config')
})

test('公共参数解析覆盖非法格式，真实入口返回完整 JSON 且保持参数错误退出码', async t => {
  const root = await fixture(t)
  for (const args of [
    ['test', '--json', '--file', 'a.json', '--case', '1.5'],
    ['test', '--json', '--file', 'a.json', '--case', '1abc'],
    ['test', '--list', '--json', '--file', 'a.json', '--case', '0'],
    ['test', '--list', '--json', '--controller'],
    ['test', '--json', '--file', '--json'],
    ['test', '--list', '--file', 'a.json', '--case', '0'],
    ['test', '--list', '--resource']
  ]) {
    const errors: string[] = []
    assert.equal(
      parseCliArgs(args, message => errors.push(message)),
      null
    )
    assert.equal(errors.length, 1)
    assert.ok(errors[0].length > 0)
  }
  const child = run(root, ['test', '--json', '--file', 'a.json', '--case', '1.5'])
  assertError(child, 'invalid-cli-arguments')
  assert.equal(child.status, 2)
})

test('普通运行没有 --case 时不报选择错误，零匹配返回 empty/no-tests-matched', async t => {
  const root = await fixture(t)
  await fs.writeFile(
    path.join(root, 'maatools.config.mts'),
    `
    console.info('RUN_CONFIG_LOG');
    export default { interfacePath: 'unused', test: { cases: [] } };
  `
  )
  const child = run(root, ['test', '--json'])
  const payload = payloadOf(child)
  assert.equal(child.status, 1)
  assert.equal(payload.status, 'empty')
  assert.equal(payload.errorCode, 'no-tests-matched')
  assert.equal(Object.hasOwn(payload, 'casesWithoutSource'), false)
  assert.deepEqual(payload.files, [])
  assert.ok(Number.isFinite(payload.durationMs))
  assert.match(child.stderr, /RUN_CONFIG_LOG/)
})

test('越界选择返回明确错误，多个 --case 保留指定原始下标，--file 相对调用目录', async t => {
  const root = await fixture(t)
  await fs.writeFile(path.join(root, 'chosen.json'), testFileContent(3))
  await fs.writeFile(
    path.join(root, 'maatools.config.mts'),
    `
    export default { cwd: ${JSON.stringify(path.join(root, 'different-config-cwd'))}, interfacePath: 'unused', test: { cases: [] } };
  `
  )
  assertError(
    run(root, ['test', '--json', '--file', 'chosen.json', '--case', '3']),
    'invalid-case-selection'
  )
  const child = run(root, ['test', '--json', '--file', 'chosen.json', '--case', '2', '--case', '0'])
  const payload = payloadOf(child)
  assert.equal(payload.status, 'empty')
  assert.equal(payload.files[0].file, path.join(root, 'chosen.json'))
  assert.deepEqual(payload.files[0].selectedCases.slice().sort(), [0, 2])
  assert.deepEqual(
    payload.files[0].cases.map((item: { index: number }) => item.index).sort(),
    [0, 2]
  )
})

test('实际用例函数抛错和展开组形状错误，list/json 都给完整机器错误', async t => {
  const root = await fixture(t)
  await fs.writeFile(
    path.join(root, 'throwing-cases.mts'),
    `
    export default { interfacePath: 'unused', test: { cases: async () => {
      console.info('LOADER_LOG'); throw new Error('LOADER_BOOM');
    } } };
  `
  )
  await fs.writeFile(
    path.join(root, 'malformed-cases.mts'),
    `
    export default { interfacePath: 'unused', test: { cases: [null] } };
  `
  )
  t.mock.method(console, 'info', () => {})
  for (const [config, errorCode] of [
    ['throwing-cases.mts', 'test-cases-load-failed'],
    ['malformed-cases.mts', 'invalid-test-config']
  ]) {
    const cfg = (await loadConfig(path.join(root, config)))!
    const collection = await collectTests(cfg)
    const result = await runTestDetailed(cfg)
    assertPublicResult([collection, result])
    assert.equal(collection.errorCode, errorCode)
    assert.equal(result.status, 'error')
    assert.equal(result.errorCode, errorCode)
  }
  const throwing = run(root, ['test', '--list', '--json', 'throwing-cases.mts'])
  assertError(throwing, 'test-cases-load-failed')
  assert.match(throwing.stderr, /LOADER_LOG/)
  assertError(run(root, ['test', '--json', 'malformed-cases.mts']), 'invalid-test-config')
})

test('缺少 test 或没有来源的程序组，list 返回完整错误而非不完整清单', async t => {
  const root = await fixture(t)
  await fs.writeFile(
    path.join(root, 'missing-test.mts'),
    `export default { interfacePath: 'unused' };`
  )
  await fs.writeFile(path.join(root, 'selected.json'), testFileContent())
  await fs.writeFile(
    path.join(root, 'no-source.mts'),
    `
    import { loadTestCases } from ${JSON.stringify(filesSource)};
    const loaded = await loadTestCases(${JSON.stringify(path.join(root, 'selected.json'))});
    delete loaded.cases[0].origin;
    export default { interfacePath: 'unused', test: { cases: [loaded] } };
  `
  )
  assertError(run(root, ['test', '--list', '--json', 'missing-test.mts']), 'test-config-missing')
  assertError(run(root, ['test', '--list', '--json', 'no-source.mts']), 'test-source-invalid')
  assertError(
    run(root, ['test', '--json', '--file', 'selected.json', 'no-source.mts']),
    'test-source-invalid'
  )
})

test('坏文件和缺文件的公共收集及运行错误都保留文件信息', async t => {
  const root = await fixture(t)
  await fs.writeFile(path.join(root, 'broken.json'), '{ invalid')
  const cfg: FullConfig = { cwd: root, interfacePath: 'unused', test: { cases: [] } }
  for (const name of ['broken.json', 'missing.json']) {
    const file = path.join(root, name)
    const collection = await collectTests(cfg, [file])
    const result = await runTestDetailed(cfg, { targets: collection.files })
    assertPublicResult([collection, result])
    assert.equal(collection.errorCode, undefined)
    assert.equal(result.status, 'error')
    assert.equal(result.errorCode, 'test-file-error')
    for (const payload of [collection, result]) {
      assert.equal(payload.files[0].file, file)
      assert.ok(payload.files[0].error)
      assert.deepEqual(payload.files[0].cases, [])
    }
  }
})

test('无来源JSON与文本入口明确拒绝，保存报告仅保留files', async t => {
  const root = await fixture(t)
  await fs.writeFile(path.join(root, 'exists.png'), '')
  await fs.writeFile(path.join(root, 'selected.json'), testFileContent())
  await fs.writeFile(
    path.join(root, 'generated.mts'),
    `
    import { loadTestCases } from ${JSON.stringify(filesSource)};
    const loaded = await loadTestCases(${JSON.stringify(path.join(root, 'selected.json'))});
    const invalid = { ...loaded.cases[0], image: 'exists.png', hits: [] };
    delete invalid.origin;
    export default {
      cwd: ${JSON.stringify(root)}, interfacePath: 'unused',
      test: { errorDetailsPath: 'reports/generated.json', cases: [{
        ...loaded,
        configs: { ...loaded.configs, name: '程序生成的显示组' },
        nodes: ['A'], cases: [invalid]
      }] }
    };
  `
  )
  const machine = run(root, ['test', '--json', 'generated.mts'])
  const report = assertError(machine, 'test-source-invalid')
  assert.deepEqual(report.files, [])
  const savedPath = path.join(root, 'reports/generated.json')
  await assert.rejects(fs.access(savedPath), { code: 'ENOENT' })
  const human = run(root, ['test', 'generated.mts'])
  assert.equal(human.status, 1, human.stderr)
  assert.equal(human.stdout, '')
  assert.match(human.stderr, /origin/)
  const saved = JSON.parse(await fs.readFile(savedPath, 'utf8'))
  assertPublicResult(saved)
  assert.equal(saved.status, report.status)
  assert.equal(saved.errorCode, report.errorCode)
  assert.deepEqual(saved.files, report.files)
  assert.equal((await fs.readdir(root)).includes('debug'), false)
})

test('公共接口拒绝全部畸形 origin，CLI 各格式拒绝缺失 origin 且不准备框架', async t => {
  const root = await fixture(t)
  const file = path.join(root, 'selected.json')
  const marker = path.join(root, 'setup-entered')
  await fs.writeFile(file, testFileContent())
  await fs.writeFile(path.join(root, '0.png'), '')
  const loaded = (await loadTestCases(file))!
  const variants = [
    undefined,
    { file: 'relative.json', case: 0 },
    { file, case: -1 },
    { file, case: 0.5 },
    { file, case: Number.MAX_SAFE_INTEGER + 1 },
    { file, case: '0' }
  ]
  let setupCalls = 0
  for (const origin of variants) {
    const invalid = { ...loaded.cases[0] }
    if (origin === undefined) {
      Reflect.deleteProperty(invalid, 'origin')
    } else {
      Object.assign(invalid, { origin })
    }
    const cfg: FullConfig = {
      cwd: root,
      interfacePath: 'unused',
      get maaCache(): string {
        setupCalls++
        throw new Error('SETUP_ENTERED')
      },
      test: { cases: [{ ...loaded, cases: [...loaded.cases, invalid] }] }
    }
    const collection = await collectTests(cfg)
    const result = await runTestDetailed(cfg)
    assertPublicResult([collection, result])
    assert.equal(collection.errorCode, 'test-source-invalid')
    assert.equal(result.status, 'error')
    assert.equal(result.errorCode, 'test-source-invalid')
    assert.match(collection.reason!, /origin/)
    assert.match(result.reason!, /origin/)
  }
  assert.equal(setupCalls, 0)

  await fs.writeFile(
    path.join(root, 'invalid-source.mts'),
    `
    import { writeFileSync } from 'node:fs';
    import { loadTestCases } from ${JSON.stringify(filesSource)};
    export default {
      cwd: ${JSON.stringify(root)}, interfacePath: 'unused',
      get maaCache() { writeFileSync(${JSON.stringify(marker)}, 'entered'); throw new Error('SETUP_ENTERED'); },
      test: { cases: async () => {
        const loaded = await loadTestCases(${JSON.stringify(file)});
        const invalid = { ...loaded.cases[0] };
        delete invalid.origin;
        return [{ ...loaded, cases: [...loaded.cases, invalid] }];
      } }
    };
  `
  )
  for (const flags of [[], ['--json'], ['--jsonl'], ['--list'], ['--list', '--json']]) {
    const child = run(root, ['test', ...flags, '--file', file, 'invalid-source.mts'])
    assert.equal(child.status, 1, child.stderr)
    if (flags.includes('--jsonl')) {
      const record = payloadOf(child)
      assert.equal(record.type, 'run-result')
      assert.equal(record.result.errorCode, 'test-source-invalid')
      assert.equal(child.stdout.trim().split('\n').length, 1)
    } else if (flags.includes('--json')) {
      assertError(child, 'test-source-invalid')
    } else {
      assert.match(child.stderr, /origin/)
    }
    await assert.rejects(fs.access(marker), { code: 'ENOENT' })
  }
  const saved = JSON.parse(await fs.readFile(path.join(root, 'maatoolsErrorDetails.json'), 'utf8'))
  assertPublicResult(saved)
  assert.equal(saved.errorCode, 'test-source-invalid')
  assert.equal((await fs.readdir(root)).includes('debug'), false)
})

test('--version 始终输出版本字符串，不需要配置也不输出 JSON', async t => {
  const root = await fixture(t)
  const child = run(root, ['--version'])
  assert.equal(child.status, 0, child.stderr)
  assert.match(child.stdout, /^\d+\.\d+\.\d+(?:-[\w.-]+)?\n$/)
  assert.equal(child.stderr, '')
})

test('--help、-h、help 和不带参数都打印用法并以 0 退出，未知命令仍失败', async t => {
  const root = await fixture(t)
  for (const args of [[], ['help'], ['--help'], ['-h'], ['test', '--help'], ['check', '--help']]) {
    const child = run(root, args)
    assert.equal(child.status, 0, child.stderr)
    assert.ok(child.stdout.startsWith('Usage: npx @nekosu/maa-tools'), child.stdout)
    assert.ok(child.stdout.includes('  check               检查 pipeline'), child.stdout)
    assert.ok(child.stdout.includes('test 可选参数（只对 test 生效'), child.stdout)
    assert.ok(child.stdout.includes('--help, -h          打印本说明'), child.stdout)
    assert.equal(child.stderr, '')
  }
  assert.deepEqual(await fs.readdir(root), [])
  const unknown = run(root, ['nope'])
  assert.equal(unknown.status, 1)
  assert.ok(unknown.stdout.startsWith('Usage: npx @nekosu/maa-tools'), unknown.stdout)
})

test('文本模式在计数行前先列失败用例，执行错误带原因且明细来自同一份报告', async t => {
  const root = await fixture(t)
  const cases = path.join(root, 'demo.json')
  await fs.writeFile(path.join(root, 'ok.png'), 'not a real image, 判定这一层不用解码')
  await fs.writeFile(
    cases,
    [
      '{',
      '  "configs": { "name": "same display name", "controller": "Desktop", "resource": "Local" },',
      '  "cases": [',
      '    { "image": "ok.png", "hits": [] }',
      '  ]',
      '}'
    ].join('\n')
  )
  await fs.writeFile(
    path.join(root, 'maatools.config.mts'),
    `import { loadTestCases } from ${JSON.stringify(filesSource)};
    export default {
      cwd: ${JSON.stringify(root)}, interfacePath: 'unused',
      test: { cases: async () => [await loadTestCases(${JSON.stringify(cases)})] }
    };`
  )
  const child = run(root, ['test'])
  assert.equal(child.status, 1, child.stderr)
  const lines = child.stdout.trimEnd().split('\n')
  assert.deepEqual(lines.slice(0, 5), [
    'same display name',
    '  ok.png no nodes to check',
    '失败用例（1 条）：',
    '  same display name  ok.png  demo.json:4',
    '    no nodes to check'
  ])
  assert.match(lines.at(-1) ?? '', /^1 个用例：1 错误（1 个文件，用时 [\d.]+s）$/)
})

test('展开前就失败的用例不算失败，只报未执行条数', async t => {
  const root = await fixture(t)
  const cases = path.join(root, 'demo.json')
  await fs.writeFile(cases, testFileContent(2))
  await fs.writeFile(
    path.join(root, 'maatools.config.mts'),
    `export default { cwd: ${JSON.stringify(root)}, interfacePath: 'unused' };`
  )
  const child = run(root, ['test', '--file', cases])
  assert.equal(child.status, 1, child.stderr)
  assert.equal(child.stdout, '2 个用例未执行\n', child.stderr)
  assert.match(child.stderr, /配置里缺少 test 段，没有可运行的用例（test-config-missing）/)
})

test('文本模式跑完打印用例汇总行，整批失败原因翻成人话并保留错误码', async t => {
  const root = await fixture(t)
  const cases = path.join(root, 'demo.json')
  await fs.writeFile(cases, testFileContent())
  await fs.writeFile(
    path.join(root, 'maatools.config.mts'),
    `import { loadTestCases } from ${JSON.stringify(filesSource)};
    export default {
      cwd: ${JSON.stringify(root)}, interfacePath: 'unused',
      test: { cases: async () => [await loadTestCases(${JSON.stringify(cases)})] }
    };`
  )
  const child = run(root, ['test'])
  assert.equal(child.status, 1, child.stderr)
  assert.match(child.stdout, /1 个用例：1 跳过（1 个文件，用时 [\d.]+s）\n?$/)
  assert.match(child.stderr, /没有任何用例完成有效验证，本次不能判定通过（no-tests-verified）/)
  assert.ok((await fs.readdir(root)).includes('maatoolsErrorDetails.json'))
})
