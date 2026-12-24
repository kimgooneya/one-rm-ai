import AVFoundation
import Vision

/// 사용자가 짚은 바벨 끝(원판 가운데)을 영상이 끝나거나 놓칠 때까지 따라간다
enum BarTracker {
  /// x, y는 똑바로 세운 화면의 왼쪽 위가 0, 오른쪽 아래가 1. box는 짚은 곳을 둘러싼 정사각형 한 변의 픽셀 길이
  static func track(
    url: URL, from start: Double, x: Double, y: Double, box: Double, isCancelled: () -> Bool
  ) throws -> [String: Any] {
    let started = DispatchTime.now()
    let video = try VideoFrames(url: url)
    let w = box / video.size.width, h = box / video.size.height
    let first = CGRect(x: x - w / 2, y: 1 - y - h / 2, width: w, height: h).intersection(CGRect(x: 0, y: 0, width: 1, height: 1))
    guard !first.isNull, first.width > 0, first.height > 0 else {
      throw PoseVideoError("바벨을 화면 안에서 짚어 주세요.")
    }

    let handler = VNSequenceRequestHandler()
    var last = VNDetectedObjectObservation(boundingBox: first)
    var points: [[String: Double]] = []
    var lost = false
    try video.read(fps: 30, from: start, isCancelled: isCancelled) { t, pixels in
      let request = VNTrackObjectRequest(detectedObjectObservation: last)
      request.trackingLevel = .accurate
      try handler.perform([request], on: pixels, orientation: video.orientation)
      guard let found = request.results?.first as? VNDetectedObjectObservation, found.confidence >= 0.3 else {
        lost = true
        return false
      }
      last = found
      points.append(["t": t, "x": found.boundingBox.midX, "y": 1 - found.boundingBox.midY])
      return true
    }
    return [
      "points": points,
      "lost": lost,
      "processingMs": Double(DispatchTime.now().uptimeNanoseconds - started.uptimeNanoseconds) / 1_000_000,
    ]
  }
}
