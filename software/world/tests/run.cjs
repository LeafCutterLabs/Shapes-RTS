// Runs every test suite in its own process against the local server.
//   npm test             everything
//   npm test -- combat   only suites whose name contains "combat"
const { spawn, spawnSync } = require('node:child_process'), fs = require('node:fs'), path = require('node:path')

const URL = 'http://127.0.0.1:8788/', filter = process.argv[2] || ''
const suites = fs.readdirSync(__dirname).filter(f => f.endsWith('.cjs') && !['run.cjs', 'golden.cjs'].includes(f) && f.includes(filter))
const up = () => fetch(URL).then(r => r.ok, () => false)

;(async () => {
 if (!suites.length) throw Error(`No suite matches "${filter}"`)
 // Reuse a server that is already running (npm start).
 const server = await up() ? null : spawn(process.execPath, [path.join(__dirname, '..', 'serve.cjs')], { stdio: 'ignore' })
 try {
  for (let i = 0; !await up(); i++) {
   if (i > 50) throw Error('The server did not start')
   await new Promise(r => setTimeout(r, 100))
  }
  const failed = []
  for (const f of suites) {
   const t = Date.now(), r = spawnSync(process.execPath, [path.join(__dirname, f)], { encoding: 'utf8', timeout: 300000 })
   console.log(`${r.status === 0 ? 'PASS' : 'FAIL'}  ${f}  (${((Date.now() - t) / 1000).toFixed(0)} s)`)
   if (r.status !== 0) { failed.push(f); console.log(r.stdout + r.stderr) }
  }
  console.log(failed.length ? `${failed.length} of ${suites.length} suites failed` : `All ${suites.length} suites passed`)
  process.exitCode = failed.length ? 1 : 0
 } finally { server?.kill() }
})()
