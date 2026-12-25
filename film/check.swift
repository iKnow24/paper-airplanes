import AVFoundation
import AppKit

// check.swift film.mp4 out.jpg : reads the finished file back, looks for stuck, black or jumping frames, and makes a contact sheet
let a = CommandLine.arguments
let asset = AVURLAsset(url: URL(fileURLWithPath: a[1]))
let sem = DispatchSemaphore(value: 0)
var vt: AVAssetTrack!
var at: AVAssetTrack?
var dur = 0.0
Task {
  vt = try! await asset.loadTracks(withMediaType: .video)[0]
  at = try! await asset.loadTracks(withMediaType: .audio).first
  dur = try! await asset.load(.duration).seconds
  sem.signal()
}
sem.wait()
let rd = try! AVAssetReader(asset: asset)
let o = AVAssetReaderTrackOutput(
  track: vt, outputSettings: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA]
)
rd.add(o)
rd.startReading()
var prev: [Int] = []
var n = 0
var stuck: [Int] = []
var dark: [Int] = []
var jumps: [(Int, Int)] = []
var pics: [CGImage] = []
var means: [Double] = []
var W = 0
var H = 0
while let b = o.copyNextSampleBuffer(), let p = CMSampleBufferGetImageBuffer(b) {
  CVPixelBufferLockBaseAddress(p, .readOnly)
  W = CVPixelBufferGetWidth(p)
  H = CVPixelBufferGetHeight(p)
  let s = CVPixelBufferGetBytesPerRow(p)
  let q = CVPixelBufferGetBaseAddress(p)!.assumingMemoryBound(to: UInt8.self)
  var c: [Int] = []
  for y in stride(from: 4, to: H, by: 18) {
    for x in stride(from: 4, to: W, by: 18) {
      let i = y * s + x * 4
      c.append((Int(q[i]) + 2 * Int(q[i + 1]) + Int(q[i + 2])) / 4)
    }
  }
  let m = Double(c.reduce(0, +)) / Double(c.count)
  means.append(m)
  if m < 12 { dark.append(n) }
  if !prev.isEmpty {
    let d = zip(c, prev).map { abs($0 - $1) }.reduce(0, +) * 100 / c.count
    if d < 8 { stuck.append(n) }
    if d > 2600 { jumps.append((n, d / 100)) }
  }
  prev = c
  if n % 38 == 19 {
    let k = CGContext(
      data: UnsafeMutableRawPointer(mutating: q), width: W, height: H, bitsPerComponent: 8,
      bytesPerRow: s, space: CGColorSpaceCreateDeviceRGB(),
      bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue
        | CGBitmapInfo.byteOrder32Little.rawValue)!
    pics.append(k.makeImage()!)
  }
  CVPixelBufferUnlockBaseAddress(p, .readOnly)
  n += 1
}
// flashing: big swings in brightness inside any one second
var flash = 0
for i in 0..<max(0, n - 30) {
  var c = 0
  var dir = 0.0
  var last = means[i]
  for j in i + 1...i + 29 {
    let d = means[j] - last
    if abs(d) > 25 {
      if d * dir <= 0 { c += 1 }
      dir = d
      last = means[j]
    }
  }
  flash = max(flash, c)
}
print(
  "\(W)x\(H)", n, "frames", dur, "s, sound:", at != nil, "| stuck", stuck, "dark", dark, "jumps",
  jumps, "| brightness swings in a second:", flash)
let cols = 5
let w = 360
let h = w * H / W
let rows = (pics.count + cols - 1) / cols
let k = CGContext(
  data: nil, width: w * cols, height: h * rows, bitsPerComponent: 8, bytesPerRow: 0,
  space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
k.interpolationQuality = .high
for (i, p) in pics.enumerated() {
  k.draw(p, in: CGRect(x: i % cols * w, y: (rows - 1 - i / cols) * h, width: w, height: h))
}
try! NSBitmapImageRep(cgImage: k.makeImage()!).representation(
  using: .jpeg, properties: [.compressionFactor: 0.88])!.write(to: URL(fileURLWithPath: a[2]))
