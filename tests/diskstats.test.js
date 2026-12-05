// Run: node tests/diskstats.test.js
const fs = require("fs"), path = require("path"), vm = require("vm")
const src = fs.readFileSync(path.join(__dirname, "..", "DiskStats.js"), "utf8").replace(".pragma library", "")
const ctx = {}; vm.createContext(ctx); vm.runInContext(src, ctx)
let fails = 0
const eq = (a, b, msg) => { const ok = JSON.stringify(a) === JSON.stringify(b); if (!ok) { fails++; console.log("FAIL", msg, a, b) } }
const pat = /^(nvme\d+n\d+|sd[a-z]+|vd[a-z]+|mmcblk\d+)$/

const t0 = ` 259 0 nvme0n1 100 0 2000 0 50 0 4000 0 0 1000 0
 259 1 nvme0n1p1 99 0 1999 0 49 0 3999 0 0 999 0
   7 0 loop0 5 0 10 0 0 0 0 0 0 0 0
   8 0 sda 10 0 0 0 0 0 0 0 0 0 0
 254 0 <img> 1 0 1 0 1 0 1 0 0 1 0`
const t1 = ` 259 0 nvme0n1 300 0 6096 0 150 0 8096 0 0 1500 0
   8 0 sda 5 0 0 0 0 0 0 0 0 0 0
   8 16 sdb 1 0 0 0 0 0 0 0 0 0 0`
const a = ctx.parse(t0, pat), b = ctx.parse(t1, pat)
eq(Object.keys(a), ["nvme0n1", "sda"], "only whole disks, no partitions/loop/markup")
const r = ctx.rates(a, b, 2)
eq(r.map(d => d.name), ["nvme0n1"], "reset sda and new sdb skipped")
eq(r[0].read, 4096 * 512 / 2, "read bytes/s")
eq(r[0].write, 4096 * 512 / 2, "write bytes/s")
eq(r[0].riops, 100, "read iops")
eq(r[0].wiops, 50, "write iops")
eq(r[0].util, 25, "util: 500 ms busy in 2 s")
eq(ctx.rates(a, b, 0), [], "zero interval")
eq(ctx.formatRate(0), "0 B/s", "fmt 0")
eq(ctx.formatRate(1536), "1.5 KiB/s", "fmt KiB")
eq(ctx.formatRate(200 * 1048576), "200 MiB/s", "fmt MiB")
// settings
const d = ctx.settings("")
eq(d.position, "bottom-right", "defaults")
eq(ctx.settings("not json").intervalMs, 2000, "bad json -> defaults")
eq(ctx.settings("[1,2]").cardWidth, 300, "array -> defaults")
const s = ctx.settings(JSON.stringify({ intervalMs: 10, position: "middle", opacity: "1", monitor: "eDP-1", devices: ["sda", "<b>", 3], cardWidth: 400 }))
eq(s.intervalMs, 500, "interval clamped")
eq(s.position, "bottom-right", "unknown position ignored")
eq(s.opacity, 0.92, "string number ignored")
eq(s.monitor, "eDP-1", "monitor")
eq(s.devices, ["sda"], "devices filtered")
eq(s.cardWidth, 400, "width")
eq(ctx.matcher([]).test("nvme0n1"), true, "auto matcher whole disk")
eq(ctx.matcher([]).test("nvme0n1p2"), false, "auto matcher no partition")
eq(ctx.matcher(["dm-0"]).test("dm-0"), true, "explicit device")
eq(ctx.matcher(["dm-0"]).test("sda"), false, "explicit excludes others")
// positions
eq(ctx.positions(""), {}, "empty positions")
eq(ctx.positions("garbage"), {}, "bad json positions")
eq(ctx.positions(JSON.stringify({ "eDP-1": { x: 0.5, y: 2 }, "DP-3": { x: "1", y: 0 }, "<x>": { x: 0, y: 0 } })),
   { "eDP-1": { x: 0.5, y: 1 } }, "positions clamped and filtered")
eq(ctx.cornerFraction("bottom-right"), { x: 1, y: 1 }, "corner br")
eq(ctx.cornerFraction("top-left"), { x: 0, y: 0 }, "corner tl")
eq(ctx.withPosition({ a: { x: 0, y: 0 } }, "b", 0.25, 1.5), { a: { x: 0, y: 0 }, b: { x: 0.25, y: 1 } }, "withPosition")
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0)
