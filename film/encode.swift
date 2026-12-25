import AVFoundation
import CoreGraphics
import ImageIO

// frames/*.jpg (1, 4 or 8 sub-frames each) + audio.wav -> mp4
let args = CommandLine.arguments
let outURL = URL(fileURLWithPath: args[1])
try? FileManager.default.removeItem(at: outURL)
let W = 1080
let H = 1350
let FPS: Int32 = 30
let total = Int(args[2])!
let blur = try! JSONDecoder().decode(
  [String: Int].self, from: Data(contentsOf: URL(fileURLWithPath: "blur.json")))
let cs = CGColorSpace(name: CGColorSpace.sRGB)!
func load(_ f: Int, _ j: Int) -> [UInt8] {
  let u = URL(fileURLWithPath: String(format: "frames/%05d_%d.jpg", f, j))
  guard let s = CGImageSourceCreateWithURL(u as CFURL, nil),
    let im = CGImageSourceCreateImageAtIndex(s, 0, nil)
  else { fatalError("missing \(u.path)") }
  var b = [UInt8](repeating: 0, count: W * H * 4)
  b.withUnsafeMutableBytes { p in
    let c = CGContext(
      data: p.baseAddress, width: W, height: H, bitsPerComponent: 8, bytesPerRow: W * 4, space: cs,
      bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue
        | CGBitmapInfo.byteOrder32Little.rawValue)!
    c.draw(im, in: CGRect(x: 0, y: 0, width: W, height: H))
  }
  return b
}
func frame(_ f: Int) -> [UInt8] {
  let k = blur[String(f)] ?? 1
  var a = load(f, 0)
  if k == 1 { return a }
  var sum = a.map { UInt16($0) }
  for j in 1..<k {
    let b = load(f, j)
    sum.withUnsafeMutableBufferPointer { p in
      b.withUnsafeBufferPointer { q in for i in 0..<(W * H * 4) { p[i] &+= UInt16(q[i]) } }
    }
  }
  let sh = UInt16(k.trailingZeroBitCount)
  let h = UInt16(k / 2)
  a.withUnsafeMutableBufferPointer { p in
    sum.withUnsafeBufferPointer { q in for i in 0..<(W * H * 4) { p[i] = UInt8((q[i] &+ h) >> sh) }
    }
  }
  return a
}
let w = try! AVAssetWriter(outputURL: outURL, fileType: .mp4)
w.shouldOptimizeForNetworkUse = true
let v = AVAssetWriterInput(
  mediaType: .video,
  outputSettings: [
    AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: W, AVVideoHeightKey: H,
    AVVideoColorPropertiesKey: [
      AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_709_2,
      AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_709_2,
      AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_709_2,
    ],
    AVVideoCompressionPropertiesKey: [
      AVVideoAverageBitRateKey: 16_000_000,
      AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel,
      AVVideoExpectedSourceFrameRateKey: 30, AVVideoMaxKeyFrameIntervalKey: 60,
    ],
  ])
v.expectsMediaDataInRealTime = false
let ad = AVAssetWriterInputPixelBufferAdaptor(
  assetWriterInput: v,
  sourcePixelBufferAttributes: [
    kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
    kCVPixelBufferWidthKey as String: W, kCVPixelBufferHeightKey as String: H,
  ])
let au = AVAssetWriterInput(
  mediaType: .audio,
  outputSettings: [
    AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: 48000, AVNumberOfChannelsKey: 2,
    AVEncoderBitRateKey: 256000,
  ])
w.add(v)
w.add(au)
w.startWriting()
w.startSession(atSourceTime: .zero)
let asset = AVURLAsset(url: URL(fileURLWithPath: "audio.wav"))
let rd = try! AVAssetReader(asset: asset)
let sem = DispatchSemaphore(value: 0)
var track: AVAssetTrack!
asset.loadTracks(withMediaType: .audio) { t, _ in
  track = t![0]
  sem.signal()
}
sem.wait()
let ro = AVAssetReaderTrackOutput(
  track: track,
  outputSettings: [
    AVFormatIDKey: kAudioFormatLinearPCM, AVLinearPCMBitDepthKey: 16, AVLinearPCMIsFloatKey: false,
    AVLinearPCMIsBigEndianKey: false, AVLinearPCMIsNonInterleaved: false,
  ])
rd.add(ro)
rd.startReading()
let g = DispatchGroup()
g.enter()
au.requestMediaDataWhenReady(on: DispatchQueue(label: "a")) {
  while au.isReadyForMoreMediaData {
    if let b = ro.copyNextSampleBuffer() {
      au.append(b)
    } else {
      au.markAsFinished()
      g.leave()
      return
    }
  }
}
let batch = 30
var f = 0
while f < total {
  let n = min(batch, total - f)
  var im = [[UInt8]](repeating: [], count: n)
  let lk = NSLock()
  DispatchQueue.concurrentPerform(iterations: n) { i in
    let x = frame(f + i)
    lk.lock()
    im[i] = x
    lk.unlock()
  }
  for i in 0..<n {
    while !v.isReadyForMoreMediaData { usleep(1000) }
    var pb: CVPixelBuffer?
    CVPixelBufferPoolCreatePixelBuffer(nil, ad.pixelBufferPool!, &pb)
    CVPixelBufferLockBaseAddress(pb!, [])
    let d = CVPixelBufferGetBaseAddress(pb!)!
    let bpr = CVPixelBufferGetBytesPerRow(pb!)
    im[i].withUnsafeBytes { s in
      for y in 0..<H { memcpy(d + y * bpr, s.baseAddress! + y * W * 4, W * 4) }
    }
    CVPixelBufferUnlockBaseAddress(pb!, [])
    if !ad.append(pb!, withPresentationTime: CMTime(value: Int64(f + i), timescale: FPS)) {
      fatalError("\(String(describing: w.error))")
    }
  }
  f += n
}
v.markAsFinished()
g.wait()
let s2 = DispatchSemaphore(value: 0)
w.finishWriting { s2.signal() }
s2.wait()
print(
  "status", w.status.rawValue, w.error as Any,
  (try! FileManager.default.attributesOfItem(atPath: outURL.path)[.size] as! Int) / 1_000_000, "MB")
