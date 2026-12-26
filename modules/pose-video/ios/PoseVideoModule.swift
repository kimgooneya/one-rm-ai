import ExpoModulesCore
import os

public class PoseVideoModule: Module {
  private let queue = DispatchQueue(label: "pose-video", qos: .userInitiated)
  /// 이 번호까지의 일은 그만둔다. 번호는 JS가 일마다 1씩 올려 붙인다
  private let cancelledUpTo = OSAllocatedUnfairLock(initialState: 0)

  public func definition() -> ModuleDefinition {
    Name("PoseVideo")

    Events("onProgress")

    AsyncFunction("analyze") { (url: URL, fps: Double, job: Int) -> [String: Any] in
      var result = try PoseExtractor.analyze(url: url, fps: fps, isCancelled: { self.isCancelled(job) }) { [weak self] done in
        self?.sendEvent("onProgress", ["done": done])
      }
      result["device"] = Self.deviceModel()
      result["os"] = ProcessInfo.processInfo.operatingSystemVersionString
      return result
    }
    .runOnQueue(queue)

    AsyncFunction("trackBar") { (url: URL, start: Double, x: Double, y: Double, box: Double, job: Int) -> [String: Any] in
      try BarTracker.track(url: url, from: start, x: x, y: y, box: box, isCancelled: { self.isCancelled(job) })
    }
    .runOnQueue(queue)

    // 일을 하는 큐가 아니라 부른 자리에서 바로 적어야 하던 일이 멈춘다
    Function("cancel") { (job: Int) in
      self.cancelledUpTo.withLock { $0 = max($0, job) }
    }

    OnDestroy {
      self.cancelledUpTo.withLock { $0 = .max }
    }
  }

  private func isCancelled(_ job: Int) -> Bool {
    cancelledUpTo.withLock { job <= $0 }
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
