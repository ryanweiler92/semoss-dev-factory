// Runs one job's commands in order. Started detached by lib/lanes/jobs.ts and writing to files, not pipes,
// so restarting the web server cannot cut a lane command off half way.
// Usage: node job-runner.mjs <jobs dir>/<job id>
import { spawn } from "node:child_process"
import fs from "node:fs"
import path from "node:path"

const base = process.argv[2]
const job = JSON.parse(fs.readFileSync(`${base}.json`, "utf8"))
const log = fs.openSync(`${base}.log`, "a")

// The server counts a job as running while this file keeps changing (it holds our pid for the asleep-laptop case).
const beat = () => fs.writeFileSync(`${base}.beat`, String(process.pid))
beat()
const heartbeat = setInterval(beat, 5000)

let exitCode = 0
for (const step of job.steps) {
  fs.writeSync(log, `$ ${[path.basename(step.cmd), ...step.args].join(" ")}\n`)
  exitCode = await new Promise((resolve) => {
    const child = spawn(step.cmd, step.args, { cwd: job.cwd, stdio: ["ignore", log, log] })
    child.on("error", (error) => {
      fs.writeSync(log, `Could not run ${step.cmd}: ${error.message}\n`)
      resolve(127)
    })
    child.on("close", (code) => resolve(code ?? 1))
  })
  if (exitCode !== 0) break
}

clearInterval(heartbeat)
fs.writeFileSync(`${base}.exit`, JSON.stringify({ exitCode, endedAt: new Date().toISOString() }))
