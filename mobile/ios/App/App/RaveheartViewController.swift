import UIKit
import Capacitor

class RaveheartViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        super.capacitorDidLoad()
        bridge?.registerPluginInstance(RaveheartIAPPlugin())
    }
}
