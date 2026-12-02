import AppKit
import Foundation

let root = URL(fileURLWithPath: CommandLine.arguments[1])

func save(_ image: NSImage, name: String) {
    guard let tiff = image.tiffRepresentation,
          let rep = NSBitmapImageRep(data: tiff),
          let png = rep.representation(using: .png, properties: [:]) else {
        fputs("Could not encode \(name)\n", stderr)
        exit(1)
    }
    try! png.write(to: root.appendingPathComponent(name))
}

func fill(_ rect: NSRect, _ color: NSColor) {
    color.setFill()
    rect.fill()
}

func round(_ rect: NSRect, _ radius: CGFloat, _ color: NSColor) {
    color.setFill()
    NSBezierPath(roundedRect: rect, xRadius: radius, yRadius: radius).fill()
}

func pill(_ rect: NSRect, _ color: NSColor) {
    round(rect, rect.height / 2, color)
}

let paper = NSColor(calibratedRed: 0.953, green: 0.953, blue: 0.945, alpha: 1)
let ink = NSColor(calibratedWhite: 0.09, alpha: 1)
let mute = NSColor(calibratedWhite: 0.78, alpha: 1)
let pale = NSColor(calibratedWhite: 0.94, alpha: 1)

let pills = NSImage(size: NSSize(width: 960, height: 1200))
pills.lockFocus()
fill(NSRect(x: 0, y: 0, width: 960, height: 1200), paper)
round(NSRect(x: 168, y: 214, width: 640, height: 760), 48, NSColor(calibratedWhite: 0, alpha: 0.05))
round(NSRect(x: 150, y: 230, width: 660, height: 760), 46, .white)
pill(NSRect(x: 198, y: 860, width: 132, height: 46), pale)
pill(NSRect(x: 344, y: 860, width: 118, height: 46), ink)
pill(NSRect(x: 476, y: 860, width: 156, height: 46), pale)
round(NSRect(x: 198, y: 760, width: 250, height: 26), 6, ink)
round(NSRect(x: 198, y: 712, width: 430, height: 12), 6, mute)
round(NSRect(x: 198, y: 688, width: 280, height: 12), 6, mute)
round(NSRect(x: 198, y: 430, width: 560, height: 180), 28, pale)
pills.unlockFocus()
save(pills, name: "pills.png")

let shadows = NSImage(size: NSSize(width: 1200, height: 900))
shadows.lockFocus()
fill(NSRect(x: 0, y: 0, width: 1200, height: 900), paper)
for index in 0..<8 {
    let spread = CGFloat(index) * 6
    let alpha = 0.035 - CGFloat(index) * 0.003
    round(
        NSRect(x: 180 - spread, y: 150 - spread, width: 840 + spread * 2, height: 560 + spread * 2),
        54,
        NSColor(calibratedWhite: 0, alpha: alpha)
    )
}
round(NSRect(x: 170, y: 180, width: 860, height: 560), 48, .white)
round(NSRect(x: 214, y: 250, width: 360, height: 400), 36, pale)
round(NSRect(x: 620, y: 470, width: 340, height: 150), 28, .white)
NSColor(calibratedWhite: 0.9, alpha: 1).setStroke()
let stroke = NSBezierPath(roundedRect: NSRect(x: 620, y: 470, width: 340, height: 150), xRadius: 28, yRadius: 28)
stroke.lineWidth = 1
stroke.stroke()
shadows.unlockFocus()
save(shadows, name: "shadows.png")

let type = NSImage(size: NSSize(width: 900, height: 1200))
type.lockFocus()
fill(NSRect(x: 0, y: 0, width: 900, height: 1200), .white)
round(NSRect(x: 80, y: 860, width: 520, height: 64), 8, ink)
round(NSRect(x: 80, y: 770, width: 360, height: 64), 8, ink)
round(NSRect(x: 80, y: 700, width: 180, height: 18), 6, mute)
round(NSRect(x: 80, y: 430, width: 740, height: 12), 6, NSColor(calibratedWhite: 0.88, alpha: 1))
round(NSRect(x: 80, y: 400, width: 680, height: 12), 6, NSColor(calibratedWhite: 0.88, alpha: 1))
round(NSRect(x: 80, y: 370, width: 720, height: 12), 6, NSColor(calibratedWhite: 0.88, alpha: 1))
round(NSRect(x: 80, y: 120, width: 210, height: 52), 26, ink)
type.unlockFocus()
save(type, name: "type.png")

print("wrote samples")
