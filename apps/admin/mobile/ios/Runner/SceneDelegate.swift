import Flutter
import UIKit

class SceneDelegate: FlutterSceneDelegate {
    private let cover = UIView()

    override func sceneWillResignActive(_ scene: UIScene) {
        if let window = window {
            cover.backgroundColor = UIColor(red: 0.051, green: 0.063, blue: 0.133, alpha: 1)
            cover.frame = window.bounds
            cover.autoresizingMask = [.flexibleWidth, .flexibleHeight]
            window.addSubview(cover)
        }
        super.sceneWillResignActive(scene)
    }

    override func sceneDidBecomeActive(_ scene: UIScene) {
        cover.removeFromSuperview()
        super.sceneDidBecomeActive(scene)
    }
}
