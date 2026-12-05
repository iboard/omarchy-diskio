import QtQuick
import Quickshell
import Quickshell.Io
import Quickshell.Wayland
import qs.Commons as Commons
import qs.Ui as Ui
import "DiskStats.js" as DiskStats

// Disk IO on the desktop: one card on the wallpaper layer (above the
// background, below every window) with read/write throughput, IOPS and
// utilisation per disk, sampled from /proc/diskstats.
//
// Settings come from ~/.config/omarchy/diskio.json (optional, watched for
// changes, never written by the plugin). See README.md.
Item {
  id: root

  // Injected by the shell host.
  property var shell: null
  property var manifest: null
  property string omarchyPath: ""

  readonly property string settingsPath: Quickshell.env("HOME") + "/.config/omarchy/diskio.json"
  property var config: DiskStats.settings("")
  readonly property var deviceMatcher: DiskStats.matcher(config.devices)

  property var previous: null   // last raw counters, keyed by device
  property double previousAt: 0
  property var disks: []        // [{ name, read, write, riops, wiops, util, hist }]
  property var histories: ({})  // device -> [{ r, w }]

  onDeviceMatcherChanged: {
    root.previous = null
    root.histories = ({})
    root.disks = []
  }

  function applyStats(raw) {
    var now = Date.now()
    var current = DiskStats.parse(raw, root.deviceMatcher)
    if (root.previous !== null) {
      var seconds = (now - root.previousAt) / 1000
      var rates = DiskStats.rates(root.previous, current, seconds)
      var hist = root.histories
      var keep = root.config.historyLength
      var out = []
      for (var i = 0; i < rates.length; i++) {
        var d = rates[i]
        var h = (hist[d.name] || []).concat([{ r: d.read, w: d.write }])
        if (h.length > keep) h = h.slice(h.length - keep)
        hist[d.name] = h
        d.hist = h
        out.push(d)
      }
      root.histories = hist
      root.disks = out
    }
    root.previous = current
    root.previousAt = now
  }

  FileView {
    id: settingsFile
    path: root.settingsPath
    printErrors: false
    watchChanges: true
    onFileChanged: reload()
    onLoaded: root.config = DiskStats.settings(text().length > 65536 ? "" : text())
    onLoadFailed: root.config = DiskStats.settings("")
  }

  // Dragged positions per monitor (plugin state, see DiskStats.positions).
  readonly property string statePath: Quickshell.env("HOME") + "/.local/state/omarchy-diskio.json"
  property var positions: ({})

  function savePosition(screenName, fx, fy) {
    if (screenName === "") return
    root.positions = DiskStats.withPosition(root.positions, screenName, fx, fy)
    stateFile.setText(JSON.stringify(root.positions, null, 2) + "\n")
  }

  FileView {
    id: stateFile
    path: root.statePath
    printErrors: false
    atomicWrites: true
    onLoaded: root.positions = DiskStats.positions(text().length > 65536 ? "" : text())
  }

  FileView {
    id: statsFile
    path: "/proc/diskstats"
    printErrors: false
    onLoaded: root.applyStats(text())
  }

  Timer {
    interval: root.config.intervalMs
    running: true
    repeat: true
    triggeredOnStart: true
    onTriggered: statsFile.reload()
  }

  readonly property var targetScreens: {
    var all = Quickshell.screens
    if (root.config.monitor === "") return all
    var out = []
    for (var i = 0; i < all.length; i++) if (all[i] && all[i].name === root.config.monitor) out.push(all[i])
    return out
  }

  Variants {
    model: root.targetScreens

    PanelWindow {
      id: surface
      required property var modelData

      screen: modelData
      visible: root.disks.length > 0
      color: "transparent"

      WlrLayershell.namespace: "iboard-diskio"
      WlrLayershell.layer: WlrLayer.Bottom
      WlrLayershell.keyboardFocus: WlrKeyboardFocus.None
      // Reserve nothing, but stay clear of the bar.
      exclusionMode: ExclusionMode.Normal
      exclusiveZone: 0

      // The window covers the free screen area so the card can be dragged
      // anywhere; input is masked to the card, so everywhere else clicks
      // reach the wallpaper (double-click still opens the pickers).
      anchors { top: true; bottom: true; left: true; right: true }
      mask: dragHandler.active ? null : cardRegion

      Region { id: cardRegion; item: card }

      readonly property string screenName: modelData ? String(modelData.name) : ""
      readonly property var fraction: root.positions[screenName]
        || DiskStats.cornerFraction(root.config.position)
      readonly property real freeX: Math.max(0, width - 2 * root.config.marginX - card.width)
      readonly property real freeY: Math.max(0, height - 2 * root.config.marginY - card.height)

      Ui.BorderSurface {
        id: card

        width: implicitWidth
        height: implicitHeight

        // Placed from the stored fraction, except while the hand is on it.
        Binding on x {
          when: !dragHandler.active
          value: root.config.marginX + surface.fraction.x * surface.freeX
          restoreMode: Binding.RestoreNone
        }
        Binding on y {
          when: !dragHandler.active
          value: root.config.marginY + surface.fraction.y * surface.freeY
          restoreMode: Binding.RestoreNone
        }

        DragHandler {
          id: dragHandler
          target: card
          xAxis.minimum: root.config.marginX
          xAxis.maximum: root.config.marginX + surface.freeX
          yAxis.minimum: root.config.marginY
          yAxis.maximum: root.config.marginY + surface.freeY
          cursorShape: active ? Qt.ClosedHandCursor : Qt.OpenHandCursor
          onActiveChanged: if (!active) root.savePosition(surface.screenName,
            surface.freeX > 0 ? (card.x - root.config.marginX) / surface.freeX : 0,
            surface.freeY > 0 ? (card.y - root.config.marginY) / surface.freeY : 0)
        }

        readonly property color fg: Commons.Color.popups.text
        readonly property color dim: Qt.darker(fg, 1.45)
        readonly property string fontFamily: Commons.Style.font.family
        readonly property int fontSize: Commons.Style.font.body

        implicitWidth: root.config.cardWidth
        implicitHeight: contentTopInset + body.implicitHeight + contentBottomInset

        color: Commons.Util.alpha(Commons.Color.popups.background, root.config.opacity)
        radius: Commons.Style.cornerRadius
        borderSpec: Commons.Border.surfaceSpec("popups", "border", Commons.Color.popups.border,
          Math.max(1, Commons.Style.space(1)))
        padding: Commons.Style.spacing.panelPadding

        Column {
          id: body
          anchors.top: parent.top
          anchors.topMargin: card.contentTopInset
          anchors.left: parent.left
          anchors.leftMargin: card.contentLeftInset
          anchors.right: parent.right
          anchors.rightMargin: card.contentRightInset
          spacing: Commons.Style.spacing.lg

          Row {
            spacing: Commons.Style.spacing.md
            Text {
              textFormat: Text.PlainText
              text: "󰋊"
              color: Commons.Color.accent
              font.family: card.fontFamily
              font.pixelSize: Commons.Style.font.icon
            }
            Text {
              textFormat: Text.PlainText
              text: "Disk IO"
              color: card.fg
              font.family: card.fontFamily
              font.pixelSize: card.fontSize
              font.bold: true
            }
          }

          Repeater {
            model: root.disks

            Column {
              id: diskBlock
              required property var modelData
              width: body.width
              spacing: Commons.Style.space(4)

              Item {
                width: parent.width
                implicitHeight: nameText.implicitHeight
                Text {
                  id: nameText
                  textFormat: Text.PlainText
                  text: diskBlock.modelData.name
                  color: card.fg
                  font.family: card.fontFamily
                  font.pixelSize: card.fontSize
                }
                Text {
                  anchors.right: parent.right
                  textFormat: Text.PlainText
                  text: Math.round(diskBlock.modelData.util) + " % busy"
                  color: diskBlock.modelData.util >= 80 ? Commons.Color.urgent : card.dim
                  font.family: card.fontFamily
                  font.pixelSize: card.fontSize
                }
              }

              Text {
                textFormat: Text.PlainText
                text: "R " + DiskStats.formatRate(diskBlock.modelData.read)
                  + "  " + Math.round(diskBlock.modelData.riops) + " IOPS"
                color: Commons.Color.accent
                font.family: card.fontFamily
                font.pixelSize: card.fontSize
              }
              Text {
                textFormat: Text.PlainText
                text: "W " + DiskStats.formatRate(diskBlock.modelData.write)
                  + "  " + Math.round(diskBlock.modelData.wiops) + " IOPS"
                color: card.fg
                font.family: card.fontFamily
                font.pixelSize: card.fontSize
              }

              // Read (accent) and write (foreground) over the kept history,
              // scaled to the peak, at least 1 MiB/s.
              Canvas {
                width: parent.width
                height: Commons.Style.space(40)
                property var hist: diskBlock.modelData.hist
                onHistChanged: requestPaint()
                onPaint: {
                  var ctx = getContext("2d")
                  ctx.reset()
                  var h = hist || []
                  if (h.length < 2) return
                  var peak = 1048576
                  for (var i = 0; i < h.length; i++) peak = Math.max(peak, h[i].r, h[i].w)
                  var step = width / (root.config.historyLength - 1)
                  var x0 = width - (h.length - 1) * step
                  var w = width, ht = height
                  function line(key, color) {
                    ctx.beginPath()
                    ctx.strokeStyle = color
                    ctx.lineWidth = Math.max(1, Commons.Style.space(1.5))
                    for (var j = 0; j < h.length; j++) {
                      var x = x0 + j * step
                      var y = ht - 1 - (h[j][key] / peak) * (ht - 2)
                      if (j === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y)
                    }
                    ctx.stroke()
                  }
                  ctx.strokeStyle = Commons.Util.alpha(card.dim, 0.4)
                  ctx.lineWidth = 1
                  ctx.beginPath(); ctx.moveTo(0, ht - 0.5); ctx.lineTo(w, ht - 0.5); ctx.stroke()
                  line("w", card.fg)
                  line("r", Commons.Color.accent)
                }
              }
            }
          }
        }
      }
    }
  }
}
