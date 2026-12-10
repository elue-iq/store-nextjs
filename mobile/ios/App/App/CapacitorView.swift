import SwiftUI
import Capacitor

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        ELUEBridgeViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

// Which site the app opens, set per build in Xcode (build setting ELUE_SITE → Info.plist ELUESite):
// - Debug (Run from Xcode) and Beta (scheme «ÉLUE Beta», TestFlight for the team): the TEST site,
//   as the app «ÉLUE Beta» (com.elueiq.app.beta), so it sits next to the real app on a phone.
// - Release (scheme «App», the App Store): empty, so the live site from capacitor.config.json.
final class ELUEBridgeViewController: CAPBridgeViewController {
    override func instanceDescriptor() -> InstanceDescriptor {
        let descriptor = super.instanceDescriptor()
        if let site = Bundle.main.object(forInfoDictionaryKey: "ELUESite") as? String,
           !site.isEmpty, let url = URL(string: site), let host = url.host {
            descriptor.serverURL = site
            descriptor.allowedNavigationHostnames = descriptor.allowedNavigationHostnames + [host]
        }
        return descriptor
    }
}
