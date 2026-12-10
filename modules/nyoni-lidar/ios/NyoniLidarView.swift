import ARKit
import ExpoModulesCore

/// The back camera's picture, full screen (like the regular scan's preview), while the LiDAR
/// session runs. The session starts when this view appears and stops when it goes.
class NyoniLidarView: ExpoView {
  private let sceneView = ARSCNView(frame: .zero)
  private var started = false

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    clipsToBounds = true
    backgroundColor = .black
    sceneView.session = LidarSession.shared.session
    sceneView.automaticallyUpdatesLighting = false
    sceneView.rendersCameraGrain = false
    addSubview(sceneView)
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    sceneView.frame = bounds
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window != nil, !started {
      started = true
      LidarSession.shared.start()
    } else if window == nil, started {
      started = false
      LidarSession.shared.stop()
    }
  }
}
