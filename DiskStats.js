.pragma library

// /proc/diskstats fields after splitting on whitespace:
// 0 major, 1 minor, 2 name, 3 reads, 4 reads merged, 5 sectors read,
// 6 ms reading, 7 writes, 8 writes merged, 9 sectors written,
// 10 ms writing, 11 in flight, 12 ms doing IO, ...
// Sectors are always 512 bytes here, whatever the device's block size.

var SECTOR = 512

function parse(raw, pattern) {
  var out = {}
  var lines = String(raw || "").split("\n")
  for (var i = 0; i < lines.length; i++) {
    var f = lines[i].trim().split(/\s+/)
    if (f.length < 13) continue
    var name = f[2]
    if (!/^[A-Za-z0-9_-]{1,32}$/.test(name)) continue
    if (pattern && !pattern.test(name)) continue
    out[name] = {
      reads: Number(f[3]), readBytes: Number(f[5]) * SECTOR,
      writes: Number(f[7]), writeBytes: Number(f[9]) * SECTOR,
      busyMs: Number(f[12])
    }
  }
  return out
}

// Per-second rates between two samples, sorted by name. A device that
// appeared or whose counters went backwards (re-attached) is skipped once.
function rates(prev, cur, seconds) {
  var out = []
  if (!(seconds > 0)) return out
  var names = Object.keys(cur).sort()
  for (var i = 0; i < names.length; i++) {
    var n = names[i], a = prev[n], b = cur[n]
    if (!a) continue
    var dr = b.readBytes - a.readBytes, dw = b.writeBytes - a.writeBytes
    var dri = b.reads - a.reads, dwi = b.writes - a.writes, db = b.busyMs - a.busyMs
    if (dr < 0 || dw < 0 || dri < 0 || dwi < 0 || db < 0) continue
    out.push({
      name: n,
      read: dr / seconds, write: dw / seconds,
      riops: dri / seconds, wiops: dwi / seconds,
      util: Math.min(100, db / (seconds * 10))
    })
  }
  return out
}

function formatRate(bytesPerSecond) {
  var units = ["B/s", "KiB/s", "MiB/s", "GiB/s"]
  var v = bytesPerSecond, u = 0
  while (v >= 1024 && u < units.length - 1) { v /= 1024; u++ }
  return (v >= 100 || u === 0 ? v.toFixed(0) : v.toFixed(1)) + " " + units[u]
}

// Settings from ~/.config/omarchy/diskio.json. Every key is optional; anything
// missing, malformed or out of range falls back to the default.
var DEFAULTS = {
  intervalMs: 2000,
  historyLength: 60,
  position: "bottom-right",
  marginX: 28,
  marginY: 20,
  cardWidth: 300,
  opacity: 0.92,
  monitor: "",
  devices: []
}

var POSITIONS = ["top-left", "top-right", "bottom-left", "bottom-right"]

function clampNumber(v, lo, hi, fallback) {
  var n = Number(v)
  if (typeof v !== "number" || !isFinite(n)) return fallback
  return Math.min(hi, Math.max(lo, n))
}

function settings(raw) {
  var s = {}
  try { s = JSON.parse(String(raw || "{}")) } catch (e) { s = {} }
  if (!s || typeof s !== "object" || Array.isArray(s)) s = {}
  var d = DEFAULTS
  var devices = []
  if (Array.isArray(s.devices))
    for (var i = 0; i < s.devices.length && devices.length < 16; i++)
      if (typeof s.devices[i] === "string" && /^[A-Za-z0-9_-]{1,32}$/.test(s.devices[i]))
        devices.push(s.devices[i])
  return {
    intervalMs: Math.round(clampNumber(s.intervalMs, 500, 60000, d.intervalMs)),
    historyLength: Math.round(clampNumber(s.historyLength, 10, 600, d.historyLength)),
    position: POSITIONS.indexOf(s.position) >= 0 ? s.position : d.position,
    marginX: Math.round(clampNumber(s.marginX, 0, 2000, d.marginX)),
    marginY: Math.round(clampNumber(s.marginY, 0, 2000, d.marginY)),
    cardWidth: Math.round(clampNumber(s.cardWidth, 180, 1000, d.cardWidth)),
    opacity: clampNumber(s.opacity, 0.2, 1, d.opacity),
    monitor: typeof s.monitor === "string" && /^[A-Za-z0-9_.-]{0,32}$/.test(s.monitor) ? s.monitor : d.monitor,
    devices: devices
  }
}

// Whole disks only, unless the user listed devices explicitly.
var WHOLE_DISK = /^(nvme\d+n\d+|sd[a-z]+|vd[a-z]+|xvd[a-z]+|mmcblk\d+)$/

function matcher(devices) {
  if (devices && devices.length > 0) return { test: function (n) { return devices.indexOf(n) >= 0 } }
  return WHOLE_DISK
}

// Dragged positions, per monitor, as fractions of the free space (0 = left or
// top edge, 1 = right or bottom edge), so a card stays in the same relative
// place when the resolution or scale changes. Stored in
// ~/.local/state/omarchy-diskio.json; plugin state, not user configuration.
function frac(v) {
  var n = Number(v)
  return typeof v === "number" && isFinite(n) ? Math.min(1, Math.max(0, n)) : null
}

function positions(raw) {
  var s = {}
  try { s = JSON.parse(String(raw || "{}")) } catch (e) { s = {} }
  var out = {}
  if (!s || typeof s !== "object" || Array.isArray(s)) return out
  var names = Object.keys(s)
  for (var i = 0; i < names.length && i < 32; i++) {
    var p = s[names[i]]
    if (!/^[A-Za-z0-9_.-]{1,32}$/.test(names[i]) || !p || typeof p !== "object") continue
    var fx = frac(p.x), fy = frac(p.y)
    if (fx !== null && fy !== null) out[names[i]] = { x: fx, y: fy }
  }
  return out
}

// Default fractions for a configured corner.
function cornerFraction(position) {
  return {
    x: String(position).indexOf("right") > 0 ? 1 : 0,
    y: String(position).indexOf("bottom") === 0 ? 1 : 0
  }
}

function withPosition(all, screen, x, y) {
  var out = {}
  for (var k in all) out[k] = all[k]
  out[screen] = { x: frac(x) === null ? 0 : frac(x), y: frac(y) === null ? 0 : frac(y) }
  return out
}
