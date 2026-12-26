// 맥에서 앱과 같은 코드로 영상을 분석해 JSON을 낸다. 아이폰 없이 시험할 때 쓴다.
// swiftc -O -parse-as-library modules/pose-video/ios/{VideoFrames,PoseExtractor,BarTracker}.swift modules/pose-video/tools/analyze.swift -o /tmp/pose-analyze
// /tmp/pose-analyze 영상.mov > 골격.json
// /tmp/pose-analyze 영상.mov 시작초 x y 상자픽셀 > 바벨.json   (x, y는 왼쪽 위 0, 오른쪽 아래 1)
import Foundation

@main
struct Analyze {
  static func main() throws {
    let args = CommandLine.arguments
    guard args.count == 2 || args.count == 6 else {
      print("사용법: pose-analyze <영상 파일> [시작초 x y 상자픽셀]")
      exit(2)
    }
    let url = URL(fileURLWithPath: args[1])
    var result: [String: Any]
    if args.count == 6 {
      let n = args[2...].map { Double($0)! }
      result = try BarTracker.track(url: url, from: n[0], x: n[1], y: n[2], box: n[3], isCancelled: { false })
    } else {
      result = try PoseExtractor.analyze(url: url, fps: 15, isCancelled: { false }) { _ in }
    }
    result["device"] = "Mac"
    result["os"] = ProcessInfo.processInfo.operatingSystemVersionString
    FileHandle.standardOutput.write(try JSONSerialization.data(withJSONObject: result))
  }
}
