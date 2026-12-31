import AppKit
let a = CommandLine.arguments, cols = Int(a[2])!, w = CGFloat(Int(a[3])!), files = Array(a[4...])
let ims = files.compactMap { NSImage(contentsOfFile: $0) }
let hs = ims.map { w * $0.representations[0].pixelsHigh.cg / $0.representations[0].pixelsWide.cg }, h = hs.max()!, rows = (ims.count + cols - 1) / cols
extension Int { var cg: CGFloat { CGFloat(self) } }
let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: Int(w) * cols, pixelsHigh: Int(h) * rows, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
for (i, im) in ims.enumerated() { im.draw(in: NSRect(x: CGFloat(i % cols) * w, y: CGFloat(rows - 1 - i / cols) * h, width: w - 6, height: h - 6)) }
try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: a[1]))
