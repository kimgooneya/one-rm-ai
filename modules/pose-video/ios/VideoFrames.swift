import AVFoundation
import Vision

struct PoseVideoError: LocalizedError {
  let errorDescription: String?
  init(_ message: String, cause: Error? = nil) {
    errorDescription = cause.map { "\(message) (\($0.localizedDescription))" } ?? message
  }
}

/// 저장된 영상을 앞에서부터 읽으며 정한 간격으로 프레임을 넘겨준다
struct VideoFrames {
  let duration: Double
  /// 똑바로 세운 화면의 크기
  let size: CGSize
  let orientation: CGImagePropertyOrientation
  /// 이보다 긴 영상은 읽지 않는다. 스쿼트 한 세트에 넉넉한 임시 값이다
  private static let maxSeconds = 120.0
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
    let shown = CGRect(origin: .zero, size: track.naturalSize).applying(track.preferredTransform)
    size = shown.size
    // 크기나 길이를 알 수 없으면 뒤의 계산이 모두 NaN이 된다
    guard size.width > 0, size.height > 0, duration.isFinite, duration > 0 else {
      throw PoseVideoError("영상을 읽을 수 없습니다.")
    }
    guard duration <= Self.maxSeconds else {
      throw PoseVideoError("영상이 너무 깁니다. 한 세트만 남겨 \(Int(Self.maxSeconds / 60))분 안으로 잘라 주세요.")
    }
  }

  /// body가 false를 돌려주면 거기서 멈춘다. isCancelled가 true가 되면 오류를 던지고 그만둔다
  func read(
    fps: Double,
    from start: Double = 0,
    isCancelled: () -> Bool,
    _ body: (Double, CVPixelBuffer) throws -> Bool
  ) throws {
    let reader = try AVAssetReader(asset: asset)
    let output = AVAssetReaderTrackOutput(
      track: track,
      outputSettings: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange]
    )
    output.alwaysCopiesSampleData = false
    guard reader.canAdd(output) else { throw PoseVideoError("영상을 읽을 수 없습니다.") }
    reader.add(output)
    reader.timeRange = CMTimeRange(start: CMTime(seconds: start, preferredTimescale: 600), duration: .positiveInfinity)
    guard reader.startReading() else {
      throw PoseVideoError("영상을 읽을 수 없습니다.", cause: reader.error)
    }
    defer { reader.cancelReading() }
    // 프레임 간격이 고르지 않은 영상이 많아서, 정한 시각보다 조금 이른 프레임도 받는다
    let step = 1 / fps
    var next = start
    var more = true
    while more, let sample = output.copyNextSampleBuffer() {
      if isCancelled() { throw PoseVideoError("분석을 그만두었습니다.") }
      try autoreleasepool {
        let t = CMSampleBufferGetPresentationTimeStamp(sample).seconds
        guard t.isFinite, t + step / 4 >= next, let pixels = CMSampleBufferGetImageBuffer(sample) else { return }
        // 프레임이 한참 비었으면 밀린 만큼 몰아서 받지 않고 여기서부터 다시 센다
        next = next + step > t ? next + step : t + step
        more = try body(t, pixels)
      }
    }
    if reader.status == .failed {
      throw PoseVideoError("영상을 끝까지 읽지 못했습니다.", cause: reader.error)
    }
  }

  /// 저장된 픽셀을 똑바로 세우는 방법. 거울처럼 뒤집어 저장한 앞 카메라 영상도 있다
  private static func orientation(of t: CGAffineTransform) -> CGImagePropertyOrientation {
    if abs(t.b) > abs(t.a) {
      if t.b > 0 { return t.c < 0 ? .right : .leftMirrored }
      return t.c > 0 ? .left : .rightMirrored
    }
    if t.a < 0 { return t.d < 0 ? .down : .upMirrored }
    return t.d < 0 ? .downMirrored : .up
  }
}
