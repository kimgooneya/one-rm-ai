import ExpoModulesCore

public class PoseVideoModule: Module {
  private let queue = DispatchQueue(label: "pose-video", qos: .userInitiated)

  public func definition() -> ModuleDefinition {
    Name("PoseVideo")

    Events("onProgress")

    AsyncFunction("analyze") { (url: URL, fps: Double) -> [String: Any] in
      var result = try PoseExtractor.analyze(url: url, fps: fps) { [weak self] done in
        self?.sendEvent("onProgress", ["done": done])
      }
      result["device"] = Self.deviceModel()
      result["os"] = ProcessInfo.processInfo.operatingSystemVersionString
      return result
    }
    .runOnQueue(queue)

    AsyncFunction("trackBar") { (url: URL, start: Double, x: Double, y: Double, box: Double) -> [String: Any] in
      try BarTracker.track(url: url, from: start, x: x, y: y, box: box)
    }
    .runOnQueue(queue)
  }

  /// "iPhone17,1" 같은 기기 식별자. 시뮬레이터는 맥에서 돌므로 따로 표시한다
  private static func deviceModel() -> String {
    if let sim = ProcessInfo.processInfo.environment["SIMULATOR_MODEL_IDENTIFIER"] {
      return "\(sim) (시뮬레이터)"
    }
    var info = utsname()
    uname(&info)
    return withUnsafeBytes(of: &info.machine) { raw in
      String(decoding: raw.prefix { $0 != 0 }, as: UTF8.self)
    }
  }
}
