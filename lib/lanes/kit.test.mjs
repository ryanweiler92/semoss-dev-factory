// Runs the real semoss-env against a throwaway lanes folder with a stand-in pnpm: no lane, server or network is touched.
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import test from "node:test"

const tool = path.resolve(import.meta.dirname, "../../kit/bin/semoss-env")

test("ui-build refuses the main SemossWeb checkout and runs pnpm in the lane's own folder", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "lanes-kit-"))
  try {
    const ws = path.join(root, "ws")
    const mainWeb = path.join(ws, "apache-tomcat-11.0.24/webapps/SemossWeb")
    const ownWeb = path.join(root, "envs/own/src/SemossWeb")
    const calls = path.join(root, "pnpm-calls.txt")
    for (const dir of [mainWeb, ownWeb]) fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(root, "pnpm"), `echo "$(pwd -P): $*" >> "${calls}"\n`)
    fs.writeFileSync(path.join(root, "lanes.env"), `WS=${ws}\nPNPM_BIN=${path.join(root, "pnpm")}\n`)
    const lane = (task, web) => {
      fs.mkdirSync(path.join(root, "envs", task), { recursive: true })
      fs.writeFileSync(path.join(root, "envs", task, "env.json"), JSON.stringify({ task, mode: "ui-only", provisioned: true, slot: null, repos: { SemossWeb: { path: web } } }))
    }
    lane("shared", mainWeb)
    lane("own", ownWeb)
    const run = (...args) => spawnSync("python3", [tool, ...args], { encoding: "utf8", env: { ...process.env, LANES_ROOT: root } })

    // ripgrep only speeds a lane's creation up, so a machine without it must not be told something is missing
    assert.ok(!JSON.parse(run("config", "--json").stdout).missing.includes("RG_BIN"))

    const refused = run("ui-build", "shared")
    assert.equal(refused.status, 1)
    assert.match(refused.stderr, /refusing to build there/)
    assert.ok(!fs.existsSync(calls), "pnpm never ran in the main checkout")

    assert.equal(run("ui-build", "own").status, 0)
    assert.equal(run("ui-build", "own", "--package", "collaboration").status, 0)
    assert.equal(run("ui-build", "own", "--package", "terminal").status, 2, "only the apps a lane serves")
    const here = fs.realpathSync(ownWeb)
    assert.deepEqual(fs.readFileSync(calls, "utf8").trim().split("\n"), [
      `${here}: install --frozen-lockfile`,
      `${here}: run build`,
      `${here}: install --frozen-lockfile --filter @semoss/collaboration...`,
      `${here}: --filter @semoss/collaboration... run build`,
    ])
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test("H2 file databases are in the plan, and fresh_copy takes main's file while empty removes the lane's", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "lanes-kit-"))
  try {
    const ws = path.join(root, "ws")
    const put = (file, text) => {
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(file, text)
    }
    const laneFile = (engine) => path.join(root, `envs/t/runtime/db/${engine}/database.mv.db`)
    for (const engine of ["themes", "scheduler", "Collaboration", "AuditLogs"]) {
      put(path.join(ws, `Semoss/db/${engine}.smss`), "CONNECTION_URL\tjdbc:h2:nio:@BaseFolder@/db/@ENGINE@/database\n")
      put(path.join(ws, `Semoss/db/${engine}/database.mv.db`), "main now")
      put(laneFile(engine), "snapshot")
    }
    // no Postgres in this test: sizes stay empty
    fs.writeFileSync(path.join(root, "psql"), "#!/bin/sh\nexit 1\n", { mode: 0o755 })
    fs.writeFileSync(path.join(root, "lanes.env"), `WS=${ws}\nPG_BIN=${root}\n`)
    const env = { ...process.env, LANES_ROOT: root }
    const plan = (...args) => JSON.parse(spawnSync("python3", [tool, "db-plan", "--json", ...args], { encoding: "utf8", env }).stdout)

    const rows = Object.fromEntries(plan().rows.map((row) => [row.database, `${row.kind} ${row.setting}`]))
    assert.deepEqual(rows, { auditlogs: "h2 empty", collaboration: "h2 snapshot_copy", scheduler: "h2 empty", themes: "h2 fresh_copy" })
    assert.match(plan("--db-plan", "themes:shared").errors[0], /cannot share an open file/)
    assert.match(plan("--db-plan", "scheduler:shared").errors[0], /scheduled jobs/)
    assert.ok(plan("--db-plan", "scheduler:snapshot_copy").warnings.some((w) => w.includes("copied jobs")))

    // new and reset-data need Postgres, so call the step they run after copying the runtime
    const step = [
      "import sys, importlib.machinery, importlib.util",
      "loader = importlib.machinery.SourceFileLoader('semoss_env', sys.argv[1])",
      "tool = importlib.util.module_from_spec(importlib.util.spec_from_loader('semoss_env', loader))",
      "loader.exec_module(tool)",
      "tool.apply_h2_plan('t', {'themes': 'fresh_copy', 'scheduler': 'empty', 'collaboration': 'snapshot_copy'})",
    ].join("\n")
    const applied = spawnSync("python3", ["-B", "-c", step, tool], { encoding: "utf8", env })
    assert.equal(applied.status, 0, applied.stderr)
    assert.equal(fs.readFileSync(laneFile("themes"), "utf8"), "main now")
    assert.ok(!fs.existsSync(laneFile("scheduler")))
    assert.equal(fs.readFileSync(laneFile("Collaboration"), "utf8"), "snapshot")
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})
