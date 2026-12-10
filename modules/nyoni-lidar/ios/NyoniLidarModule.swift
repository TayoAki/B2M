import ARKit
import CoreImage
import ExpoModulesCore

/// One AR session shared by the preview view and the capture function. It runs the back
/// camera with LiDAR scene depth; nothing is recorded or kept.
final class LidarSession {
  static let shared = LidarSession()
  let session = ARSession()
  private var users = 0

  /// LiDAR depth needs an iPhone or iPad Pro with the LiDAR scanner.
  static var supported: Bool {
    ARWorldTrackingConfiguration.isSupported && ARWorldTrackingConfiguration.supportsFrameSemantics(.sceneDepth)
  }

  func start() {
    guard LidarSession.supported else { return }
    users += 1
    if users > 1 { return }
    let config = ARWorldTrackingConfiguration()
    config.frameSemantics = [.sceneDepth]
    session.run(config, options: [.resetTracking, .removeExistingAnchors])
  }

  func stop() {
    users = max(0, users - 1)
    if users == 0 { session.pause() }
  }
}

struct CaptureOptions: Record {
  /// Height of the returned JPEG in pixels (portrait).
  @Field var maxHeight: Int = 1100
  /// Also return the depth and confidence maps.
  @Field var depth: Bool = false
}

public class NyoniLidarModule: Module {
  private static let ciContext = CIContext(options: [.useSoftwareRenderer: false])

  public func definition() -> ModuleDefinition {
    Name("NyoniLidar")

    Function("isSupported") { () -> Bool in
      LidarSession.supported
    }

    /// The current camera frame, upright for a phone held in portrait: a JPEG (base64), the
    /// camera's focal length and centre in that JPEG's pixels, and optionally the LiDAR depth
    /// map (metres, Float32, base64) and its confidence (0 low, 1 medium, 2 high; UInt8, base64)
    /// rotated the same way. The app reads the body from the JPEG on the phone and its true
    /// size from the depth; nothing is uploaded or saved.
    AsyncFunction("capture") { (options: CaptureOptions, promise: Promise) in
      guard let frame = LidarSession.shared.session.currentFrame else {
        promise.reject("E_NOT_READY", "The camera isn't ready yet.")
        return
      }
      let image = frame.capturedImage
      let intrinsics = frame.camera.intrinsics
      let resolution = frame.camera.imageResolution // landscape, as the sensor sees it
      let sceneDepth = options.depth ? frame.sceneDepth : nil

      DispatchQueue.global(qos: .userInitiated).async {
        // The sensor's image is landscape; rotating it 90° clockwise makes it upright in portrait.
        var upright = CIImage(cvPixelBuffer: image).oriented(.right)
        upright = upright.transformed(by: CGAffineTransform(translationX: -upright.extent.origin.x, y: -upright.extent.origin.y))
        let scale = CGFloat(options.maxHeight) / upright.extent.height
        let scaled = upright.transformed(by: CGAffineTransform(scaleX: scale, y: scale))
        guard
          let colorSpace = CGColorSpace(name: CGColorSpace.sRGB),
          let jpeg = NyoniLidarModule.ciContext.jpegRepresentation(
            of: scaled,
            colorSpace: colorSpace,
            options: [CIImageRepresentationOption(rawValue: kCGImageDestinationLossyCompressionQuality as String): 0.6]
          )
        else {
          promise.reject("E_IMAGE", "The camera image couldn't be read.")
          return
        }

        // Camera intrinsics, moved into the upright JPEG's pixels. After a 90° clockwise turn,
        // x' = (H - y) and y' = x, so focal lengths swap and the centre moves accordingly.
        let fx = Double(intrinsics[0][0])
        let fy = Double(intrinsics[1][1])
        let cx = Double(intrinsics[2][0])
        let cy = Double(intrinsics[2][1])
        let landscapeHeight = Double(resolution.height)
        let s = Double(scale)
        var result: [String: Any] = [
          "jpeg": jpeg.base64EncodedString(),
          "width": Int((scaled.extent.width).rounded()),
          "height": Int((scaled.extent.height).rounded()),
          "fx": fy * s,
          "fy": fx * s,
          "cx": (landscapeHeight - cy) * s,
          "cy": cx * s,
        ]

        if let depth = sceneDepth {
          if let d = NyoniLidarModule.uprightFloats(depth.depthMap) {
            result["depth"] = d.data.base64EncodedString()
            result["depthWidth"] = d.width
            result["depthHeight"] = d.height
          }
          if let conf = depth.confidenceMap, let c = NyoniLidarModule.uprightBytes(conf) {
            result["confidence"] = c.data.base64EncodedString()
          }
        }
        promise.resolve(result)
      }
    }

    View(NyoniLidarView.self) {}
  }

  /// A Float32 depth map turned 90° clockwise into portrait, packed row by row.
  static func uprightFloats(_ buffer: CVPixelBuffer) -> (data: Data, width: Int, height: Int)? {
    CVPixelBufferLockBaseAddress(buffer, .readOnly)
    defer { CVPixelBufferUnlockBaseAddress(buffer, .readOnly) }
    guard let base = CVPixelBufferGetBaseAddress(buffer) else { return nil }
    let w = CVPixelBufferGetWidth(buffer)
    let h = CVPixelBufferGetHeight(buffer)
    let rowFloats = CVPixelBufferGetBytesPerRow(buffer) / MemoryLayout<Float32>.size
    let src = base.assumingMemoryBound(to: Float32.self)
    // Portrait size: width h, height w. Landscape (x, y) lands at (h - 1 - y, x).
    var out = [Float32](repeating: 0, count: w * h)
    for y in 0..<h {
      for x in 0..<w {
        out[x * h + (h - 1 - y)] = src[y * rowFloats + x]
      }
    }
    return (out.withUnsafeBufferPointer { Data(buffer: $0) }, h, w)
  }

  /// The UInt8 confidence map, turned the same way as the depth.
  static func uprightBytes(_ buffer: CVPixelBuffer) -> (data: Data, width: Int, height: Int)? {
    CVPixelBufferLockBaseAddress(buffer, .readOnly)
    defer { CVPixelBufferUnlockBaseAddress(buffer, .readOnly) }
    guard let base = CVPixelBufferGetBaseAddress(buffer) else { return nil }
    let w = CVPixelBufferGetWidth(buffer)
    let h = CVPixelBufferGetHeight(buffer)
    let row = CVPixelBufferGetBytesPerRow(buffer)
    let src = base.assumingMemoryBound(to: UInt8.self)
    var out = [UInt8](repeating: 0, count: w * h)
    for y in 0..<h {
      for x in 0..<w {
        out[x * h + (h - 1 - y)] = src[y * row + x]
      }
    }
    return (Data(out), h, w)
  }
}
