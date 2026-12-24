import AVFoundation
import Vision

struct PoseVideoError: LocalizedError {
  let errorDescription: String?
  init(_ message: String) { errorDescription = message }
}

/// 저장된 영상을 앞에서부터 읽으며 정한 간격으로 프레임을 넘겨준다
struct VideoFrames {
  let duration: Double
  /// 똑바로 세운 화면의 크기
  let size: CGSize
  let orientation: CGImagePropertyOrientation
  private let asset: AVURLAsset
  private let track: AVAssetTrack

  init(url: URL) throws {
    asset = AVURLAsset(url: url)
    guard let track = asset.tracks(withMediaType: .video).first else {
      throw PoseVideoError("영상을 읽을 수 없습니다.")
    }
    self.track = track
    duration = asset.duration.seconds
    orientation = Self.orientation(of: track.preferredTransform)
    let natural = track.naturalSize
    let turned = orientation == .left || orientation == .right
    size = turned ? CGSize(width: natural.height, height: natural.width) : natural
  }

  /// body가 false를 돌려주면 거기서 멈춘다
  func read(fps: Double, from start: Double = 0, _ body: (Double, CVPixelBuffer) throws -> Bool) throws {
    let reader = try AVAssetReader(asset: asset)
    let output = AVAssetReaderTrackOutput(
      track: track,
      outputSettings: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange]
    )
    output.alwaysCopiesSampleData = false
    reader.add(output)
    reader.timeRange = CMTimeRange(start: CMTime(seconds: start, preferredTimescale: 600), duration: .positiveInfinity)
    guard reader.startReading() else {
      throw reader.error ?? PoseVideoError("영상을 읽을 수 없습니다.")
    }
    var next = start
    var more = true
    while more, let sample = output.copyNextSampleBuffer() {
      try autoreleasepool {
        let t = CMSampleBufferGetPresentationTimeStamp(sample).seconds
        guard t.isFinite, t + 0.001 >= next, let pixels = CMSampleBufferGetImageBuffer(sample) else { return }
        next = max(next + 1 / fps, t)
        more = try body(t, pixels)
      }
    }
    if reader.status == .failed {
      throw reader.error ?? PoseVideoError("영상을 끝까지 읽지 못했습니다.")
    }
    reader.cancelReading()
  }

  private static func orientation(of t: CGAffineTransform) -> CGImagePropertyOrientation {
    if t.b > 0.5, t.c < -0.5 { return .right }
    if t.b < -0.5, t.c > 0.5 { return .left }
    if t.a < -0.5, t.d < -0.5 { return .down }
    return .up
  }
}
