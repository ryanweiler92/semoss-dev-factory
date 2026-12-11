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
