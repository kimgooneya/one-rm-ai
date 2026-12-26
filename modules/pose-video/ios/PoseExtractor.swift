import AVFoundation
import Vision

/// 영상을 처음부터 끝까지 읽으며 관절 위치를 뽑는다. 영상은 기기 밖으로 나가지 않는다.
/// Expo에 기대지 않으므로 맥에서도 그대로 컴파일해 돌려 볼 수 있다(tools/analyze.swift).
enum PoseExtractor {
  /// 결과의 관절 순서. src/lib/pose.ts의 JOINTS와 같아야 한다
  static let joints: [VNHumanBodyPoseObservation.JointName] = [
    .nose, .neck, .root,
    .leftShoulder, .leftElbow, .leftWrist, .leftHip, .leftKnee, .leftAnkle,
    .rightShoulder, .rightElbow, .rightWrist, .rightHip, .rightKnee, .rightAnkle,
  ]

  static func analyze(
    url: URL, fps: Double, isCancelled: () -> Bool, onProgress: (Double) -> Void
  ) throws -> [String: Any] {
    let started = DispatchTime.now()
    let video = try VideoFrames(url: url)
    var frames: [[String: Any]] = []
    var maxPeople = 0
    var lastCenter: CGPoint?
    var reported = 0.0

    try video.read(fps: fps, isCancelled: isCancelled) { t, pixels in
      let request = VNDetectHumanBodyPoseRequest()
      try VNImageRequestHandler(cvPixelBuffer: pixels, orientation: video.orientation).perform([request])
      let people = (request.results ?? []).compactMap(Person.init)
      maxPeople = max(maxPeople, people.count)

      // 뒤로 지나가는 사람에게 골격이 옮겨 가지 않도록, 크면서 바로 앞 프레임과 가까운 사람을 고른다
      let person = people.max { score($0, near: lastCenter) < score($1, near: lastCenter) }
      if let person { lastCenter = person.center }
      frames.append(["t": t, "joints": person?.values ?? []])

      if video.duration > 0, t / video.duration - reported >= 0.02 {
        reported = t / video.duration
        onProgress(min(reported, 1))
      }
      return true
    }

    return [
      "width": video.size.width,
      "height": video.size.height,
      "duration": video.duration,
      "frames": frames,
      "maxPeople": maxPeople,
      "processingMs": Double(DispatchTime.now().uptimeNanoseconds - started.uptimeNanoseconds) / 1_000_000,
    ]
  }

  private struct Person {
    /// 관절마다 x, y, 신뢰도. 좌표는 똑바로 세운 화면의 왼쪽 위가 0, 오른쪽 아래가 1이다
    let values: [Double]
    let center: CGPoint
    let height: Double

    init?(_ observation: VNHumanBodyPoseObservation) {
      guard let points = try? observation.recognizedPoints(.all) else { return nil }
      var values: [Double] = []
      var seen: [CGPoint] = []
      for name in PoseExtractor.joints {
        if let p = points[name], p.confidence > 0 {
          values += [p.location.x, 1 - p.location.y, Double(p.confidence)]
          seen.append(p.location)
        } else {
          values += [0, 0, 0]
        }
      }
      guard !seen.isEmpty else { return nil }
      let xs = seen.map(\.x), ys = seen.map(\.y)
      self.values = values
      center = CGPoint(x: (xs.min()! + xs.max()!) / 2, y: (ys.min()! + ys.max()!) / 2)
      height = ys.max()! - ys.min()!
    }
  }

  private static func score(_ person: Person, near last: CGPoint?) -> Double {
    guard let last else { return person.height }
    return person.height - 2 * hypot(person.center.x - last.x, person.center.y - last.y)
  }
}
