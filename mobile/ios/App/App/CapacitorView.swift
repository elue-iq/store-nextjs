import SwiftUI
import Capacitor

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        ELUEBridgeViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

// Which site the app opens.
// - Run from Xcode (Debug: simulator or a phone on the cable): the TEST site, so changes can be
//   checked in the app before they go live.
// - Archive for TestFlight / the App Store (Release): the live site, elue-iq.com.
final class ELUEBridgeViewController: CAPBridgeViewController {
    static let testSite = "https://dev.dqa1y51n2g520.amplifyapp.com"

    override func instanceDescriptor() -> InstanceDescriptor {
        let descriptor = super.instanceDescriptor()
        #if DEBUG
        descriptor.serverURL = Self.testSite
        if let host = URL(string: Self.testSite)?.host {
            descriptor.allowedNavigationHostnames = descriptor.allowedNavigationHostnames + [host]
        }
        #endif
        return descriptor
    }
}
