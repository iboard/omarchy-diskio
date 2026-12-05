# Disk IO for Omarchy

A desktop card for the [Omarchy](https://omarchy.org/) shell that shows, per
disk, read and write throughput, IOPS, utilisation ("% busy") and a short
history graph. It sits on the wallpaper layer, above the background and below
every window, so it is there when you look at the desktop and out of the way
when you work. Drag it anywhere with the mouse; it remembers the spot per
monitor.

![Disk IO card](preview.png)

All values come from `/proc/diskstats`, sampled every two seconds. No
external programs, no root, no network access. Colours, font and corners
follow the active Omarchy theme.

## Install

```bash
omarchy plugin add https://github.com/iboard/omarchy-diskio --enable
```

or by hand:

```bash
git clone https://github.com/iboard/omarchy-diskio \
  ~/.config/omarchy/plugins/io.github.iboard.diskio
omarchy plugin enable io.github.iboard.diskio
```

Requires Omarchy 4.5 or newer (Quickshell based shell). No other dependencies.

## Usage

Once enabled, the card appears in the bottom-right corner of every monitor.
Drag it where you want it. The position is stored per monitor, relative to the
free screen area, in `~/.local/state/omarchy-diskio.json`, so it stays in place
across restarts and resolution changes. Outside the card, clicks reach the
wallpaper as before.
By default it lists whole disks (`nvme*n*`, `sd*`, `vd*`, `xvd*`, `mmcblk*`);
partitions, loop, zram and device-mapper devices are skipped.

- **R / W**: bytes per second read and written, and the operations per second.
- **% busy**: share of the interval the disk had IO in flight (`io_ticks`),
  red from 80 %. On NVMe drives with deep queues this saturates long before the
  drive does, so read it as "was busy", not "is at its limit".
- **Graph**: read (accent colour) and write (text colour), scaled to the peak
  of the visible window, at least 1 MiB/s.

## Settings

Optional. Create `~/.config/omarchy/diskio.json`; every key may be left out.
The plugin watches the file and applies changes immediately. It never writes
to it.

```json
{
  "position": "bottom-right",
  "marginX": 28,
  "marginY": 20,
  "cardWidth": 300,
  "opacity": 0.92,
  "intervalMs": 2000,
  "historyLength": 60,
  "monitor": "",
  "devices": []
}
```

| Key | Meaning | Range |
|---|---|---|
| `position` | starting corner, until the card is dragged on that monitor | `top-left`, `top-right`, `bottom-left`, `bottom-right` |
| `marginX`, `marginY` | minimum distance from the screen edges, px | 0–2000 |
| `cardWidth` | width of the card, px | 180–1000 |
| `opacity` | card background opacity | 0.2–1 |
| `intervalMs` | sampling interval | 500–60000 |
| `historyLength` | samples in the graph | 10–600 |
| `monitor` | connector name such as `eDP-1`; empty means every monitor | |
| `devices` | device names to show, e.g. `["nvme0n1", "dm-0"]`; empty means all whole disks | up to 16 |

Invalid values fall back to the defaults.

## Remove

```bash
omarchy plugin remove io.github.iboard.diskio
rm -f ~/.config/omarchy/diskio.json   # only if you created it
rm -f ~/.local/state/omarchy-diskio.json
```

## Development

```bash
node tests/diskstats.test.js
omarchy plugin validate .
qmllint -I "$OMARCHY_PATH/shell" DiskIo.qml
```

## License

MIT, see [LICENSE](LICENSE).
